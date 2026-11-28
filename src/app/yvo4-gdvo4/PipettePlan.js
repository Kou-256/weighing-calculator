"use client";

import React from "react";
import { counterDigits, formatSetting } from "../../lib/pipette-plan.mjs";

const MODEL_INFO = {
  micro: { model: "AUP-1000+", range: "100–1000 µL", step: "1 µL刻み", reading: "4桁すべてµL（例：0 5 0 0 = 500 µL）" },
  large: { model: "AUP-10000+", range: "1–10 mL", step: "0.01 mL刻み", reading: "上2桁がmL、白抜きの下2桁が小数点以下（例：0 2 5 0 = 2.50 mL）" },
};

// Counter window of the DIGIFIT AUP+ (manual fig. B): digits read top to bottom,
// aligned to the point mark below. White (outlined) digits are decimals.
export function PipetteCounter({ pipetteId, settingUl, size = 1 }) {
  const digits = counterDigits(pipetteId, settingUl);
  const cell = 26, top = 6, width = 44;
  const height = top + cell * 4 + 30;
  return (
    <svg className="pipette-counter" width={width * size} height={height * size} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`カウンタ表示 ${digits.map((d) => d.digit).join(" ")}（${formatSetting(pipetteId, settingUl)}）`}>
      <rect x="4" y="1" width={width - 8} height={top + cell * 4 + 4} rx="6" className="counter-body" />
      {digits.map(({ digit, decimal }, index) => {
        const y = top + index * cell;
        return (
          <g key={index}>
            <rect x="8" y={y} width={width - 16} height={cell - 3} rx="3" className={decimal ? "counter-cell is-decimal" : "counter-cell"} />
            <text x={width / 2} y={y + cell / 2 + 4} textAnchor="middle" className={decimal ? "counter-digit is-decimal" : "counter-digit"}>{digit}</text>
          </g>
        );
      })}
      <g className="counter-mark">
        {[10, 15, 20, 24, 28, 33].map((x) => <line key={x} x1={x} x2={x} y1={top + cell * 4 + 5} y2={top + cell * 4 + 9} />)}
        <path d={`M${width / 2} ${top + cell * 4 + 7} l-7 12 h14 z`} />
      </g>
    </svg>
  );
}

function PipetteBadge({ pipette }) {
  return <span className={`pipette-badge is-${pipette.id}`}>{MODEL_INFO[pipette.id]?.model || pipette.name}<small>{MODEL_INFO[pipette.id]?.range}</small></span>;
}

const setText = (item, setLabel) => `セット${item.setNumber}${setLabel(item.setNumber) ? `（${setLabel(item.setNumber)}）` : ""}`;

export default function PipettePlan({ plan, setLabel, unresolvedSets = [], showGuide = true, perSet = false, title = "ピペットの使い方（チップ節約）" }) {
  const titleId = React.useId();
  if (!plan.groups.length) return null;
  const usedModels = [...new Set(plan.groups.map((group) => group.pipette.id))];
  return (
    <section className={perSet ? "pipette-plan is-inline" : "pipette-plan"} aria-labelledby={titleId}>
      <div className="stock-dose-title">
        <h3 id={titleId}>{title}</h3>
        <span>{perSet ? "同じ溶液で共用：" : ""}チップ {plan.tips} 本{plan.naiveTips > plan.tips ? `（セットごとに交換すると ${plan.naiveTips} 本）` : ""}</span>
      </div>
      {showGuide && <p className="stock-caption">同じ溶液は1本のピペット・1本のチップで、全セット分を続けて入れます。1 mL未満が1つでもある溶液は、1 mLを超える分も AUP-1000+ で複数回に分けて入れ、ピペットとチップを増やしません。目盛は大きい値から小さい値の順に合わせます（減らす方向は直接合わせられます。増やすときは一度半回転越えてから戻します）。</p>}
      {showGuide && <div className="pipette-legend">
        {usedModels.map((id) => (
          <div key={id} className="pipette-legend-item">
            <PipetteCounter pipetteId={id} settingUl={id === "large" ? 2500 : 500} size={0.8} />
            <div>
              <strong>{MODEL_INFO[id].model}</strong>
              <p className="stock-caption">{MODEL_INFO[id].range}・{MODEL_INFO[id].step}</p>
              <p className="stock-caption">読み方：{MODEL_INFO[id].reading}。数字を下のポイントマーク（▲）に合わせます。</p>
            </div>
          </div>
        ))}
      </div>}
      <ol className="pipette-groups">
        {plan.groups.map((group, groupIndex) => (
          <li key={group.id} className="pipette-group">
            <div className="pipette-group-title">
              {!perSet && <strong><span className="pipette-step-number">{groupIndex + 1}</span>{group.name}</strong>}
              <PipetteBadge pipette={group.pipette} />
            </div>
            <p className="stock-caption">同じ溶液には同じチップを使い、以下の数字に合わせて分取します。{group.common ? `目盛は ${formatSetting(group.pipette.id, group.common)} のまま回数で調整します。` : ""}</p>
            <ol className="pipette-operations">
              {group.operations.map((operation) => (
                <li key={operation.settingUl} className="pipette-operation">
                  <PipetteCounter pipetteId={group.pipette.id} settingUl={operation.settingUl} />
                  <div>
                    <p className="pipette-setting">{formatSetting(group.pipette.id, operation.settingUl)} に合わせる</p>
                    <ul>
                      {operation.items.map((item) => (
                        <li key={item.setNumber}>{setText(item, setLabel)}に <b>{item.count}回</b>{item.count > 1 ? `（計 ${formatSetting(group.pipette.id, operation.settingUl * item.count)}）` : ""}</li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
            <p className="stock-caption">{perSet ? `このセットは${group.aspirations}回分注。同じ溶液の次のセットへは、汚染がなければ同じチップで続けます。` : `終わったらチップを捨てます（${group.aspirations}回分注）。`}</p>
          </li>
        ))}
      </ol>
      {unresolvedSets.length > 0 && <p className="stock-warning">セット{unresolvedSets.join("・")}は分取条件が未確定のため、この手順に含めていません。</p>}
      <p className="stock-caption">チップを使い回すのは同じ溶液の間だけです。チップの先端が受け側の液・容器の内壁の液に触れたとき、別の溶液に移るときは交換してください。操作はフォワード法で行います。</p>
    </section>
  );
}
