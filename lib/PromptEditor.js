'use client';
import { useEffect, useRef, useState } from 'react';
import { fld } from './ui';
import { VIDEO_MODELS } from './demo';
import { resolve } from './gen';
import { VIDEO_STYLES, revisePrompt, withStyle } from './promptchat';

const chip = { minHeight: 34, padding: '2px 12px' };

// 像主页一样的对话框：选视频参数，对话改提示词，满意了点“保存更改”
export function PromptEditor({ shot, gs, ps, onSave, onClose }) {
  const [msgs, setMsgs] = useState([{ role: 'ai', text: shot.prompt_text }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ model: '', quality: '', duration: '', style: '', ...(shot.gen || {}) });
  const [open, setOpen] = useState(null);
  const end = useRef(null);

  const eff = resolve(gs, ps, draft);
  const current = [...msgs].reverse().find((m) => m.role === 'ai').text;
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  const choices = {
    model: [['', `跟随上级（${eff.model.name}）`], ...VIDEO_MODELS.map((m) => [m.id, m.name])],
    style: [['', '不指定'], ...VIDEO_STYLES.map((s) => [s, s])],
    quality: [['', `跟随上级（${eff.quality}）`], ...eff.model.qualities.map((q) => [q, q])],
    duration: [['', `跟随上级（${eff.duration}秒）`], ...eff.model.durations.map((d) => [d, `${d} 秒`])],
  };
  const labels = { model: ['视频模型', eff.model.name], style: ['视频风格', draft.style || '不指定'], quality: ['清晰度', eff.quality], duration: ['时长', `${eff.duration}秒`] };
  const pick = (k, v) => { setDraft({ ...draft, [k]: v }); setOpen(null); };

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setText(''); setOpen(null); setBusy(true);
    setMsgs((l) => [...l, { role: 'user', text: t }]);
    const next = await revisePrompt({ prompt: current, feedback: t, style: draft.style, model: eff.model.name });
    setMsgs((l) => [...l, { role: 'ai', text: next }]);
    setBusy(false);
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 95, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
        <button className="btn" onClick={onClose}>关闭</button>
        <b style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>编辑提示词 · {shot.title}</b>
        <button className="btn p" onClick={() => onSave({ prompt_text: withStyle(current, draft.style), gen: draft })}>保存更改</button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'grid', gap: 12, alignContent: 'start' }}>
        <div className="mute">不满意就说修改意见，AI 会改写提示词。选好的视频参数和风格，点“保存更改”时一起保存。</div>
        {msgs.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} style={{ justifySelf: 'end', maxWidth: '85%', background: 'var(--acc)', borderRadius: 12, padding: '8px 12px', whiteSpace: 'pre-wrap' }}>{m.text}</div>
          ) : (
            <div key={i} className="card" style={{ justifySelf: 'start', maxWidth: '95%' }}>
              <div className="mute" style={{ marginBottom: 4 }}>{i === 0 ? '当前提示词' : '修改后的提示词'}</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{i === msgs.length - 1 ? withStyle(m.text, draft.style) : m.text}</div>
            </div>
          )
        )}
        {busy && <div className="mute">AI 正在改…</div>}
        <div ref={end} />
      </div>

      <div style={{ padding: '10px 12px calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--line)', display: 'grid', gap: 8 }}>
        <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
          <textarea style={{ ...fld, minHeight: 48, maxHeight: 140, flex: 1 }} value={text} placeholder="说说想怎么改，比如：镜头更近一点，加上雨天氛围" onChange={(e) => setText(e.target.value)} />
          <button className="btn p" disabled={busy || !text.trim()} onClick={send}>发送</button>
        </div>
        <div style={{ position: 'relative' }}>
          {open && (
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: '100%', marginBottom: 6, zIndex: 5, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, padding: 10, maxHeight: '45vh', overflowY: 'auto', boxShadow: '0 -6px 20px rgba(0,0,0,.4)' }}>
              <div className="mute" style={{ marginBottom: 6 }}>{labels[open][0]}</div>
              <div className="row">
                {choices[open].map(([v, name]) => (
                  <button key={String(v)} className={'btn' + (String(draft[open] ?? '') === String(v) ? ' p' : '')} style={chip} onClick={() => pick(open, v)}>{name}</button>
                ))}
              </div>
            </div>
          )}
          <div className="row">
            {Object.keys(labels).map((k) => (
              <button key={k} className="btn" style={chip} onClick={() => setOpen(open === k ? null : k)}>{labels[k][0]}：{labels[k][1]} {open === k ? '▼' : '▲'}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
