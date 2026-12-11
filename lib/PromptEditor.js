'use client';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from './Dialog';
import { supabase } from './supabase';
import { VIDEO_MODELS } from './demo';
import { resolve, ratiosOf } from './gen';
import { VIDEO_STYLES, revisePrompt, withStyle } from './promptchat';

const pill = {
  minHeight: 28, padding: '0 10px', borderRadius: 999, fontSize: 12,
  border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)',
  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  whiteSpace: 'nowrap', minWidth: 0,
};
const chip = { minHeight: 26, padding: '0 10px', borderRadius: 999, fontSize: 11, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)', cursor: 'pointer' };
const chipOn = { ...chip, background: 'var(--acc)', borderColor: 'var(--acc)', color: '#fff' };
const chipInherit = { ...chip, borderStyle: 'dashed', opacity: 0.9 };
const chipInheritOn = { ...chipInherit, background: 'var(--acc)', borderColor: 'var(--acc)', borderStyle: 'solid', color: '#fff', opacity: 1 };
const panelBox = { position: 'absolute', bottom: 'calc(100% + 6px)', left: 0, right: 0, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 12, boxShadow: '0 -6px 20px rgba(0,0,0,.45)', padding: 10, zIndex: 20, maxHeight: '60vh', overflowY: 'auto' };

const STYLE_BG = {
  '卡通': 'linear-gradient(135deg,#FFB347,#FFCC33)',
  '3D动画': 'linear-gradient(135deg,#4FACFE,#00F2FE)',
  '日系动漫': 'linear-gradient(135deg,#FF9A9E,#FECFEF)',
  '写实': 'linear-gradient(135deg,#8E9EAB,#EEF2F3)',
  '电影感': 'linear-gradient(135deg,#232526,#414345)',
  '国风古风': 'linear-gradient(135deg,#D4AF37,#8B0000)',
  '水墨': 'linear-gradient(135deg,#BDC3C7,#2C3E50)',
  '赛博朋克': 'linear-gradient(135deg,#FF00CC,#333399)',
  '复古胶片': 'linear-gradient(135deg,#D1913C,#FFD194)',
  '黑白': 'linear-gradient(135deg,#BDC3C7,#7F8C8D)',
  '美漫': 'linear-gradient(135deg,#F12711,#F5AF19)',
  '像素': 'linear-gradient(135deg,#43C6AC,#F8FFAE)',
  '油画': 'linear-gradient(135deg,#C33764,#1D2671)',
  '纪录片': 'linear-gradient(135deg,#757F9A,#D7DDE8)',
  '恐怖暗黑': 'linear-gradient(135deg,#000000,#434343)',
  '治愈清新': 'linear-gradient(135deg,#A8E6CF,#DCEDC1)',
};

function RatioIcon({ r }) {
  const [w, h] = String(r).split(':').map(Number);
  const m = 32;
  const iw = w >= h ? m : m * (w / h);
  const ih = h >= w ? m : m * (h / w);
  return (
    <div style={{ width: iw, height: ih, border: '1.5px solid currentColor', borderRadius: 3, display: 'grid', placeItems: 'center', fontSize: 9, lineHeight: 1, opacity: 0.9 }}>
      {r}
    </div>
  );
}

const Section = ({ title, children }) => (
  <div style={{ marginBottom: 10 }}>
    <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>{title}</div>
    {children}
  </div>
);

