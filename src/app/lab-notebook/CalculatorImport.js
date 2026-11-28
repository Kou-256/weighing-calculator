'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/base/buttons/button';
import { RiCheckLine, RiAddLine } from '@remixicon/react';
import { readCalculatorDraft, CALCULATOR_DRAFT_KEYS } from '@/lib/notebook-calculator-import.mjs';
import { cx } from '@/utils/cx';

export default function CalculatorImport({ ready, suppressed, remaining, onImport }) {
  const [draft, setDraft] = useState(null);
  const [selected, setSelected] = useState([]);
  const [dismissed, setDismissed] = useState(false);
  const [message, setMessage] = useState('');
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    let timer;
    const refresh = () => {
      try { setDraft(readCalculatorDraft(localStorage)); }
      catch { setDraft({ items: [], error: '計算ツールの入力を読み込めません。ブラウザの保存設定を確認してください。' }); }
    };
    const storage = event => {
      if (event.key === null || CALCULATOR_DRAFT_KEYS.includes(event.key)) { clearTimeout(timer); timer = setTimeout(refresh, 100); }
    };
    refresh();
    window.addEventListener('focus', refresh); window.addEventListener('storage', storage);
    return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); window.removeEventListener('storage', storage); };
  }, []);
  useEffect(() => {
    setSelected(previous => previous.filter(number => draft?.items.some(item => item.setNumber === number && item.snapshot)));
  }, [draft?.fingerprint]);
  const valid = draft?.items.filter(item => item.snapshot) || [];
  const add = () => {
    if (adding) return;
    setMessage('');
    try {
      const fresh = readCalculatorDraft(localStorage);
      if (!fresh || fresh.fingerprint !== draft.fingerprint) { setDraft(fresh); setMessage('計算ツールの入力が更新されました。表示中の条件を確認して、もう一度追加してください。'); return; }
      const snapshots = fresh.items.filter(item => selected.includes(item.setNumber) && item.snapshot).map(item => item.snapshot);
      if (!snapshots.length) { setMessage('追加するセットを選んでください。'); return; }
      if (snapshots.length > remaining) { setMessage(`追加できる試料はあと${remaining}件です。選択数を減らしてください。`); return; }
      setAdding(true);
      if (onImport(snapshots)) { setDismissed(true); setSelected([]); }
    } catch (error) { setMessage(`追加できませんでした。${error.message}`); }
    finally { setAdding(false); }
  };
  if (!ready || suppressed || !draft) return null;
  if (dismissed) return <div className="nb-import-collapsed"><Button variant="secondary" className="nb-control-button" onClick={() => setDismissed(false)}>計算ツールの入力から追加</Button></div>;
  return <section className="nb-import" aria-labelledby="calculator-import-title">
    <div className="nb-import-heading"><h2 id="calculator-import-title">秤量計算ツールの入力を追加しますか？</h2><p>選んだセットごとに、新しい試料ノートを作成します。</p></div>
    {draft.error ? <p className="nb-error" role="alert">{draft.error}</p> : <>
      <div className="nb-import-summary"><strong>{draft.compound}</strong><span>合成モル数 {draft.targetMol} mol</span></div>
      <div className="nb-import-selection"><p className="nb-hint">追加するセットを選択</p><Button variant="ghost" className="nb-control-button" disabled={!valid.length} onClick={() => setSelected(selected.length === valid.length ? [] : valid.map(item => item.setNumber))}>{selected.length === valid.length && valid.length ? '選択を解除' : 'すべて選択'}</Button></div>
      <ul className="nb-import-sets" aria-label="取り込むセット">
        {draft.items.map(item => {
          const snapshot = item.snapshot, checked = selected.includes(item.setNumber);
          const composition = snapshot && Object.entries(snapshot.concentrations).filter(([element]) => element !== 'V' && element !== (draft.compound === 'GdVO₄' ? 'Gd' : 'Y')).map(([element, value]) => `${element} ${value}%`).join(' / ');
          return <li key={item.setNumber}><Button variant="secondary" className={cx('nb-import-set', checked && 'nb-import-set-selected')} aria-pressed={checked} disabled={!snapshot} leadingIcon={checked ? RiCheckLine : RiAddLine} onClick={() => setSelected(current => checked ? current.filter(number => number !== item.setNumber) : [...current, item.setNumber])}>
            <span className="nb-import-set-copy"><strong>セット {item.setNumber}</strong><span>{item.error || composition || '純粋系'}</span>{snapshot && <small>{snapshot.materials.filter(row => row.measured).length}件の実測値 · {snapshot.materials.filter(row => row.method === 'ストック').length}件のストック設定{snapshot.materials.some(row => row.error) ? ' · 未確定の分取条件あり' : ''}</small>}</span>
          </Button></li>;
        })}
      </ul>
      <p className="nb-hint">計算前の入力も、現在の条件で秤量値を計算して取り込みます。計算ツールの入力と既存ノートはそのまま残ります。</p>
    </>}
    {message && <p className="nb-error" role="alert">{message}</p>}
    <div className="nb-actions"><Button className="nb-control-button" disabled={!ready || adding || !selected.length || selected.length > remaining} onClick={add}>{selected.length ? `選択した${selected.length}セットを追加` : 'セットを選んで追加'}</Button><Button variant="secondary" className="nb-control-button" onClick={() => { setDismissed(true); setMessage(''); }}>今は追加しない</Button><Link className="nb-text-button" href="/yvo4-gdvo4">計算ツールで入力を確認</Link></div>
    {selected.length > remaining && <p className="nb-error" role="alert">追加できる試料はあと{remaining}件です。選択数を減らすか、ごみ箱を整理してください。</p>}
  </section>;
}
