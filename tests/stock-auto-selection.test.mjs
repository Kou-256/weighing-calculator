import test from "node:test";
import assert from "node:assert/strict";
import { setStockLines, preferredStocks, updateDelivery } from "../src/lib/stock-delivery.mjs";
import { validateBackup, liquidBudget } from "../src/lib/stocks.mjs";

const materials = { "Eu₂O₃":351.918, "Bi₂O₃":465.959, "Y₂O₃":225.8982, "V₂O₅":181.88 };
const requiredMol = 4e-7;
const mass = material => requiredMol / 2 * materials[material];
const stock = (id,element,ul=500,favorite=false) => ({id,name:id,oxideId:`${element}2O3`,productMolarMass:String(materials[`${element}₂O₃`]),massG:String(requiredMol/(ul/1e6)*.1/2*materials[`${element}₂O₃`]),finalMl:"100",purity:"",status:"clear",acidMode:"w60",acidUnit:"ml",favorite});
const data = stocks => ({schema:1,stocks,records:[],delivery:{},drafts:{}});
const masses = {"Eu₂O₃":mass("Eu₂O₃"),"Bi₂O₃":mass("Bi₂O₃")};
const plan = (d,m={"Eu₂O₃":mass("Eu₂O₃")}) => setStockLines(d,m,materials,1,.004);

test("eligible stocks and capacity-matched pipettes are selected automatically",()=>{
  const d=data([stock("eu","Eu"),stock("bi","Bi",2000)]);
  const before=structuredClone(d);
  const lines=plan(d,masses);
  assert.deepEqual(lines.map(l=>l.stock.id),["eu","bi"]);
  assert.deepEqual(lines.map(l=>l.plan.pipette.id),["micro","large"]);
  assert.ok(lines.every(l=>l.selection.automatic && !l.invalid));
  assert.deepEqual(d,before);
});

test("favorites precede usage counts, and usage counts precede registration order",()=>{
  const d=data([stock("first","Eu"),stock("frequent","Eu"),stock("favorite","Eu",500,true)]);
  d.records=[{stock:{id:"frequent"}},{stock:{id:"frequent"}},{stock:{id:"first"}}];
  assert.deepEqual(preferredStocks(d,"Eu").map(s=>s.id),["favorite","frequent","first"]);
  assert.equal(plan(d)[0].stock.id,"favorite");
  d.stocks[2].favorite=false;
  assert.equal(plan(d)[0].stock.id,"frequent");
});

test("invalid, archived, unconfirmed, precipitated and unpipettable favorites never auto-select",()=>{
  for(const patch of [{archived:true},{status:"unknown"},{status:"precipitate"},{massG:"0"}]) {
    const d=data([{...stock("bad","Eu",500,true),...patch},stock("ok","Eu")]);
    assert.equal(plan(d)[0].stock.id,"ok");
  }
  for(const ul of [50,6000,11000]) {
    assert.equal(plan(data([stock("bad","Eu",ul,true),stock("ok","Eu")]))[0].stock.id,"ok");
  }
});

test("all possible materials use stocks before a favorite is allowed to consume spare acid budget",()=>{
  const d=data([stock("favorite","Eu",4000,true),stock("compact","Eu",500),stock("bi","Bi",3000)]);
  const lines=plan(d,masses);
  assert.deepEqual(lines.map(l=>l.stock.id),["compact","bi"]);
  assert.equal(liquidBudget(.004,lines.map(l=>l.actualUl)).over,false);
  assert.equal(plan(data([stock("eu","Eu",4000),stock("bi","Bi",3000)]),masses).length,1);
});

test("manual powder, stock, pipette and legacy choices remain authoritative",()=>{
  let d=data([stock("favorite","Eu",500,true),stock("manual","Eu",2000)]);
  d=updateDelivery(d,"Eu₂O₃",1,{mode:"powder"});
  assert.equal(plan(d).length,0);
  d=updateDelivery(d,"Eu₂O₃",1,{mode:"stock",stockId:"manual",pipette:"large"});
  assert.equal(plan(d)[0].stock.id,"manual");
  assert.equal(plan(d)[0].plan.pipette.id,"large");
  d=updateDelivery(d,"Eu₂O₃",1,{pipette:"micro"});
  // Large totals now use repeated aspirations of the explicitly chosen micro pipette.
  assert.equal(plan(d)[0].invalid,false);
  assert.equal(plan(d)[0].plan.pipette.id,"micro");
  d.delivery={"Eu₂O₃":{mode:"powder"}};
  assert.equal(plan(d).length,0);
  d=updateDelivery(d,"Eu₂O₃",1,{mode:"auto"});
  assert.equal(plan(d)[0].stock.id,"favorite");
});

test("manual aliquots reserve their actual volume before automatic candidates",()=>{
  let d=data([stock("eu","Eu",3000),stock("bi","Bi",3000)]);
  d=updateDelivery(d,"Bi₂O₃",1,{mode:"stock",stockId:"bi"});
  assert.deepEqual(plan(d,masses).map(l=>l.stock.id),["bi"]);
});

test("returning to automatic selection clears only that material's stale volume draft",()=>{
  const d={...data([stock("eu","Eu")]),drafts:{"1:Eu₂O₃":{value:""},"2:Eu₂O₃":{value:"600"}}};
  const restored=updateDelivery(d,"Eu₂O₃",1,{mode:"auto"});
  assert.deepEqual(restored.drafts,{"2:Eu₂O₃":{value:"600"}});
  assert.ok(d.drafts["1:Eu₂O₃"]);
});

test("Y and V remain powder-only, zero additions require no pipette",()=>{
  const d=data([stock("eu","Eu"),{...stock("y","Eu"),oxideId:"Y2O3"}]);
  assert.equal(plan(d,{"Y₂O₃":.4,"V₂O₅":.3}).length,0);
  const zero=plan(d,{"Eu₂O₃":0})[0];
  assert.equal(zero.actualUl,0);
  assert.equal(zero.plan.pipette,null);
});

test("favorites survive JSON backup and legacy records without favorites remain valid",()=>{
  const d=data([stock("eu","Eu",500,true)]);
  assert.equal(validateBackup(JSON.parse(JSON.stringify(d))).stocks[0].favorite,true);
  delete d.stocks[0].favorite;
  assert.ok(validateBackup(d));
  d.stocks[0].favorite="yes";
  assert.throws(()=>validateBackup(d),/お気に入り/);
});
