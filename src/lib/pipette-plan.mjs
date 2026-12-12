// Plans pipette use across all sets so that disposable tips are saved:
// one tip per (solution, pipette), common dial settings where possible,
// and dial changes ordered from large to small volumes.
import { PIPETTES } from "./stocks.mjs";

const EPS = 1e-7;
export const pipetteById = (id) => PIPETTES.find((pipette) => pipette.id === id);

// A total volume may be delivered with several aspirations of the same pipette.
export function validTotalVolume(ul, pipette) {
  if (!Number.isFinite(ul)) return false;
  if (!pipette) return ul === 0;
  return ul >= pipette.min - EPS && Math.abs(ul / pipette.step - Math.round(ul / pipette.step)) < EPS;
}

// Splits a total into the fewest aspirations with (nearly) equal settings.
export function splitVolume(totalUl, pipette) {
  const units = Math.round(totalUl / pipette.step);
  const minU = Math.round(pipette.min / pipette.step), maxU = Math.round(pipette.max / pipette.step);
  if (!Number.isFinite(units) || units < minU) return null;
  const n = Math.ceil(units / maxU);
  const q = Math.floor(units / n), r = units - q * n;
  return [{ settingUl: (q + 1) * pipette.step, count: r }, { settingUl: q * pipette.step, count: n - r }].filter((part) => part.count > 0);
}

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

// Largest dial setting that divides every volume of the solution, if it costs
// at most one extra aspiration per volume compared with the minimum.
export function commonSetting(volumesUl, pipette) {
  if (volumesUl.length < 2) return null;
  const units = volumesUl.map((ul) => Math.round(ul / pipette.step));
  const minU = Math.round(pipette.min / pipette.step), maxU = Math.round(pipette.max / pipette.step);
  if (units.some((u) => u < minU)) return null;
  const g = units.reduce(gcd);
  let best = null;
  for (let d = 1; d * d <= g; d += 1) {
    if (g % d) continue;
    for (const candidate of [d, g / d]) if (candidate >= minU && candidate <= maxU && (!best || candidate > best)) best = candidate;
  }
  if (!best) return null;
  const minimum = units.reduce((sum, u) => sum + Math.ceil(u / maxU), 0);
  const withCommon = units.reduce((sum, u) => sum + u / best, 0);
  return withCommon <= minimum + units.length ? best * pipette.step : null;
}

// One pipette for the whole solution: the 1–10 mL model only if every volume
// is at least 1 mL, otherwise the 100–1000 µL model with repeated aspirations.
export function choosePipette(volumesUl) {
  const positive = volumesUl.filter((ul) => ul > EPS);
  if (!positive.length) return null;
  if (positive.every((ul) => ul >= 1000 - EPS)) return pipetteById("large");
  if (positive.every((ul) => ul >= 100 - EPS)) return pipetteById("micro");
  return null;
}

function planGroup(group) {
  const { pipette, entries } = group;
  const common = commonSetting(entries.map((entry) => entry.totalUl), pipette);
  const withParts = entries.map((entry) => ({
    ...entry,
    parts: common ? [{ settingUl: common, count: Math.round(entry.totalUl / common) }] : splitVolume(entry.totalUl, pipette),
  }));
  const settings = new Map();
  for (const entry of withParts) for (const part of entry.parts || []) {
    if (!settings.has(part.settingUl)) settings.set(part.settingUl, []);
    settings.get(part.settingUl).push({ setNumber: entry.setNumber, count: part.count, label: entry.label });
  }
  // Large -> small: the manual asks to overshoot when increasing, so decreasing is simpler.
  const operations = [...settings.entries()].sort((a, b) => b[0] - a[0]).map(([settingUl, items]) => ({
    settingUl, items: items.sort((a, b) => a.setNumber - b.setNumber), aspirations: items.reduce((sum, item) => sum + item.count, 0),
  }));
  return { ...group, entries: withParts, common, operations, aspirations: operations.reduce((sum, op) => sum + op.aspirations, 0) };
}

