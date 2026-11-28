'use client';
import { useEffect, useRef, useState } from 'react';

// ⋮ 按钮 + 悬浮在按钮左边的选项列表，点别处自动收起。
// items: [{ label, onClick, danger, off }]
export function Menu({ items, style }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative', ...style }}>
      <button className="btn" aria-label="更多操作" style={{ fontSize: 20, padding: '0 12px', minHeight: 36 }} onClick={() => setOpen(!open)}>⋮</button>
      {open && (
        <div style={{ position: 'absolute', top: 0, right: '100%', marginRight: 6, zIndex: 40, minWidth: 150, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.5)', padding: 4 }}>
          {items.map((it) => (
            <button key={it.label} disabled={it.off}
              style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'nowrap', background: 'none', border: 0, padding: '10px 12px', fontSize: 15, borderRadius: 6, cursor: it.off ? 'default' : 'pointer', opacity: it.off ? 0.5 : 1, color: it.danger ? 'var(--danger)' : 'var(--ink)' }}
              onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