export function PromptEditor({ shot, gs, ps, onSave, onClose }) {
  const [msgs, setMsgs] = useState([{ role: 'ai', text: shot.prompt_text }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ model: '', aspect: '', quality: '', duration: '', style: '', ...(shot.gen || {}) });
  const [assetIds, setAssetIds] = useState(shot.asset_ids || []);
  const [assets, setAssets] = useState([]);
  const [pickFor, setPickFor] = useState(null);
  const [showReplace, setShowReplace] = useState(false);
  const [open, setOpen] = useState(null);
  const end = useRef(null);
  const modelRef = useRef(null);
  const modelBtnRef = useRef(null);
  const paramRef = useRef(null);
  const paramBtnRef = useRef(null);
  const replaceRef = useRef(null);
  const closeTimer = useRef(null);

  const eff = resolve(gs, ps, draft);
  const current = [...msgs].reverse().find((m) => m.role === 'ai').text;
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);
  useEffect(() => {
    supabase.from('assets').select('id,name,category,images').order('name').then(({ data }) => setAssets(data || []));
  }, []);

  // 替换面板展开动画 + 平滑滚动
  useEffect(() => {
    if (!pickFor) { setShowReplace(false); return; }
    if (showReplace) return;
    const r = requestAnimationFrame(() => setShowReplace(true));
    const t = setTimeout(() => {
      replaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
  }, [pickFor]);

  const openReplace = (id) => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    setPickFor(id);
  };
  const closeReplace = () => {
    setShowReplace(false);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => { setPickFor(null); closeTimer.current = null; }, 260);
  };

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (open === 'model') {
        if (modelRef.current?.contains(e.target)) return;
        if (modelBtnRef.current?.contains(e.target)) return;
      }
      if (open === 'params') {
        if (paramRef.current?.contains(e.target)) return;
        if (paramBtnRef.current?.contains(e.target)) return;
      }
      setOpen(null); closeReplace();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [open]);

  const set = (k, v) => setDraft({ ...draft, [k]: v });
  const same = (a, b) => String(a ?? '') === String(b ?? '');
  const ratios = ratiosOf(eff.model);
  const qualities = eff.model.qualities;
  const durations = eff.model.durations;
  const finalStyle = draft.style || ps?.style || '';

  const pickCat = pickFor ? assets.find((a) => a.id === pickFor)?.category : null;
  const pickPool = pickCat ? assets.filter((a) => a.category === pickCat && a.id !== pickFor) : [];

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setText(''); setOpen(null); setBusy(true);
    setMsgs((l) => [...l, { role: 'user', text: t }]);
    const next = await revisePrompt({ prompt: current, feedback: t, style: finalStyle, model: eff.model.name });
    setMsgs((l) => [...l, { role: 'ai', text: next }]);
    setBusy(false);
  }

  const footer = (
    <div style={{ position: 'relative', border: '1px solid var(--line)', borderRadius: 14, background: 'var(--panel)', padding: 6, display: 'grid', gap: 4 }}>
      {open === 'params' && (
        <div ref={paramRef} style={panelBox}>
          <Section title="比例">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button onClick={() => set('aspect', '')} style={{ ...(same(draft.aspect, '') ? chipInheritOn : chipInherit), padding: '4px 8px', minHeight: 44, display: 'grid', placeItems: 'center' }}>跟随上级</button>
              {ratios.map((r) => (
                <button key={r} onClick={() => set('aspect', r)} aria-label={r}
                  style={{ ...(same(draft.aspect, r) ? chipOn : chip), display: 'grid', placeItems: 'center', padding: '4px 6px', minWidth: 44 }}>
                  <RatioIcon r={r} />
                </button>
              ))}
            </div>
          </Section>

          <Section title="清晰度">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button onClick={() => set('quality', '')} style={same(draft.quality, '') ? chipInheritOn : chipInherit}>跟随上级</button>
              {qualities.map((q) => (
                <button key={q} onClick={() => set('quality', q)} style={same(draft.quality, q) ? chipOn : chip}>{q}</button>
              ))}
            </div>
          </Section>

          <Section title="时长">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button onClick={() => set('duration', '')} style={same(draft.duration, '') ? chipInheritOn : chipInherit}>跟随上级</button>
              {durations.map((d) => (
                <button key={d} onClick={() => set('duration', d)} style={same(draft.duration, d) ? chipOn : chip}>{d} 秒</button>
              ))}
            </div>
          </Section>

          <Section title="风格">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(60px,1fr))', gap: 6 }}>
              <button onClick={() => set('style', '')}
                style={{ position: 'relative', border: same(draft.style, '') ? '2px solid var(--acc)' : '1px solid var(--line)', borderRadius: 8, padding: 0, overflow: 'hidden', cursor: 'pointer', aspectRatio: '1', background: ps?.style ? (STYLE_BG[ps.style] || 'linear-gradient(135deg,#374151,#1f2937)') : 'linear-gradient(135deg,#374151,#1f2937)' }}>
                <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '2px 4px', background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 9, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>跟随项目{ps?.style ? `（${ps.style}）` : ''}</span>
              </button>
              {VIDEO_STYLES.map((s) => {
                const on = same(draft.style, s);
                return (
                  <button key={s} onClick={() => set('style', s)}
                    style={{ position: 'relative', border: on ? '2px solid var(--acc)' : '1px solid var(--line)', borderRadius: 8, padding: 0, overflow: 'hidden', cursor: 'pointer', aspectRatio: '1', background: STYLE_BG[s] || 'var(--panel)' }}>
                    <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '2px 4px', background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 10, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s}</span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title="引用素材（点卡片可换演员）">
            {assetIds.length === 0 ? (
              <div className="mute" style={{ fontSize: 12 }}>未引用素材。</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(88px,1fr))', gap: 10 }}>
                {assetIds.map((aid) => {
                  const a = assets.find((x) => x.id === aid);
                  if (!a) return null;
                  const img = (a.images || [])[0];
                  return (
                    <button key={aid}
                      onClick={() => (pickFor === aid ? closeReplace() : openReplace(aid))}
                      style={{ position: 'relative', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, padding: 4, cursor: 'pointer', color: 'inherit', display: 'grid', gap: 4, textAlign: 'center', minWidth: 0 }}>
                      <div style={{ width: '100%', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg)', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--mute)' }}>
                        {img ? <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '无图'}
                      </div>
                      <div style={{ fontSize: 10, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
                    </button>
                  );
                })}
              </div>
            )}

            {pickFor && (
              <div ref={replaceRef} style={{
                maxHeight: showReplace ? 2000 : 0,
                opacity: showReplace ? 1 : 0,
                overflow: 'hidden',
                marginTop: showReplace ? 10 : 0,
                transition: 'max-height .25s ease, opacity .25s ease, margin-top .25s ease',
              }}>
                <div className="card" style={{ padding: 10, display: 'grid', gap: 8 }}>
                  <div className="row">
                    <div className="g mute" style={{ fontSize: 12 }}>选择新的同类素材替换</div>
                    <button className="btn" style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }} onClick={closeReplace}>取消</button>
                  </div>
                  {pickPool.length === 0 ? <div className="mute" style={{ fontSize: 12 }}>没有可换的同类素材。</div> : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(80px,1fr))', gap: 8 }}>
                      {pickPool.map((a) => {
                        const img = (a.images || [])[0];
                        return (
                          <button key={a.id}
                            onClick={() => {
                              setAssetIds((ids) => ids.map((x) => (x === pickFor ? a.id : x)));
                              closeReplace();
                            }}
                            style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, padding: 4, cursor: 'pointer', color: 'inherit', display: 'grid', gap: 4, textAlign: 'center', minWidth: 0 }}>
                            <div style={{ width: '100%', aspectRatio: '1', borderRadius: 4, overflow: 'hidden', background: 'var(--bg)', display: 'grid', placeItems: 'center', fontSize: 11, color: 'var(--mute)' }}>
                              {img ? <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '无图'}
                            </div>
                            <div style={{ fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </Section>
        </div>
      )}

      <textarea
        value={text}
        placeholder="说说想怎么改，比如：镜头更近一点，加上雨天氛围"
        onChange={(e) => setText(e.target.value)}
        style={{ border: 0, background: 'transparent', width: '100%', minHeight: 36, maxHeight: 90, resize: 'none', padding: '4px 6px', fontSize: 13, outline: 'none', color: 'var(--ink)', fontFamily: 'inherit' }}
      />
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
        <div style={{ position: 'relative', flex: '0 0 auto', minWidth: 0 }}>
          <button ref={modelBtnRef} onClick={() => setOpen(open === 'model' ? null : 'model')} style={pill}>
            {eff.model.name}
          </button>
          {open === 'model' && (
            <div ref={modelRef} style={{ position: 'absolute', bottom: 'calc(100% + 6px)', left: 0, minWidth: 140, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 12, boxShadow: '0 -6px 20px rgba(0,0,0,.45)', padding: 8, zIndex: 20 }}>
              <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>视频模型</div>
              <button onClick={() => { set('model', ''); setOpen(null); }}
                style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '6px 8px', borderRadius: 6, border: '1px dashed var(--line)', cursor: 'pointer', background: same(draft.model, '') ? 'var(--acc)' : 'transparent', color: same(draft.model, '') ? '#fff' : 'var(--ink)', marginBottom: 4 }}>
                跟随上级
              </button>
              {VIDEO_MODELS.map((m) => {
                const on = same(draft.model, m.id);
                return (
                  <button key={m.id} onClick={() => { set('model', m.id); setOpen(null); }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '6px 8px', borderRadius: 6, border: 0, cursor: 'pointer', background: on ? 'var(--acc)' : 'transparent', color: on ? '#fff' : 'var(--ink)', whiteSpace: 'nowrap' }}>
                    {m.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button ref={paramBtnRef} onClick={() => setOpen(open === 'params' ? null : 'params')} style={{ ...pill, flex: '0 0 auto' }}>
          参数
        </button>

        <div style={{ flex: 1, minWidth: 0 }} />

        <button onClick={send} disabled={busy || !text.trim()} aria-label="发送"
          style={{ width: 28, height: 28, borderRadius: 14, border: 0, background: 'var(--acc)', color: '#fff', display: 'grid', placeItems: 'center', cursor: busy || !text.trim() ? 'default' : 'pointer', opacity: busy || !text.trim() ? 0.5 : 1, flex: '0 0 28px' }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="19" x2="12" y2="5" />
            <polyline points="5 12 12 5 19 12" />
          </svg>
        </button>
      </div>
    </div>
  );

  return (
    <Dialog title={`编辑提示词 · ${shot.title}`} onClose={onClose} footer={footer}
      actions={<button className="btn p" onClick={() => onSave({ prompt_text: withStyle(current, finalStyle), gen: draft, asset_ids: assetIds })}>保存更改</button>}>
      <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        <div className="mute" style={{ fontSize: 12 }}>不满意就说修改意见，AI 会改写提示词。选好的参数和风格，点“保存更改”时一起保存。</div>
        {msgs.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} style={{ justifySelf: 'end', maxWidth: '85%', background: 'var(--acc)', borderRadius: 12, padding: '7px 11px', whiteSpace: 'pre-wrap', fontSize: 13 }}>{m.text}</div>
          ) : (
            <div key={i} className="card" style={{ justifySelf: 'start', maxWidth: '95%', padding: 10 }}>
              <div className="mute" style={{ marginBottom: 4, fontSize: 11 }}>{i === 0 ? '当前提示词' : '修改后的提示词'}</div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{i === msgs.length - 1 ? withStyle(m.text, finalStyle) : m.text}</div>
            </div>
          )
        )}
        {busy && <div className="mute" style={{ fontSize: 12 }}>AI 正在改…</div>}
        <div ref={end} />
      </div>
    </Dialog>
  );
}