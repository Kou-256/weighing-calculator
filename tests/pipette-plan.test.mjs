import test from "node:test";
import assert from "node:assert/strict";
import { buildTipPlan, materialTipPlan, splitVolume, commonSetting, choosePipette, counterDigits, validTotalVolume } from "../src/lib/pipette-plan.mjs";
import { PIPETTES } from "../src/lib/stocks.mjs";
import { allStockLines, updateDelivery } from "../src/lib/stock-delivery.mjs";

const [micro, large] = PIPETTES;

test("material displays retain exact settings and show only their own sets", () => {
  const plan = buildTipPlan([
    {setNumber:1,key:"eu",material:"Eu₂O₃",name:"Eu",pipetteId:"micro",totalUl:1500},
    {setNumber:2,key:"eu",material:"Eu₂O₃",name:"Eu",pipetteId:"micro",totalUl:500},
    {setNumber:1,key:"bi",material:"Bi₂O₃",name:"Bi",pipetteId:"micro",totalUl:400},
  ], [{setNumber:1,maxUl:3100}]);
  const original = JSON.stringify(plan);
  const eu = materialTipPlan(plan,"Eu₂O₃");
  assert.equal(eu.groups.length,1);
  assert.equal(eu.groups[0].operations[0].settingUl,500);
  assert.deepEqual(eu.groups[0].operations[0].items.map(item=>item.count),[3,1]);
  assert.equal(eu.naiveTips,2);
  const second = materialTipPlan(plan,"Eu₂O₃",2);
  assert.deepEqual(second.groups[0].operations[0].items.map(item=>item.setNumber),[2]);
  assert.equal(second.groups[0].aspirations,1);
  assert.equal(materialTipPlan(plan,"Y₂O₃").groups.length,0);
  assert.equal(JSON.stringify(plan),original);
});

test("one solution with 1.5 mL and 500 uL uses the small pipette at 500 uL only", () => {
  assert.equal(choosePipette([1500, 500]).id, "micro");
  assert.equal(commonSetting([1500, 500], micro), 500);
  const plan = buildTipPlan([
    { setNumber: 1, key: "eu", name: "Eu", pipetteId: "micro", totalUl: 1500 },
    { setNumber: 2, key: "eu", name: "Eu", pipetteId: "micro", totalUl: 500 },
  ]);
  assert.equal(plan.tips, 1);
  assert.equal(plan.naiveTips, 2);
  assert.deepEqual(plan.groups[0].operations, [{ settingUl: 500, aspirations: 4, items: [{ setNumber: 1, count: 3, label: undefined }, { setNumber: 2, count: 1, label: undefined }] }]);
});

test("volumes are split evenly and dial settings run from large to small", () => {
  assert.deepEqual(splitVolume(1616, micro), [{ settingUl: 808, count: 2 }]);
  assert.deepEqual(splitVolume(1617, micro), [{ settingUl: 809, count: 1 }, { settingUl: 808, count: 1 }]);
  assert.equal(splitVolume(99, micro), null);
  const plan = buildTipPlan([
    { setNumber: 1, key: "tm", name: "Tm", pipetteId: "micro", totalUl: 322 },
    { setNumber: 2, key: "tm", name: "Tm", pipetteId: "micro", totalUl: 1616 },
    { setNumber: 3, key: "tm", name: "Tm", pipetteId: "micro", totalUl: 789 },
  ]);
  assert.deepEqual(plan.groups[0].operations.map((op) => op.settingUl), [808, 789, 322]);
  assert.equal(plan.groups[0].aspirations, 4);
});

test("acid uses one pipette for all sets and rounds to the nearest step", () => {
  const plan = buildTipPlan([], [{ setNumber: 1, maxUl: 4612.3 }, { setNumber: 2, maxUl: 3999.9 }, { setNumber: 3, maxUl: 0 }]);
  assert.equal(plan.tips, 1);
  assert.equal(plan.acid[1].pipette.id, "large");
  assert.equal(plan.acid[1].totalUl, 4610);
  assert.ok(Math.abs(plan.acid[1].differenceUl - -2.3) < 1e-6);
  assert.equal(plan.acid[2].totalUl, 4000);
  assert.ok(Math.abs(plan.acidTotalUl - 8610) < 1e-6);
  assert.equal(buildTipPlan([], [{ setNumber: 1, maxUl: 3515 }]).acid[1].totalUl, 3520);
  assert.deepEqual(plan.acid[3].parts, []);
  const mixed = buildTipPlan([], [{ setNumber: 1, maxUl: 4500 }, { setNumber: 2, maxUl: 600.4 }, { setNumber: 3, maxUl: 50 }]);
  assert.equal(mixed.acid[1].pipette.id, "micro");
  assert.deepEqual(mixed.acid[1].parts, [{ settingUl: 900, count: 5 }]);
  assert.match(mixed.acid[3].error, /100 µL未満/);
});

test("counter digits follow the AUP display", () => {
  assert.deepEqual(counterDigits("micro", 500).map((d) => d.digit).join(""), "0500");
  const big = counterDigits("large", 2500);
  assert.equal(big.map((d) => d.digit).join(""), "0250");
  assert.deepEqual(big.map((d) => d.decimal), [false, false, true, true]);
  assert.equal(validTotalVolume(1616, micro), true);
  assert.equal(validTotalVolume(1615, large), false);
  assert.equal(validTotalVolume(90, micro), false);
});

test("auto pipette is chosen per stock across sets", () => {
  const eu = { id: "eu-a", name: "Eu A", oxideId: "Eu2O3", massG: "0.01407672", finalMl: "100", purity: "", status: "clear", productMolarMass: "351.918", acidMode: "w60", acidUnit: "ml", acidAmount: "", acidDensity: "" };
  let data = { schema: 1, stocks: [eu], records: [], delivery: {}, drafts: {} };
  for (const set of [1, 2]) data = updateDelivery(data, "Eu₂O₃", set, { mode: "stock", stockId: eu.id });
  // 0.4 umol per 500 uL: set 1 needs 1500 uL, set 2 needs 500 uL.
  const masses = (umol) => ({ "Eu₂O₃": 351.918 * umol * 1e-6 / 2 });
  const lines = allStockLines(data, [{ setNumber: 1, masses: masses(1.2) }, { setNumber: 2, masses: masses(0.4) }], { "Eu₂O₃": 351.918 }, 0.004);
  assert.equal(lines[1][0].plan.pipette.id, "micro");
  assert.ok(Math.abs(lines[1][0].actualUl - 1500) < 1e-6);
  assert.equal(lines[1][0].invalid, false);
  const automatic = allStockLines({ ...data, delivery: {} }, [{ setNumber: 1, masses: masses(1.2) }, { setNumber: 2, masses: masses(0.4) }], { "Eu₂O₃": 351.918 }, 0.004);
  assert.equal(automatic[1][0].stock.id, eu.id);
  assert.equal(automatic[1][0].plan.pipette.id, "micro");
  assert.equal(automatic[2][0].plan.pipette.id, "micro");
  assert.equal(automatic[1][0].invalid, false);
});
