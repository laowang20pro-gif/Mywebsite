'use client';
import { useState } from 'react';
import { fld, Field } from './ui';
import { Dialog } from './Dialog';
import { LLM_MODELS } from './chat';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 演示：按意见改大纲，只是把意见标注在后面，不是真的改写。以后换成真实文字模型。
async function reviseOutline({ outline, feedback }) {
  await wait(900);
  return outline.replace(/（已按意见调整：[^）]*）$/, '') + `（已按意见调整：${feedback.slice(0, 30)}）`;
}

// 编辑这一集：可以直接改集名和大纲，也可以让 AI 按你的意见改大纲
export function EpisodeEditor({ ep, onSave, onClose }) {
  const [title, setTitle] = useState(ep.title);
  const [outline, setOutline] = useState(ep.synopsis || '');
  const [history, setHistory] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState(LLM_MODELS[0]);
  const [open, setOpen] = useState(false);

  async function ask() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true); setText('');
    const next = await reviseOutline({ outline, feedback: t, model: model.name });
    setHistory((h) => [...h, outline]);
    setOutline(next);
    setBusy(false);
  }

  const footer = (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
        <textarea style={{ ...fld, minHeight: 48, maxHeight: 120, flex: 1 }} value={text} placeholder="让 AI 修改大纲，比如：加一个反转结尾" onChange={(e) => setText(e.target.value)} />
        <button className="btn p" disabled={busy || !text.trim()} onClick={ask}>{busy ? '修改中…' : 'AI 修改'}</button>
      </div>
      <div style={{ position: 'relative' }} className="row">
        {open && (
          <div style={{ position: 'absolute', left: 0, bottom: '100%', marginBottom: 6, zIndex: 5, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, padding: 10, boxShadow: '0 -6px 20px rgba(0,0,0,.4)' }}>
            <div className="row">
              {LLM_MODELS.map((m) => <button key={m.id} className={'btn' + (m.id === model.id ? ' p' : '')} style={{ minHeight: 34, padding: '2px 12px' }} onClick={() => { setModel(m); setOpen(false); }}>{m.name}</button>)}
            </div>
          </div>
        )}
        <button className="btn" style={{ minHeight: 34, padding: '2px 12px' }} onClick={() => setOpen(!open)}>语言模型：{model.name} {open ? '▼' : '▲'}</button>
        {history.length > 0 && <button className="btn" style={{ minHeight: 34, padding: '2px 12px' }} onClick={() => { setOutline(history[history.length - 1]); setHistory(history.slice(0, -1)); }}>撤销上一次 AI 修改</button>}
      </div>
    </div>
  );

  return (
    <Dialog title={`编辑第${ep.number}集`} onClose={onClose} footer={footer}
      actions={<button className="btn p" onClick={() => onSave({ title: title.trim() || ep.title, synopsis: outline })}>保存</button>}>
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="集名"><input style={fld} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="大纲（可以直接改，也可以用下面的 AI 修改）">
          <textarea style={{ ...fld, minHeight: 260 }} value={outline} onChange={(e) => setOutline(e.target.value)} />
        </Field>
        <div className="mute"><span className="tag">演示模式</span> AI 修改现在只是在后面标注你的意见，接上真实文字模型后才会真的改写。</div>
      </div>
    </Dialog>
  );
}
