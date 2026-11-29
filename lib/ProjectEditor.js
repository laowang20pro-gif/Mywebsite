'use client';
import { useState, useRef, useEffect } from 'react';
import { Dialog } from './Dialog';
import { fld, Field, CATS } from './ui';
import { VIDEO_MODELS } from './demo';
import { VIDEO_STYLES } from './promptchat';

const chip = { minHeight: 26, padding: '0 10px', borderRadius: 999, fontSize: 11, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)', cursor: 'pointer' };
const chipOn = { ...chip, background: 'var(--acc)', borderColor: 'var(--acc)', color: '#fff' };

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

const RATIOS = ['9:16', '16:9', '1:1'];
const EP_SECS = [30, 60, 120, 180, 300];
const fmtSec = (s) => (Number(s) % 60 === 0 ? `${s / 60} 分钟` : `${s} 秒`);

function RatioIcon({ r }) {
  const [w, h] = String(r).split(':').map(Number);
  const m = 28;
  const iw = w >= h ? m : m * (w / h);
  const ih = h >= w ? m : m * (h / w);
  return (
    <div style={{ width: iw, height: ih, border: '1.5px solid currentColor', borderRadius: 3, display: 'grid', placeItems: 'center', fontSize: 9, lineHeight: 1, opacity: 0.9 }}>
      {r}
    </div>
  );
}

export function ProjectEditor({ project, assets, projectAssets, onClose, onSave }) {
  const [name, setName] = useState(project.name || '');
  const [model, setModel] = useState(project.settings?.model || VIDEO_MODELS[0].id);
  const [aspect, setAspect] = useState(project.aspect || RATIOS[0]);
  const [quality, setQuality] = useState(project.settings?.quality || '');
  const [style, setStyle] = useState(project.style || VIDEO_STYLES[0]);
  const [roleMap, setRoleMap] = useState({});
  const [epSec, setEpSec] = useState(project.episode_seconds || EP_SECS[0]);
  const [pickFor, setPickFor] = useState(null);
  const [showPanel, setShowPanel] = useState(false);
  const panelRef = useRef(null);
  const closeTimer = useRef(null);

  useEffect(() => {
    if (!pickFor) { setShowPanel(false); return; }
    if (showPanel) return;
    const r = requestAnimationFrame(() => setShowPanel(true));
    const t = setTimeout(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
  }, [pickFor]);

  const openPanel = (id) => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    setPickFor(id);
  };
  const closePanel = () => {
    setShowPanel(false);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => { setPickFor(null); closeTimer.current = null; }, 260);
  };

  const curModel = VIDEO_MODELS.find((m) => m.id === model) || VIDEO_MODELS[0];
  const qualities = curModel.qualities;
  const finalQuality = qualities.includes(quality) ? quality : qualities[0];
  const same = (a, b) => String(a ?? '') === String(b ?? '');

  const projItems = projectAssets.map((r) => {
    const curId = roleMap[r.asset_id] || r.asset_id;
    const cur = assets.find((a) => a.id === curId);
    return { ...r, cur };
  });
  const pickCat = pickFor ? assets.find((a) => a.id === pickFor)?.category : null;
  const pickPool = pickCat ? assets.filter((a) => a.category === pickCat && a.id !== pickFor) : [];

  function submit() {
    const settings = { ...(project.settings || {}), model, quality: finalQuality };
    delete settings.duration;
    onSave({
      patch: {
        name: (name || '').trim() || project.name,
        style,
        aspect,
        episode_seconds: Number(epSec) || null,
        settings,
      },
      roleMap,
    });
  }

  return (
    <Dialog title="编辑项目" onClose={onClose} actions={<button className="btn p" onClick={submit}>保存更改</button>}>
      <div style={{ display: 'grid', gap: 14 }}>
        <Field label="名称"><input style={fld} value={name} onChange={(e) => setName(e.target.value)} /></Field>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>视频模型</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {VIDEO_MODELS.map((m) => (
              <button key={m.id} onClick={() => setModel(m.id)} style={same(model, m.id) ? chipOn : chip}>{m.name}</button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>画面比例</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {RATIOS.map((r) => (
              <button key={r} onClick={() => setAspect(r)} aria-label={r}
                style={{ ...(same(aspect, r) ? chipOn : chip), display: 'grid', placeItems: 'center', padding: '4px 6px', minWidth: 44 }}>
                <RatioIcon r={r} />
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>清晰度</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {qualities.map((q) => (
              <button key={q} onClick={() => setQuality(q)} style={same(finalQuality, q) ? chipOn : chip}>{q}</button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>单集时长</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {EP_SECS.map((s) => (
              <button key={s} onClick={() => setEpSec(s)} style={same(epSec, s) ? chipOn : chip}>{fmtSec(s)}</button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>视觉风格</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(60px,1fr))', gap: 6 }}>
            {VIDEO_STYLES.map((s) => {
              const on = style === s;
              return (
                <button key={s} onClick={() => setStyle(s)}
                  style={{ position: 'relative', border: on ? '2px solid var(--acc)' : '1px solid var(--line)', borderRadius: 8, padding: 0, overflow: 'hidden', cursor: 'pointer', aspectRatio: '1', background: STYLE_BG[s] || 'var(--panel)' }}>
                  <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '2px 4px', background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 10, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>引用素材（点卡片可换演员）</div>
          {projItems.length === 0 && <div className="mute" style={{ fontSize: 12 }}>项目没有关联素材。</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(88px,1fr))', gap: 10 }}>
            {projItems.map((it) => {
              const img = (it.cur?.images || [])[0];
              return (
                <button key={it.asset_id}
                  onClick={() => (pickFor === it.asset_id ? closePanel() : openPanel(it.asset_id))}
                  style={{ position: 'relative', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, padding: 4, cursor: 'pointer', color: 'inherit', display: 'grid', gap: 4, textAlign: 'center', minWidth: 0 }}>
                  <div style={{ width: '100%', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg)', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--mute)' }}>
                    {img ? <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '无图'}
                  </div>
                  <div style={{ fontSize: 10, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {it.role_name ? `${it.role_name}·${it.cur?.name || ''}` : `${CATS[it.cur?.category] || ''}·${it.cur?.name || ''}`}
                  </div>
                </button>
              );
            })}
          </div>

          {pickFor && (
            <div ref={panelRef}
              style={{
                maxHeight: showPanel ? 2000 : 0,
                opacity: showPanel ? 1 : 0,
                overflow: 'hidden',
                marginTop: showPanel ? 10 : 0,
                transition: 'max-height .25s ease, opacity .25s ease, margin-top .25s ease',
              }}>
              <div className="card" style={{ padding: 10, display: 'grid', gap: 8 }}>
                <div className="row">
                  <div className="g mute" style={{ fontSize: 12 }}>选择新的同类素材替换</div>
                  <button className="btn" style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }} onClick={closePanel}>取消</button>
                </div>
                {pickPool.length === 0 ? <div className="mute" style={{ fontSize: 12 }}>没有可换的同类素材。</div> : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(80px,1fr))', gap: 8 }}>
                    {pickPool.map((a) => {
                      const img = (a.images || [])[0];
                      return (
                        <button key={a.id}
                          onClick={() => { setRoleMap({ ...roleMap, [pickFor]: a.id }); closePanel(); }}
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
        </div>
      </div>
    </Dialog>
  );
}