// lines: [{setNumber, key, name, pipetteId, totalUl}] for stocks.
// acid: [{setNumber, maxUl}] upper limits for the additional nitric acid.
export function buildTipPlan(lines, acid = []) {
  const groups = new Map();
  for (const line of lines) {
    if (!(line.totalUl > EPS)) continue;
    const pipette = pipetteById(line.pipetteId);
    if (!pipette) continue;
    const id = `${line.key}|${pipette.id}`;
    if (!groups.has(id)) groups.set(id, { id, kind: "stock", name: line.name, material: line.material, pipette, entries: [] });
    groups.get(id).entries.push({ setNumber: line.setNumber, totalUl: line.totalUl, label: line.label });
  }

  const acidResult = {};
  const acidWanted = acid.filter((item) => item.maxUl > EPS);
  const tooSmall = acidWanted.filter((item) => item.maxUl < 100 - EPS);
  for (const item of acid) {
    if (!(item.maxUl > EPS)) acidResult[item.setNumber] = { totalUl: 0, parts: [], differenceUl: 0 };
  }
  for (const item of tooSmall) acidResult[item.setNumber] = { error: "100 µL未満のため、ピペットで設定できません。" };
  const acidUsable = acidWanted.filter((item) => item.maxUl >= 100 - EPS);
  const pipetteForAcid = choosePipette(acidUsable.map((item) => item.maxUl));
  if (pipetteForAcid && acidUsable.length) {
    // Round to the nearest pipette step (losses in tips and evaporation offset a slight excess).
    const entries = acidUsable.map((item) => ({ setNumber: item.setNumber, totalUl: Math.round(item.maxUl / pipetteForAcid.step + EPS) * pipetteForAcid.step, maxUl: item.maxUl }));
    groups.set("acid", { id: "acid", kind: "acid", name: "追加硝酸", pipette: pipetteForAcid, entries });
  }

  const planned = [...groups.values()].map(planGroup);
  const acidGroup = planned.find((group) => group.kind === "acid");
  for (const entry of acidGroup?.entries || []) {
    acidResult[entry.setNumber] = { totalUl: entry.totalUl, parts: entry.parts, pipette: acidGroup.pipette, differenceUl: entry.totalUl - entry.maxUl };
  }
  // Baseline: a new tip for every solution in every set (and per pipette used).
  const naiveTips = planned.reduce((sum, group) => sum + group.entries.length, 0);
  const acidTotalUl = Object.values(acidResult).reduce((sum, item) => sum + (item.totalUl || 0), 0);
  return { groups: planned, tips: planned.length, naiveTips, acid: acidResult, acidTotalUl };
}

// Digits shown in the counter window, top to bottom (see the AUP manual, fig. B).
export function counterDigits(pipetteId, settingUl) {
  if (pipetteId === "large") {
    const hundredths = Math.round(settingUl / 10);
    const text = String(hundredths).padStart(4, "0");
    return text.split("").map((digit, index) => ({ digit, decimal: index >= 2 }));
  }
  return String(Math.round(settingUl)).padStart(4, "0").split("").map((digit) => ({ digit, decimal: false }));
}

export const formatSetting = (pipetteId, settingUl) => pipetteId === "large" ? `${(settingUl / 1000).toFixed(2)} mL` : `${Math.round(settingUl)} µL`;

// Display-only projection: never recalculate or change dispensing settings.
export function materialTipPlan(plan, material, setNumber = null) {
  const groups = plan.groups.filter(group => group.kind === "stock" && group.material === material)
    .map(group => {
      const entries = group.entries.filter(entry => setNumber === null || entry.setNumber === setNumber);
      const operations = group.operations.map(operation => ({ ...operation,
        items: operation.items.filter(item => setNumber === null || item.setNumber === setNumber),
      })).filter(operation => operation.items.length).map(operation => ({ ...operation,
        aspirations: operation.items.reduce((sum, item) => sum + item.count, 0),
      }));
      return { ...group, entries, operations, aspirations: operations.reduce((sum, operation) => sum + operation.aspirations, 0) };
    }).filter(group => group.entries.length);
  return { ...plan, groups, tips: groups.length, naiveTips: groups.reduce((sum, group) => sum + group.entries.length, 0) };
}
