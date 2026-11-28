export const COMPOUNDS = {
  yvo4: {
    key: "yvo4",
    formula: "YVO₄",
    hostElement: "Y",
    hostOxide: "Y₂O₃",
    filePrefix: "yvo4",
  },
  gdvo4: {
    key: "gdvo4",
    formula: "GdVO₄",
    hostElement: "Gd",
    hostOxide: "Gd₂O₃",
    filePrefix: "gdvo4",
  },
};

export const RARE_EARTH_DOPANTS = {
  Sc: "Sc₂O₃",
  Tm: "Tm₂O₃",
  Eu: "Eu₂O₃",
  Er: "Er₂O₃",
  Yb: "Yb₂O₃",
  Ho: "Ho₂O₃",
  Dy: "Dy₂O₃",
  Tb: "Tb₂O₃",
  Gd: "Gd₂O₃",
  Sm: "Sm₂O₃",
  Nd: "Nd₂O₃",
  Pr: "Pr₂O₃",
  Ce: "Ce₂O₃",
  La: "La₂O₃",
  Lu: "Lu₂O₃",
};

export const OTHER_SUBSTITUENTS = { Bi: "Bi₂O₃" };
export const ALL_ADDITIVES = { ...RARE_EARTH_DOPANTS, ...OTHER_SUBSTITUENTS };

export const MATERIALS = {
  "Sc₂O₃": 137.91,
  "Lu₂O₃": 397.9318,
  "V₂O₅": 181.8804,
  "Y₂O₃": 225.8982,
  "Bi₂O₃": 465.959,
  "Tm₂O₃": 385.8672,
  "Eu₂O₃": 351.926,
  "Er₂O₃": 382.5176,
  "Yb₂O₃": 394.0782,
  "Ho₂O₃": 377.8586,
  "Dy₂O₃": 372.9982,
  "Tb₂O₃": 365.8678,
  "Gd₂O₃": 362.4982,
  "Sm₂O₃": 348.7182,
  "Nd₂O₃": 336.4782,
  "Pr₂O₃": 329.8082,
  "Ce₂O₃": 328.2382,
  "La₂O₃": 325.8092,
};

// Shared by the calculator and notebook import, including input not yet calculated.
export function calculateWeighingSet({ compoundKey, dopants, concentrations: values, targetMol }) {
  const compound = COMPOUNDS[compoundKey];
  if (!compound || !Number.isFinite(Number(targetMol)) || Number(targetMol) <= 0) throw new Error('合成モル数は0より大きい数値にしてください。');
  if (!Array.isArray(dopants) || new Set(dopants).size !== dopants.length || dopants.some(element => !Object.hasOwn(ALL_ADDITIVES, element) || element === compound.hostElement)) throw new Error('添加元素の選択を確認してください。');
  const masses = {}, concentrations = {};
  let total = 0;
  for (const element of dopants) {
    const raw = values?.[element] ?? '0';
    const percent = Number(raw === '' ? 0 : raw);
    if (!['number', 'string'].includes(typeof raw) || !Number.isFinite(percent) || percent < 0 || percent > 100) throw new Error(`${element}の添加濃度を確認してください。`);
    concentrations[element] = percent;
    total += percent;
    const material = ALL_ADDITIVES[element];
    masses[material] = (Number(targetMol) * percent / 100 / 2) * MATERIALS[material];
  }
  if (total > 100) throw new Error('置換濃度の合計が100%を超えています。');
  concentrations[compound.hostElement] = 100 - total;
  concentrations.V = 100;
  masses[compound.hostOxide] = (Number(targetMol) * (100 - total) / 100 / 2) * MATERIALS[compound.hostOxide];
  masses['V₂O₅'] = (Number(targetMol) / 2) * MATERIALS['V₂O₅'];
  if (Object.values(masses).some(value => !Number.isFinite(value))) throw new Error('合成モル数が大きすぎます。');
  return { masses, concentrations };
}
