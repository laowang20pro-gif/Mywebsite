'use client';
import { useEffect, useRef, useState } from 'react';
import { fld } from './ui';
import { Dialog } from './Dialog';
import { VIDEO_MODELS } from './demo';
import { resolve, ratiosOf } from './gen';
import { VIDEO_STYLES, revisePrompt, withStyle } from './promptchat';

const chip = { minHeight: 34, padding: '2px 12px' };
const panelBox = { position: 'absolute', bottom: '100%', marginBottom: 6, zIndex: 5, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, padding: 10, maxHeight: '50vh', overflowY: 'auto', boxShadow: '0 -6px 20px rgba(0,0,0,.4)' };

// 分镜编辑界面（手机全屏、电脑窗口）：对话改提示词。
// 底部只有两个选项：左边“视频模型”，右边“参数”（展开后分板块：比例、质量、时长、风格，每个板块只能选一个）
export function PromptEditor({ shot, gs, ps, onSave, onClose }) {
  const [msgs, setMsgs] = useState([{ role: 'ai', text: shot.prompt_text }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ model: '', aspect: '', quality: '', duration: '', style: '', ...(shot.gen || {}) });
  const [open, setOpen] = useState(null); // 'model' | 'params'
  const end = useRef(null);

  const eff = resolve(gs, ps, draft);
  const current = [...msgs].reverse().find((m) => m.role === 'ai').text;
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  const set = (k, v) => setDraft({ ...draft, [k]: v });
  const sections = [
    ['aspect', '视频比例', [['', `默认（${eff.aspect}）`], ...ratiosOf(eff.model).map((r) => [r, r])]],
    ['quality', '视频质量', [['', `默认（${eff.quality}）`], ...eff.model.qualities.map((q) => [q, q])]],
    ['duration', '时长', [['', `默认（${eff.duration}秒）`], ...eff.model.durations.map((d) => [d, `${d} 秒`])]],
    ['style', '风格', [['', '不指定'], ...VIDEO_STYLES.map((s) => [s, s])]],
  ];
  const same = (a, b) => String(a ?? '') === String(b ?? '');

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setText(''); setOpen(null); setBusy(true);
    setMsgs((l) => [...l, { role: 'user', text: t }]);
    const next = await revisePrompt({ prompt: current, feedback: t, style: draft.style, model: eff.model.name });
    setMsgs((l) => [...l, { role: 'ai', text: next }]);
    setBusy(false);
  }

  const footer = (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
        <textarea style={{ ...fld, minHeight: 48, maxHeight: 120, flex: 1 }} value={text} placeholder="说说想怎么改，比如：镜头更近一点，加上雨天氛围" onChange={(e) => setText(e.target.value)} />
        <button className="btn p" disabled={busy || !text.trim()} onClick={send}>发送</button>
      </div>
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        {open === 'model' && (
          <div style={{ ...panelBox, left: 0 }}>
            <div className="mute" style={{ marginBottom: 6 }}>视频模型</div>
            <div className="row">
              {[['', `跟随上级（${eff.model.name}）`], ...VIDEO_MODELS.map((m) => [m.id, m.name])].map(([v, name]) => (
                <button key={v} className={'btn' + (same(draft.model, v) ? ' p' : '')} style={chip} onClick={() => { set('model', v); setOpen(null); }}>{name}</button>
              ))}
            </div>
          </div>
        )}
        {open === 'params' && (
          <div style={{ ...panelBox, right: 0, width: 'min(100%, 440px)' }}>
            {sections.map(([k, label, opts]) => (
              <div key={k} style={{ marginBottom: 10 }}>
                <div className="mute" style={{ marginBottom: 6 }}>{label}</div>
                <div className="row">
                  {opts.map(([v, name]) => (
                    <button key={String(v)} className={'btn' + (same(draft[k], v) ? ' p' : '')} style={chip} onClick={() => set(k, v)}>{name}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <button className="btn" style={chip} onClick={() => setOpen(open === 'model' ? null : 'model')}>视频模型：{eff.model.name} {open === 'model' ? '▼' : '▲'}</button>
        <button className="btn" style={chip} onClick={() => setOpen(open === 'params' ? null : 'params')}>
          参数：{eff.aspect} · {eff.quality} · {eff.duration}秒{draft.style ? ` · ${draft.style}` : ''} {open === 'params' ? '▼' : '▲'}
        </button>
      </div>
    </div>
  );

  return (
    <Dialog title={`编辑提示词 · ${shot.title}`} onClose={onClose} footer={footer}
      actions={<button className="btn p" onClick={() => onSave({ prompt_text: withStyle(current, draft.style), gen: draft })}>保存更改</button>}>
      <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        <div className="mute">不满意就说修改意见，AI 会改写提示词。选好的参数和风格，点“保存更改”时一起保存。</div>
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
    </Dialog>
  );
}

