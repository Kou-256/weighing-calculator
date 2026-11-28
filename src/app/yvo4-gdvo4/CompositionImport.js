"use client";

import React from "react";
import { parseComposition, compositionState } from "../../lib/composition-import.mjs";

const MAX_SETS = 20;
const EXAMPLE = "セット\tBi\tTm\tEu\n1\t0.194\t0.322\t0.002\n2\t0.238\t1.616\t0.008";

export default function CompositionImport({ allowedElements, fallbackElements, hostElement, onApply }) {
  const [text, setText] = React.useState("");
  const [fileName, setFileName] = React.useState("");
  const [parsed, setParsed] = React.useState(null);
  const [selected, setSelected] = React.useState([]);
  const [message, setMessage] = React.useState("");
  const fileRef = React.useRef(null);

  const preview = (value) => {
    setMessage("");
    const result = parseComposition(value, { allowedElements, fallbackElements });
    setParsed(result);
    setSelected(result.error ? [] : result.rows.slice(0, MAX_SETS).map((_, index) => index));
  };

  const readFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 2_000_000) { setParsed({ error: "ファイルは2 MB以下にしてください。" }); return; }
    const content = await file.text();
    setFileName(file.name);
    setText(content);
    preview(content);
  };

  const toggleRow = (index) => setSelected((current) => current.includes(index)
    ? current.filter((item) => item !== index)
    : [...current, index].sort((a, b) => a - b));

  const apply = () => {
    if (!parsed || parsed.error || !selected.length || selected.length > MAX_SETS) return;
    const state = compositionState(parsed, selected);
    onApply(state);
    setMessage(`${state.setCount}セット分の組成（${state.elements.join("・")}）を読み込みました。「計算する」を押して秤量値を確認してください。${state.rounded ? "小数点以下8桁を超える値は8桁に丸めました。" : ""}`);
    setParsed(null);
  };

  const tooMany = parsed && !parsed.error && selected.length > MAX_SETS;

  return (
    <details className="stock-details composition-import">
      <summary>組成を読み込む（表の貼り付け・CSV・PhosNavia）</summary>
      <p>表をそのまま貼り付けるか、CSVファイルを選びます。1行目は「セット, Bi, Tm, Eu」のような見出しにしてください（Bi_pct のような列名、空欄は0として扱います）。PhosNaviaの推薦結果（recommendations_*.csv）はそのまま選べ、sample_id を試料IDとして残します。</p>
      <label className="stock-field">
        貼り付け
        <textarea
          rows={5}
          value={text}
          placeholder={EXAMPLE}
          onChange={(event) => { setText(event.target.value); setFileName(""); setParsed(null); }}
        />
      </label>
      <div className="stock-toolbar">
        <button type="button" className="secondary-button" onClick={() => preview(text)} disabled={!text.trim()}>内容を確認</button>
        <button type="button" className="secondary-button" onClick={() => fileRef.current?.click()}>CSVファイルを選ぶ</button>
        <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden onChange={readFile} />
      </div>
      {fileName && <p className="stock-caption">読み込んだファイル：{fileName}</p>}
      {parsed?.error && <p className="stock-warning" role="alert">{parsed.error}</p>}
      {parsed && !parsed.error && (
        <div className="composition-preview">
          <p className="stock-caption">
            {parsed.source === "phosnavia" ? "PhosNaviaの推薦結果として読み取りました。" : "表として読み取りました。"}
            母体 {hostElement} のサイトを置換する元素：{parsed.elements.join("・")}。読み込むと、いまの添加元素・濃度・セット数・実測値と完了チェックを置き換えます（ストック台帳・使用履歴は残ります）。
          </p>
          {parsed.warnings.map((warning) => <p key={warning} className="stock-caption">{warning}</p>)}
          <div className="stock-series-wrap">
            <table className="stock-series">
              <thead>
                <tr><th>使う</th><th>読込後のセット</th>{parsed.rows.some((row) => row.label) && <th>試料ID</th>}{parsed.elements.map((element) => <th key={element}>{element}（mol%）</th>)}</tr>
              </thead>
              <tbody>
                {parsed.rows.map((row, index) => {
                  const position = selected.indexOf(index);
                  return (
                    <tr key={index}>
                      <td><label className="weighted-check"><input type="checkbox" aria-label={`${index + 1}行目を読み込む`} checked={position >= 0} onChange={() => toggleRow(index)} /></label></td>
                      <td>{position >= 0 ? `セット ${position + 1}` : "—"}</td>
                      {parsed.rows.some((item) => item.label) && <td>{row.label || "—"}</td>}
                      {parsed.elements.map((element) => <td key={element}>{row.values[element]}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {tooMany && <p className="stock-warning">一度に読み込めるのは{MAX_SETS}セットまでです。チェックを外して{MAX_SETS}行以下にしてください。</p>}
          <button type="button" className="primary-button" onClick={apply} disabled={!selected.length || tooMany}>{selected.length}セットとして読み込む</button>
        </div>
      )}
      {message && <p className="stock-success" role="status">{message}</p>}
    </details>
  );
}
