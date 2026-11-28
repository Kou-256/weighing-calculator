import { COMPOUNDS, MATERIALS, calculateWeighingSet } from './weighing-calculation.mjs';
import { setStockLines } from './stock-delivery.mjs';
import { concentration, liquidBudget, validateBackup } from './stocks.mjs';
import { localDateTime } from './notebook.mjs';

export const CALCULATOR_DRAFT_KEYS = ['selectedCompound', 'selectedDopants', 'targetMol', 'setCount', 'concentrationSets', 'measuredValues', 'weightedMaterials'].map(key => `weighing_${key}`).concat('weighing_stocks_v1');

export function createWeighingSnapshot({ compound, targetMol, setNumber, result, lines, budget, stockData, measuredValues, weightedMaterials, capturedAt = localDateTime() }) {
  return {
    compound, targetMol, setNumber, capturedAt, concentrations: result.concentrations,
    materials: Object.entries(result.masses).map(([material, calculated]) => {
      const line = lines.find(item => item.material === material);
      const record = line && [...stockData.records].reverse().find(r => r.signature === line.signature && r.setNumber === setNumber && r.material === material && r.actualUl === line.actualUl);
      return { material, calculated, measured: line ? '' : measuredValues[setNumber]?.[material] || '', weighed: !line && Boolean(weightedMaterials[setNumber]?.[material]),
        method: line ? 'ストック' : '粉末', stockId: line?.stock?.id || '', stockName: line?.stock?.name || '',
        concentration: line?.stock ? concentration(line.stock) : null, actualUl: line && !line.invalid ? line.actualUl : null, confirmedAt: record?.at || '', error: line?.invalid ? '分取条件未確定' : '' };
    }),
    liquidBudget: { limitMl: budget.limitMl, usedMl: budget.unresolved ? null : budget.usedMl, remainingMl: budget.unresolved ? null : budget.remainingMl, unresolved: budget.unresolved, over: budget.over },
  };
}

// Read existing calculator keys so this also works for drafts from older versions.
export function readCalculatorDraft(storage, capturedAt = localDateTime()) {
  const raw = Object.fromEntries(CALCULATOR_DRAFT_KEYS.map(key => [key, storage.getItem(key)]));
  if (raw.weighing_targetMol === null) return null;
  const fingerprint = JSON.stringify(raw);
  try {
    const parse = (key, fallback) => raw[`weighing_${key}`] === null ? fallback : JSON.parse(raw[`weighing_${key}`]);
    const object = value => value && typeof value === 'object' && !Array.isArray(value);
    const compoundKey = raw.weighing_selectedCompound || 'yvo4';
    if (!Object.hasOwn(COMPOUNDS, compoundKey)) throw new Error('母体材料を確認してください。');
    const targetMol = raw.weighing_targetMol;
    const count = raw.weighing_setCount === null ? 4 : Number(raw.weighing_setCount);
    if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error('セット数を確認してください。');
    const dopants = parse('selectedDopants', []);
    const sets = parse('concentrationSets', {}), measuredValues = parse('measuredValues', {}), weightedMaterials = parse('weightedMaterials', {});
    if (![sets, measuredValues, weightedMaterials].every(object)) throw new Error('保存中の入力形式を確認してください。');
    let stockData = { schema: 1, stocks: [], records: [], delivery: {}, drafts: {} };
    if (raw.weighing_stocks_v1) stockData = { ...stockData, ...validateBackup(JSON.parse(raw.weighing_stocks_v1)) };
    const compound = COMPOUNDS[compoundKey].formula;
    const items = Array.from({ length: count }, (_, index) => {
      const setNumber = index + 1;
      try {
        const result = calculateWeighingSet({ compoundKey, dopants, concentrations: sets[setNumber], targetMol });
        const lines = setStockLines(stockData, result.masses, MATERIALS, setNumber, targetMol, { compound, concentrations: result.concentrations });
        const budget = liquidBudget(targetMol, lines.map(line => line.invalid ? NaN : line.actualUl));
        return { setNumber, snapshot: createWeighingSnapshot({ compound, targetMol, setNumber, result, lines, budget, stockData, measuredValues, weightedMaterials, capturedAt }) };
      } catch (error) { return { setNumber, error: error.message }; }
    });
    return { fingerprint, compound, targetMol, items };
  } catch (error) { return { fingerprint, items: [], error: `入力中の条件を読み込めません。${error.message}` }; }
}
