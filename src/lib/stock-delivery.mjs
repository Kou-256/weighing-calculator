import { dosePlan, oxideById } from "./stocks.mjs";
import { choosePipette, validTotalVolume } from "./pipette-plan.mjs";

export const deliveryKey=(setNumber,material)=>`${setNumber}:${material}`;

// Legacy material-wide selections remain defaults until a set is edited.
export function getDelivery(data,material,setNumber) {
  return data.delivery?.[deliveryKey(setNumber,material)] ?? data.delivery?.[material] ?? {};
}

export function updateDelivery(data,material,setNumber,patch) {
  return {...data,delivery:{...data.delivery,[deliveryKey(setNumber,material)]:{...getDelivery(data,material,setNumber),...patch}}};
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
  return {material,requiredMol,stock,plan,signature,key,draft,actualUl,invalid,experiment};
}

const requiredMolOf=(mass,molarMass)=>mass/molarMass*2;

export function setStockLines(data,masses,materials,setNumber,targetMol,experiment={},autoPipettes={}) {
  return Object.entries(masses).filter(([material])=>material!=="V₂O₅").map(([material,mass])=>{
    const stockId=getDelivery(data,material,setNumber).stockId;
    return stockLine(data,material,requiredMolOf(mass,materials[material]),setNumber,targetMol,experiment,autoPipettes[stockId]||null);
  }).filter(Boolean);
}

// sets: [{setNumber, masses, experiment}]. Picks one pipette per stock solution
// (all sets together) so that the same tip can be reused for that solution.
export function allStockLines(data,sets,materials,targetMol) {
  const volumes={};
  for(const {setNumber,masses,experiment} of sets) for(const line of setStockLines(data,masses,materials,setNumber,targetMol,experiment)) {
    if(!line.plan.auto||line.plan.error||!line.stock||!(line.plan.idealUl>0)) continue;
    (volumes[line.stock.id] ||= []).push(line.plan.idealUl);
  }
  const autoPipettes=Object.fromEntries(Object.entries(volumes).map(([id,list])=>[id,choosePipette(list)?.id]).filter(([,id])=>id));
  return Object.fromEntries(sets.map(({setNumber,masses,experiment})=>[setNumber,setStockLines(data,masses,materials,setNumber,targetMol,experiment,autoPipettes)]));
}
