// Parses pasted tables, generic CSV/TSV and PhosNavia recommendation CSVs
// (rank,sample_id,Bi_pct,Tm_pct,Eu_pct,...) into per-set mol% values.

const LABEL_COLUMNS = ["sample_id", "sample", "id", "name", "試料", "試料名", "セット", "set", "rank", "no", "no.", "#"];
const PREFERRED_LABELS = ["sample_id", "sample", "試料", "試料名", "name", "id"];

const cleanCell = (cell) => cell.trim().replace(/^"(.*)"$/s, "$1").replaceAll('""', '"').trim();

function splitCsvLine(line, delimiter) {
  const cells = [];
  let current = "", quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { current += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      cells.push(current); current = "";
    } else current += char;
  }
  cells.push(current);
  return cells.map(cleanCell);
}

function splitLine(line, delimiter) {
  if (delimiter === "|") {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map(cleanCell);
  }
  if (delimiter === " ") return line.trim().split(/\s+/).map(cleanCell);
  return splitCsvLine(line, delimiter);
}

function detectDelimiter(lines) {
  const sample = lines.slice(0, 5).join("\n");
  if (sample.includes("|")) return "|";
  if (sample.includes("\t")) return "\t";
  if (sample.includes(",")) return ",";
  return " ";
}

// "Bi_pct", "Bi", "Bi (mol%)", "Bi%", "Bi mol%" -> "Bi"
export function elementFromHeader(header, allowed) {
  const compact = String(header).trim().replace(/\s+/g, "");
  const match = compact.match(/^([A-Z][a-z]?)(?:_pct|_mol_pct|_molpct|\(mol%\)|\(%\)|mol%|%|（mol%）|（%）)?$/);
  return match && allowed.includes(match[1]) ? match[1] : null;
}

// "0.194", "0（空欄）", "", "-" -> numeric string or null if not a number.
export function parseValue(cell) {
  const text = String(cell ?? "").trim().replace(",", ".");
  if (text === "" || text === "-" || text === "—" || /^空欄$|^（空欄）$/.test(text)) return "0";
  const match = text.match(/^(\d+(?:\.\d+)?|\.\d+)(?:\s*(?:%|mol%))?(?:\s*[（(].*[)）])?$/);
  if (!match) return null;
  const number = match[1].startsWith(".") ? `0${match[1]}` : match[1];
  return number.includes(".") ? number.replace(/0+$/, "").replace(/\.$/, "") || "0" : String(Number(number));
}

const isSeparatorRow = (cells) => cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell) || cell === "");

export function parseComposition(text, { allowedElements, fallbackElements = [], maxRows = 500 } = {}) {
  const allowed = allowedElements || [];
  const lines = String(text || "").replace(/^﻿/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
  if (!lines.length) return { error: "組成が入力されていません。" };
  const delimiter = detectDelimiter(lines);
  let rows = lines.map((line) => splitLine(line, delimiter)).filter((cells) => !isSeparatorRow(cells));
  const headerElements = rows[0].map((cell) => elementFromHeader(cell, allowed));
  const hasHeader = headerElements.some(Boolean);
  const warnings = [];
  let elementColumns, labelColumn = -1, source = "table";

  if (hasHeader) {
    const header = rows[0].map((cell) => cell.trim().toLowerCase());
    if (header.includes("sample_id") && rows[0].some((cell) => /_pct$/.test(cell.trim()))) source = "phosnavia";
    elementColumns = headerElements.map((element, index) => element ? { element, index } : null).filter(Boolean);
    const seen = new Set();
    for (const column of elementColumns) {
      if (seen.has(column.element)) return { error: `${column.element}の列が重複しています。` };
      seen.add(column.element);
    }
    labelColumn = PREFERRED_LABELS.map((name) => header.indexOf(name)).find((index) => index >= 0) ?? -1;
    const ignored = rows[0].filter((cell, index) => !headerElements[index] && index !== labelColumn && cell.trim() !== "" && !LABEL_COLUMNS.includes(cell.trim().toLowerCase()));
    const unknownElements = ignored.map((cell) => cell.trim().replace(/_pct$/, "")).filter((cell) => /^[A-Z][a-z]?$/.test(cell));
    if (unknownElements.length) return { error: `${unknownElements.join("・")}はこの母体材料では添加元素として選べません。` };
    rows = rows.slice(1);
  } else {
    const width = Math.max(...rows.map((cells) => cells.length));
    // Without a header the first column may be a set number; only numeric data are accepted.
    const firstIsSet = rows.every((cells, index) => cells.length === width && String(index + 1) === cells[0]) && width - 1 === fallbackElements.length;
    const offset = firstIsSet ? 1 : 0;
    if (!fallbackElements.length || width - offset !== fallbackElements.length) {
      return { error: "見出し行（例：セット, Bi, Tm, Eu）が見つかりません。1行目に元素名を入れるか、先に添加元素を選んで列数を合わせてください。" };
    }
    elementColumns = fallbackElements.map((element, index) => ({ element, index: index + offset }));
    labelColumn = firstIsSet ? 0 : -1;
    warnings.push(`見出しがないため、選択中の添加元素の順（${fallbackElements.join("・")}）で読み込みます。`);
  }

  if (!elementColumns.length) return { error: "読み込める元素の列がありません。" };
  if (!rows.length) return { error: "組成の行がありません。" };
  if (rows.length > maxRows) return { error: `組成は${maxRows}行まで読み込めます。現在 ${rows.length} 行です。` };

  const parsed = [];
  for (const [rowIndex, cells] of rows.entries()) {
    const values = {};
    for (const { element, index } of elementColumns) {
      const value = parseValue(cells[index]);
      if (value === null) return { error: `${rowIndex + 1}行目の${element}「${cells[index]}」を数値として読めません。` };
      if (Number(value) > 100) return { error: `${rowIndex + 1}行目の${element}が100%を超えています。` };
      values[element] = value;
    }
    const total = Object.values(values).reduce((sum, value) => sum + Number(value), 0);
    if (total > 100 + 1e-9) return { error: `${rowIndex + 1}行目の添加濃度の合計が100%を超えています。` };
    const label = labelColumn >= 0 ? String(cells[labelColumn] ?? "").trim() : "";
    parsed.push({ label, values });
  }
  const decimals = Math.max(0, ...parsed.flatMap((row) => Object.values(row.values).map((value) => (value.split(".")[1] || "").length)));
  return { error: "", source, elements: elementColumns.map((column) => column.element), rows: parsed, decimals, warnings };
}

// Builds the calculator state for the selected rows. Values beyond 8 decimals are rounded.
export function compositionState(parsed, selectedIndexes) {
  const rows = selectedIndexes.map((index) => parsed.rows[index]).filter(Boolean);
  const decimals = Math.min(8, parsed.decimals);
  const round = (value) => {
    if ((value.split(".")[1] || "").length <= 8) return value;
    const fixed = Number(value).toFixed(8);
    return fixed.replace(/0+$/, "").replace(/\.$/, "");
  };
  const concentrationSets = Object.fromEntries(rows.map((row, index) => [index + 1, Object.fromEntries(parsed.elements.map((element) => [element, round(row.values[element])]))]));
  const setLabels = Object.fromEntries(rows.map((row, index) => [index + 1, row.label]));
  return { setCount: rows.length, elements: parsed.elements, concentrationSets, setLabels, decimals, rounded: parsed.decimals > 8 };
}
