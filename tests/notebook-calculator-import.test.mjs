import test from 'node:test';
import assert from 'node:assert/strict';
import { readCalculatorDraft, createWeighingSnapshot } from '../src/lib/notebook-calculator-import.mjs';
import { calculateWeighingSet } from '../src/lib/weighing-calculation.mjs';
import { createNote, validateNotebook, noteHost } from '../src/lib/notebook.mjs';
import { setStockLines } from '../src/lib/stock-delivery.mjs';
import { MATERIALS } from '../src/lib/weighing-calculation.mjs';

const at = '2026-11-28T09:00';
const draft = (patch = {}) => {
  const data = { weighing_selectedCompound: 'yvo4', weighing_targetMol: '0.004', weighing_setCount: '2', weighing_selectedDopants: '["Eu"]', weighing_concentrationSets: '{"1":{"Eu":"5"},"2":{"Eu":"10"}}', weighing_measuredValues: '{"1":{"Eu₂O₃":"0.0353"}}', weighing_weightedMaterials: '{"1":{"Eu₂O₃":true}}', ...patch };
  return { getItem: key => data[key] ?? null, data };
};
test('no calculator draft produces no phantom import', () => {
  assert.equal(readCalculatorDraft({ getItem: () => null }, at), null);
});
test('uncalculated inputs produce independent valid snapshots with measured masses preserved', () => {
  const source = draft(), original = JSON.stringify(source.data), result = readCalculatorDraft(source, at);
  assert.equal(result.items.length, 2);
  const first = result.items[0].snapshot, second = result.items[1].snapshot;
  assert.equal(first.concentrations.Eu, 5); assert.equal(second.concentrations.Eu, 10);
  assert.ok(Math.abs(first.materials.find(row => row.material === 'Eu₂O₃').calculated - 0.0351926) < 1e-12);
  assert.equal(first.materials.find(row => row.material === 'Eu₂O₃').measured, '0.0353');
  assert.equal(first.materials.find(row => row.material === 'Eu₂O₃').weighed, true);
  assert.equal(first.capturedAt, at);
  validateNotebook({ schema: 1, notes: [createNote('import', first), createNote('import 2', second)] });
  assert.equal(JSON.stringify(source.data), original);
});
test('GdVO4 host and click order are retained', () => {
  const result = readCalculatorDraft(draft({ weighing_selectedCompound: 'gdvo4', weighing_selectedDopants: '["Bi","Eu"]', weighing_concentrationSets: '{"1":{"Eu":"3","Bi":"2"}}' }), at);
  const snapshot = result.items[0].snapshot;
  assert.equal(noteHost(createNote('Gd', snapshot)), 'gdvo4');
  assert.deepEqual(Object.keys(snapshot.concentrations), ['Bi', 'Eu', 'Gd', 'V']);
  assert.equal(snapshot.concentrations.Gd, 95);
});
test('invalid sets are isolated and cannot silently import incorrect mass', () => {
  const result = readCalculatorDraft(draft({ weighing_selectedDopants: '["Eu","Bi"]', weighing_concentrationSets: '{"1":{"Eu":"60","Bi":"50"},"2":{"Eu":"10","Bi":"1"}}' }), at);
  assert.match(result.items[0].error, /100%/); assert.equal(result.items[0].snapshot, undefined);
  assert.equal(result.items[1].snapshot.concentrations.Y, 89);
  for (const value of ['-1', '.', 'NaN']) assert.ok(readCalculatorDraft(draft({ weighing_concentrationSets: JSON.stringify({ 1: { Eu: value } }) }), at).items[0].error);
});
test('corrupt storage and invalid target are recoverable errors', () => {
  assert.ok(readCalculatorDraft(draft({ weighing_selectedDopants: '{broken' }), at).error);
  assert.ok(readCalculatorDraft(draft({ weighing_setCount: '1000' }), at).error);
  assert.ok(readCalculatorDraft(draft({ weighing_targetMol: '' }), at).items.every(item => item.error));
});
test('fingerprint detects source edits but does not change just because time advances', () => {
  const source = draft(), first = readCalculatorDraft(source, at);
  assert.equal(first.fingerprint, readCalculatorDraft(source, '2026-11-28T09:01').fingerprint);
  source.data.weighing_targetMol = '0.008';
  assert.notEqual(first.fingerprint, readCalculatorDraft(source, at).fingerprint);
  assert.equal(first.items[0].snapshot.targetMol, '0.004');
});
test('calculator result transfer and input import use the same snapshot builder', () => {
  const expected = readCalculatorDraft(draft(), at).items[0].snapshot;
  const built = createWeighingSnapshot({ compound: 'YVO₄', targetMol: '0.004', setNumber: 1, result: calculateWeighingSet({ compoundKey: 'yvo4', dopants: ['Eu'], concentrations: { Eu: '5' }, targetMol: '0.004' }), lines: [], budget: { limitMl: 5, usedMl: 0, remainingMl: 5, unresolved: false, over: false }, stockData: { records: [] }, measuredValues: { 1: { 'Eu₂O₃': '0.0353' } }, weightedMaterials: { 1: { 'Eu₂O₃': true } }, capturedAt: at });
  assert.deepEqual(built, expected);
});
test('stock selection, actual aliquot and matching usage record survive input import', () => {
  const eu = { id: 'eu', name: 'Eu A', oxideId: 'Eu2O3', massG: '0.01407672', finalMl: '100', purity: '', status: 'clear', productMolarMass: '351.918', acidMode: 'w60', acidUnit: 'ml', acidAmount: '', acidDensity: '' };
  const stockData = { schema: 1, stocks: [eu], records: [], delivery: { '1:Eu₂O₃': { mode: 'stock', stockId: 'eu' }, '2:Eu₂O₃': { mode: 'powder' } }, drafts: {} };
  const result = calculateWeighingSet({ compoundKey: 'yvo4', dopants: ['Eu'], concentrations: { Eu: '0.01' }, targetMol: '0.004' });
  const line = setStockLines(stockData, result.masses, MATERIALS, 1, '0.004', { compound: 'YVO₄', concentrations: result.concentrations })[0];
  stockData.drafts[line.key] = { signature: line.signature, value: '600' };
  stockData.records.push({ id: 'record', stock: eu, at, actualUl: 600, requiredMol: line.requiredMol, targetMol: 0.004, material: line.material, setNumber: 1, signature: line.signature });
  const source = draft({ weighing_concentrationSets: '{"1":{"Eu":"0.01"}}', weighing_stocks_v1: JSON.stringify(stockData) });
  const imported = readCalculatorDraft(source, at);
  const material = imported.items[0].snapshot.materials.find(row => row.material === 'Eu₂O₃');
  assert.equal(material.method, 'ストック'); assert.equal(material.stockId, 'eu');
  assert.equal(material.actualUl, 600); assert.equal(material.confirmedAt, at);
  assert.equal(imported.items[1].snapshot.materials.find(row => row.material === 'Eu₂O₃').method, '粉末');
  validateNotebook({ schema: 1, notes: [createNote('stock', imported.items[0].snapshot)] });
});
