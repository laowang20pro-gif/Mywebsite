'use client';
import { useEffect, useRef, useState } from 'react';

const isVid = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || '');

async function download(url, base) {
  try {
    const b = await (await fetch(url)).blob();
    const t = b.type || '';
    const ext = t.includes('svg') ? 'svg' : t.includes('webm') ? 'webm' : t.includes('video') ? 'mp4' : t.split('/')[1] || 'bin';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `${base}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) {
    window.open(url, '_blank');
  }
}

const Ico = ({ children }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const icoBtn = { width: 30, height: 30, borderRadius: 15, border: 0, background: 'rgba(0,0,0,.55)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer', padding: 0 };

function Actions({ url, base, idx, v, onDelete }) {
  const stop = (e) => e.stopPropagation();
  return (
    <div onClick={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop}
      style={{ position: 'absolute', right: 8, bottom: 8, display: 'flex', gap: 6, zIndex: 2 }}>
      <button aria-label="下载" style={icoBtn} onClick={(e) => { e.stopPropagation(); download(url, `${base}-${idx + 1}`); }}>
        <Ico><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></Ico>
      </button>
      <button aria-label="删除" style={icoBtn} onClick={(e) => { e.stopPropagation(); onDelete(v); }}>
        <Ico><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></Ico>
      </button>
    </div>
  );
}

export function VideoCarousel({ versions, base, onDelete }) {
  const [i, setI] = useState(0);
  const [view, setView] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [ratios, setRatios] = useState({}); // { [versionId]: 宽/高 }
  const x0 = useRef(null);
  const moved = useRef(false);
  const n = versions.length;
  useEffect(() => { setI(0); }, [versions[0]?.id]);
  const idx = Math.min(i, n - 1);
  const v = versions[idx];
  if (!v) return null;

  const setRatio = (vid, r) => {
    if (!r || !isFinite(r) || r <= 0) return;
    setRatios((m) => (Math.abs((m[vid] || 0) - r) < 0.01 ? m : { ...m, [vid]: r }));
  };
  const ratio = ratios[v.id] || 16 / 9;

  const go = (d) => setI((x) => Math.max(0, Math.min(n - 1, x + d)));
  const start = (x) => { x0.current = x; setDragging(true); moved.current = false; };
  const move = (x) => {
    if (x0.current == null) return;
    const dx = x - x0.current;
    if (Math.abs(dx) > 5) moved.current = true;
    setDrag(dx);
  };
  const end = () => {
    if (Math.abs(drag) > 40) go(drag < 0 ? 1 : -1);
    setDrag(0); setDragging(false); x0.current = null;
    setTimeout(() => { moved.current = false; }, 60);
  };

  const arrow = (side, dis, onClick, ch) => (
    <button aria-label={side} disabled={dis} onClick={(e) => { e.stopPropagation(); onClick(); }}
      style={{ position: 'absolute', top: '50%', [side]: 6, transform: 'translateY(-50%)', width: 36, height: 36, borderRadius: 18, border: 0, background: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 18, cursor: dis ? 'default' : 'pointer', opacity: dis ? 0.3 : 1 }}>{ch}</button>
  );

  return (
    <div style={{ maxWidth: 360, margin: '0 auto' }}>
      <div style={{ position: 'relative', padding: n > 1 ? '8px 10px 0 0' : 0 }}>
        {n > 2 && <div style={{ position: 'absolute', top: 0, right: 0, left: 16, bottom: 12, background: 'var(--line)', borderRadius: 12, opacity: 0.5 }} />}
        {n > 1 && <div style={{ position: 'absolute', top: 4, right: 5, left: 8, bottom: 6, background: 'var(--line)', borderRadius: 12 }} />}
        <div
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: String(ratio),
            maxHeight: '75vh',
            borderRadius: 12,
            overflow: 'hidden',
            background: '#000',
            touchAction: 'pan-y',
            transition: dragging ? 'none' : 'aspect-ratio .25s ease',
          }}
          onTouchStart={(e) => start(e.touches[0].clientX)}
          onTouchMove={(e) => move(e.touches[0].clientX)}
          onTouchEnd={end}
          onTouchCancel={end}
          onClick={() => { if (!moved.current) setView(true); }}
        >
          <div style={{ display: 'flex', height: '100%', transform: `translateX(calc(${-idx * 100}% + ${drag}px))`, transition: dragging ? 'none' : 'transform .3s ease' }}>
            {versions.map((x) => (
              <div key={x.id} style={{ flex: '0 0 100%', width: '100%', height: '100%' }}>
                {isVid(x.url)
                  ? <video src={x.url} muted playsInline preload="metadata"
                      onLoadedMetadata={(e) => setRatio(x.id, e.target.videoWidth / e.target.videoHeight)}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  : <img src={x.url} alt=""
                      onLoad={(e) => setRatio(x.id, e.target.naturalWidth / e.target.naturalHeight)}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
              </div>
            ))}
          </div>
          {!isVid(v.url) && <div style={{ position: 'absolute', right: 8, top: 8 }}><span className="tag">演示视频</span></div>}
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
            <div style={{ width: 44, height: 44, borderRadius: 22, background: 'rgba(0,0,0,.55)', color: '#fff', display: 'grid', placeItems: 'center' }}>▶</div>
          </div>
          <Actions url={v.url} base={base} idx={idx} v={v} onDelete={onDelete} />
        </div>
        {n > 1 && arrow('left', idx === 0, () => go(-1), '‹')}
        {n > 1 && arrow('right', idx === n - 1, () => go(1), '›')}
      </div>
      <div className="mute" style={{ textAlign: 'center', margin: '6px 0' }}>
        {n > 1 ? `${idx + 1} / ${n}${idx === 0 ? ' · 最新' : ''} · ` : ''}{v.model} · {v.quality} · {v.duration}秒 · {new Date(v.created_at).toLocaleString('zh-CN')}
      </div>

      {view && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 96, background: 'rgba(0,0,0,.88)', display: 'grid', placeItems: 'center', padding: 16 }} onClick={() => setView(false)}>
          <div style={{ display: 'grid', gap: 10, justifyItems: 'center', maxWidth: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
              {isVid(v.url)
                ? <video src={v.url} controls autoPlay playsInline style={{ maxWidth: '100%', maxHeight: '78vh', borderRadius: 10, display: 'block' }} />
                : <img src={v.url} alt="" style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 10, display: 'block' }} />}
              <Actions url={v.url} base={base} idx={idx} v={v} onDelete={onDelete} />
            </div>
            {!isVid(v.url) && <div className="mute" style={{ textAlign: 'center' }}>这是演示视频（占位图），不能播放。接入真实视频后，这里会直接播放。</div>}
            <button className="btn" onClick={() => setView(false)}>关闭</button>
          </div>
        </div>
      )}
    </div>
  );
}