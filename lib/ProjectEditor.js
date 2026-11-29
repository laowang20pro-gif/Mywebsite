'use client';
import { useState } from 'react';
import { Dialog } from './Dialog';
import { fld, Field, CATS } from './ui';
import { VIDEO_MODELS } from './demo';
import { resolve } from './gen';

const pill = {
  minHeight: 28, padding: '0 8px', borderRadius: 999, fontSize: 12,
  border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)',
  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0,
};
const chip = { minHeight: 26, padding: '0 10px', borderRadius: 999, fontSize: 11, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)', cursor: 'pointer' };
const chipOn = { ...chip, background: 'var(--acc)', borderColor: 'var(--acc)', color: '#fff' };
const chipInherit = { ...chip, borderStyle: 'dashed' };
const chipInheritOn = { ...chipInherit, background: 'var(--acc)', borderColor: 'var(--acc)', borderStyle: 'solid', color: '#fff' };
const popBox = { position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,.5)', padding: 8, zIndex: 20, maxHeight: '50vh', overflowY: 'auto' };

const RATIOS = ['9:16', '16:9', '1:1'];
const EP_SECS = [30, 60, 120, 180, 300];
const fmtSec = (s) => (Number(s) % 60 === 0 ? `${s / 60} 分钟` : `${s} 秒`);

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

