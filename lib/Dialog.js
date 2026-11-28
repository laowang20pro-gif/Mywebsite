'use client';
import { useEffect, useState } from 'react';

// 编辑界面外壳：手机上全屏，电脑上是居中的窗口
export function Dialog({ title, onClose, actions, footer, children }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const f = () => setWide(window.innerWidth > 760);
    f();
    window.addEventListener('resize', f);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('resize', f); document.body.style.overflow = ''; };
  }, []);
  const box = wide
    ? { width: 'min(720px, 92vw)', height: 'min(82vh, 780px)', borderRadius: 14, border: '1px solid var(--line)' }
    : { width: '100%', height: '100%' };
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 95, background: wide ? 'rgba(0,0,0,.6)' : 'var(--bg)', display: 'grid', placeItems: 'center' }}>
      <div style={{ ...box, background: 'var(--bg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
          <button className="btn" onClick={onClose}>关闭</button>
          <b style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</b>
          {actions}
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>{children}</div>
        {footer && <div style={{ padding: '10px 12px calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--line)' }}>{footer}</div>}
      </div>
    </div>
  );
}
