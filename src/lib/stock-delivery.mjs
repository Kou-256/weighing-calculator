import { dosePlan, oxideById, stockError } from "./stocks.mjs";
import { choosePipette, validTotalVolume } from "./pipette-plan.mjs";

export const deliveryKey=(setNumber,material)=>`${setNumber}:${material}`;

// Legacy material-wide selections remain defaults until a set is edited.
export function getDelivery(data,material,setNumber) {
  return data.delivery?.[deliveryKey(setNumber,material)] ?? data.delivery?.[material] ?? {};
}

export function updateDelivery(data,material,setNumber,patch) {
  const key=deliveryKey(setNumber,material);
  const next={...data,delivery:{...data.delivery,[key]:{...getDelivery(data,material,setNumber),...patch}}};
  if(patch.mode!=="auto") return next;
  const drafts={...data.drafts};
  delete drafts[key];
  return {...next,drafts};
}

export function preferredStocks(data, element) {
  const usage = new Map();
  for (const record of data.records || []) {
    const id = record.stock?.id;
    if (id) usage.set(id, (usage.get(id) || 0) + 1);
  }
  return data.stocks.filter(s => oxideById(s.oxideId)?.element === element && !s.archived)
    .sort((a,b) => Number(b.favorite === true) - Number(a.favorite === true)
      || (usage.get(b.id) || 0) - (usage.get(a.id) || 0));
}

// autoPipette: pipette chosen for the whole solution across sets (tip saving),
// used only while the set's selection is "auto".
export function stockLine(data,material,requiredMol,setNumber,targetMol,experiment={},autoPipette=null) {
  if(material === "Y₂O₃") return null;
  const delivery=getDelivery(data,material,setNumber);
  if(delivery.mode!=="stock")return null;
  const stock=data.stocks.find(s=>s.id===delivery.stockId);
  const selected=delivery.pipette||"auto";
  const plan=dosePlan(stock,requiredMol,selected==="auto"&&autoPipette ? autoPipette : selected);
  plan.auto=selected==="auto";
  if(plan.idealUl/1000>5*Number(targetMol)/.004+1e-9) plan.error="理論分取量が添加液量の上限を超えています。濃いストックまたは粉末への切替が必要です。";
  if(stock && oxideById(stock.oxideId)?.element!==material.replace("₂O₃","")) plan.error="ストックの金属元素が試薬と一致しません。";
  const signature=JSON.stringify([stock?.id,stock?.massG,stock?.finalMl,stock?.purity,stock?.productMolarMass,requiredMol,Number(targetMol),plan.pipette?.id,experiment]);
  const key=deliveryKey(setNumber,material);
  const draft=data.drafts[key]?.signature===signature ? data.drafts[key] : null;
  const entered=draft?.value;
  const actualUl=entered!==undefined && entered!=="" ? Number(entered) : plan.settingUl;
  const invalid=Boolean(plan.error)||entered===""||!validTotalVolume(actualUl,plan.pipette);
  return {material,requiredMol,stock,plan,signature,key,draft,actualUl,invalid,experiment,selection:delivery};
}

export function setStockLines(data,masses,materials,setNumber,targetMol,experiment={},autoPipettes={}) {
  const entries = Object.entries(masses).filter(([material]) => material !== "V₂O₅" && material !== "Y₂O₃");
  const resolved = new Map();
  const automatic = [];
  let remaining = 5 * Number(targetMol) / .004 * 1000;
  if (!Number.isFinite(remaining) || remaining < 0) remaining = -Infinity;
  for (const [material,mass] of entries) {
    const selected = getDelivery(data,material,setNumber);
    const requiredMol = mass / materials[material] * 2;
    if (selected.mode && selected.mode !== "auto") {
      const line = stockLine(data,material,requiredMol,setNumber,targetMol,experiment,autoPipettes[selected.stockId]||null);
      if (line) { resolved.set(material,line); remaining = line.invalid ? -Infinity : remaining - line.actualUl; }
      continue;
    }
    const candidates = preferredStocks(data,material.replace("₂O₃", ""))
      .filter(stock => stock.status === "clear" && !stockError(stock))
      .map(stock => {
        const effective = updateDelivery(data,material,setNumber,{mode:"stock",stockId:stock.id,pipette:"auto",automatic:true});
        return stockLine(effective,material,requiredMol,setNumber,targetMol,experiment,autoPipettes[stock.id]||null);
      }).filter(line => line && !line.invalid);
    if (candidates.length) automatic.push({material,candidates,min:Math.min(...candidates.map(l=>l.actualUl))});
  }
  // Reserve the smallest volumes first: use stocks for every possible material
  // before spending spare volume on a more frequently used/favorite candidate.
  const chosen = automatic.toSorted((a,b)=>a.min-b.min).filter(item => {
    if (item.min > remaining + 1e-7) return false;
    remaining -= item.min;
    return true;
  });
  const chosenMaterials = new Set(chosen.map(item=>item.material));
  for (const item of automatic) {
    if (!chosenMaterials.has(item.material)) continue;
    const line = item.candidates.find(candidate => candidate.actualUl <= item.min + remaining + 1e-7);
    remaining -= line.actualUl - item.min;
    resolved.set(item.material,line);
  }
  return entries.map(([material])=>resolved.get(material)).filter(Boolean);
}


export function allStockLines(data,sets,materials,targetMol) {
  const first=Object.fromEntries(sets.map(({setNumber,masses,experiment})=>[setNumber,setStockLines(data,masses,materials,setNumber,targetMol,experiment)]));
  const volumes={};
  for(const lines of Object.values(first)) for(const line of lines) {
    if(!line.plan.auto||line.plan.error||!line.stock||!(line.plan.idealUl>0)) continue;
    (volumes[line.stock.id] ||= []).push(line.plan.idealUl);
  }
  const autoPipettes=Object.fromEntries(Object.entries(volumes).map(([id,list])=>[id,choosePipette(list)?.id]).filter(([,id])=>id));
  return Object.fromEntries(sets.map(({setNumber,masses,experiment})=>[setNumber,setStockLines(data,masses,materials,setNumber,targetMol,experiment,autoPipettes)]));
}