export function ProjectEditor({ project, assets, projectAssets, gs, onClose, onSave }) {
  const [name, setName] = useState(project.name || '');
  const [genre, setGenre] = useState(project.genre || '');
  const [style, setStyle] = useState(project.style || '');
  const [aspect, setAspect] = useState(project.aspect || '');
  const [epSec, setEpSec] = useState(project.episode_seconds || '');
  const [model, setModel] = useState(project.settings?.model || '');
  const [quality, setQuality] = useState(project.settings?.quality || '');
  const [duration, setDuration] = useState(project.settings?.duration || '');
  const [roleMap, setRoleMap] = useState({}); // { oldAssetId: newAssetId }
  const [open, setOpen] = useState(null); // 'model'
  const [pickFor, setPickFor] = useState(null); // 正在换的旧 asset_id

  const eff = resolve(gs, { model, quality, duration }, {});
  const curModel = model ? (VIDEO_MODELS.find((m) => m.id === model) || eff.model) : eff.model;
  const qualities = curModel.qualities;
  const durations = curModel.durations;
  const same = (a, b) => String(a ?? '') === String(b ?? '');

  const projItems = projectAssets.map((r) => {
    const curId = roleMap[r.asset_id] || r.asset_id;
    const cur = assets.find((a) => a.id === curId);
    return { ...r, cur };
  });
  const pickCat = pickFor ? assets.find((a) => a.id === pickFor)?.category : null;
  const pickPool = pickCat ? assets.filter((a) => a.category === pickCat && a.id !== pickFor) : [];

  function submit() {
    onSave({
      patch: {
        name: (name || '').trim() || project.name,
        genre, style, aspect,
        episode_seconds: epSec ? Number(epSec) : null,
        settings: { ...(project.settings || {}), model: model || '', quality: quality || '', duration: duration || '' },
      },
      roleMap,
    });
  }

  return (
    <Dialog title="编辑项目" onClose={onClose} actions={<button className="btn p" onClick={submit}>保存更改</button>}>
      <div style={{ display: 'grid', gap: 14 }}>
        <Field label="名称"><input style={fld} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="题材"><input style={fld} value={genre} onChange={(e) => setGenre(e.target.value)} /></Field>
        <Field label="视觉风格"><input style={fld} value={style} onChange={(e) => setStyle(e.target.value)} /></Field>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>画面比例</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button onClick={() => setAspect('')} style={{ ...(aspect === '' ? chipInheritOn : chipInherit), padding: '4px 8px', minHeight: 44, display: 'grid', placeItems: 'center' }}>跟随上级</button>
            {RATIOS.map((r) => (
              <button key={r} onClick={() => setAspect(r)} aria-label={r}
                style={{ ...(same(aspect, r) ? chipOn : chip), display: 'grid', placeItems: 'center', padding: '4px 6px', minWidth: 44 }}>
                <RatioIcon r={r} />
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>单集时长</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button onClick={() => setEpSec('')} style={epSec === '' ? chipInheritOn : chipInherit}>不限制</button>
            {EP_SECS.map((s) => (
              <button key={s} onClick={() => setEpSec(s)} style={same(epSec, s) ? chipOn : chip}>{fmtSec(s)}</button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>视频模型</div>
          <div style={{ position: 'relative' }}>
            <button onClick={() => setOpen(open === 'model' ? null : 'model')} style={{ ...pill, width: '100%' }}>
              {model ? curModel.name : `跟随上级（${eff.model.name}）`}
            </button>
            {open === 'model' && (
              <div style={popBox}>
                <button onClick={() => { setModel(''); setOpen(null); }}
                  style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '6px 8px', borderRadius: 6, border: '1px dashed var(--line)', cursor: 'pointer', background: model === '' ? 'var(--acc)' : 'transparent', color: model === '' ? '#fff' : 'var(--ink)', marginBottom: 4 }}>
                  跟随上级
                </button>
                {VIDEO_MODELS.map((m) => (
                  <button key={m.id} onClick={() => { setModel(m.id); setOpen(null); }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '6px 8px', borderRadius: 6, border: 0, cursor: 'pointer', background: same(model, m.id) ? 'var(--acc)' : 'transparent', color: same(model, m.id) ? '#fff' : 'var(--ink)' }}>
                    {m.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>清晰度</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button onClick={() => setQuality('')} style={quality === '' ? chipInheritOn : chipInherit}>跟随上级</button>
            {qualities.map((q) => (
              <button key={q} onClick={() => setQuality(q)} style={same(quality, q) ? chipOn : chip}>{q}</button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>视频时长</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button onClick={() => setDuration('')} style={duration === '' ? chipInheritOn : chipInherit}>跟随上级</button>
            {durations.map((d) => (
              <button key={d} onClick={() => setDuration(d)} style={same(duration, d) ? chipOn : chip}>{d} 秒</button>
            ))}
          </div>
        </div>

        <div>
          <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>引用素材（点卡片可换演员）</div>
          {projItems.length === 0 && <div className="mute" style={{ fontSize: 12 }}>项目没有关联素材。</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(88px,1fr))', gap: 10 }}>
            {projItems.map((it) => {
              const img = (it.cur?.images || [])[0];
              const changed = !!roleMap[it.asset_id];
              return (
                <button key={it.asset_id} onClick={() => setPickFor(it.asset_id)}
                  style={{ position: 'relative', background: 'var(--panel)', border: changed ? '2px solid var(--acc)' : '1px solid var(--line)', borderRadius: 10, padding: 4, cursor: 'pointer', color: 'inherit', display: 'grid', gap: 4, textAlign: 'center', minWidth: 0 }}>
                  <div style={{ width: '100%', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg)', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--mute)' }}>
                    {img ? <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '无图'}
                  </div>
                  <div style={{ fontSize: 10, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {it.role_name ? `${it.role_name}·${it.cur?.name || ''}` : `${CATS[it.cur?.category] || ''}·${it.cur?.name || ''}`}
                  </div>
                  {changed && <span style={{ position: 'absolute', top: 4, right: 4, width: 16, height: 16, borderRadius: 8, background: 'var(--acc)', color: '#fff', fontSize: 10, display: 'grid', placeItems: 'center' }}>✓</span>}
                </button>
              );
            })}
          </div>

          {pickFor && (
            <div className="card" style={{ marginTop: 10, padding: 10, display: 'grid', gap: 8 }}>
              <div className="row">
                <div className="g mute" style={{ fontSize: 12 }}>选择新的同类素材替换</div>
                <button className="btn" style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }} onClick={() => setPickFor(null)}>取消</button>
              </div>
              {pickPool.length === 0 ? <div className="mute" style={{ fontSize: 12 }}>没有可换的同类素材。</div> : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(80px,1fr))', gap: 8 }}>
                  {pickPool.map((a) => {
                    const img = (a.images || [])[0];
                    return (
                      <button key={a.id} onClick={() => { setRoleMap({ ...roleMap, [pickFor]: a.id }); setPickFor(null); }}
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
          )}
        </div>
      </div>
    </Dialog>
  );
}