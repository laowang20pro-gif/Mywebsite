'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// ⋮ 按钮 + 悬浮选项列表（Portal + fixed，不被卡片 overflow 裁切，超出屏幕自动上移）
// items: [{ label, onClick, danger, off }]
export function Menu({ items, style }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const [ready, setReady] = useState(false);
  const btnRef = useRef(null);
  const panelRef = useRef(null);

  const GAP = 6;
  const EDGE = 8;

  useEffect(() => {
    if (!open) { setReady(false); return; }

    const place = () => {
      const btn = btnRef.current;
      const panel = panelRef.current;
      if (!btn || !panel) return;
      const r = btn.getBoundingClientRect();
      const w = panel.offsetWidth;
      const h = panel.offsetHeight;

      // 水平：优先左侧，空间不足翻右侧，边缘留 8px
      let left = r.left - GAP - w;
      if (left < EDGE) left = r.right + GAP;
      left = Math.min(Math.max(EDGE, left), window.innerWidth - w - EDGE);

      // 垂直：默认顶部对齐按钮
      let top = r.top;
      // 底部超屏 → 上移，让菜单底部贴屏幕底
      if (top + h > window.innerHeight - EDGE) {
        top = window.innerHeight - EDGE - h;
      }
      // 顶部也超了 → 强制顶部留边
      if (top < EDGE) top = EDGE;

      setPos({ top, left });
      setReady(true);
    };

    const raf = requestAnimationFrame(place);
    const close = (e) => {
      if (panelRef.current?.contains(e.target)) return;
      if (btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onScrollOrResize = () => setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  return (
    <>
      <div ref={btnRef} style={{ position: 'relative', ...style }}>
        <button className="btn" aria-label="更多操作" style={{ fontSize: 20, padding: '0 12px', minHeight: 36 }} onClick={() => setOpen((v) => !v)}>⋮</button>
      </div>
      {open && typeof document !== 'undefined' && createPortal(
        <div ref={panelRef} style={{
          position: 'fixed',
          top: pos?.top ?? -9999,
          left: pos?.left ?? -9999,
          visibility: ready ? 'visible' : 'hidden',
          zIndex: 9999,
          minWidth: 150,
          background: 'var(--panel)',
          border: '1px solid var(--line)',
          borderRadius: 10,
          boxShadow: '0 8px 24px rgba(0,0,0,.5)',
          padding: 4,
        }}>
          {items.map((it) => (
            <button key={it.label} disabled={it.off}
              style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'nowrap', background: 'none', border: 0, padding: '10px 12px', fontSize: 15, borderRadius: 6, cursor: it.off ? 'default' : 'pointer', opacity: it.off ? 0.5 : 1, color: it.danger ? 'var(--danger)' : 'var(--ink)' }}
              onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}