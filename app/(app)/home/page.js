'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../lib/auth';
import { fld } from '../../../lib/ui';
import { Ads } from '../../../lib/Ad';
import { DEMO } from '../../../lib/demo';
import { LLM_MODELS, GENRES, writeScript, reviseScript } from '../../../lib/chat';

const pill = {
  minHeight: 28, padding: '0 10px', borderRadius: 999, fontSize: 12,
  border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)',
  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  whiteSpace: 'nowrap', minWidth: 0,
};
const chip = { minHeight: 26, padding: '0 10px', borderRadius: 999, fontSize: 11, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)', cursor: 'pointer' };
const chipOn = { ...chip, background: 'var(--acc)', borderColor: 'var(--acc)', color: '#fff' };
const popBox = { position: 'absolute', bottom: 'calc(100% + 6px)', left: 0, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 12, boxShadow: '0 -6px 20px rgba(0,0,0,.45)', padding: 8, zIndex: 20 };

export default function HomePage() {
  const { requireLogin } = useAuth();
  const [full, setFull] = useState(false);
  const [text, setText] = useState('');
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [ads, setAds] = useState(null);
  const [model, setModel] = useState(LLM_MODELS[0]);
  const [genre, setGenre] = useState('');
  const [open, setOpen] = useState(null); // 'model' | 'genre'
  const [savedId, setSavedId] = useState(null);
  const [saveMsg, setSaveMsg] = useState('');
  const end = useRef(null);
  const input = useRef(null);
  const modelRef = useRef(null);
  const modelBtnRef = useRef(null);
  const genreRef = useRef(null);
  const genreBtnRef = useRef(null);

  useEffect(() => {
    supabase.from('banners').select('*').eq('active', true).order('sort').then(({ data }) => setAds(data || []));
  }, []);
  useEffect(() => { if (full) setTimeout(() => input.current?.focus(), 50); }, [full]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);
  useEffect(() => {
    document.body.style.overflow = full ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [full]);

  // 浮层点外部关闭
  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (open === 'model') {
        if (modelRef.current?.contains(e.target)) return;
        if (modelBtnRef.current?.contains(e.target)) return;
      }
      if (open === 'genre') {
        if (genreRef.current?.contains(e.target)) return;
        if (genreBtnRef.current?.contains(e.target)) return;
      }
      setOpen(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [open]);

  const lastIdx = msgs.map((x) => x.kind).lastIndexOf('script');
  const last = lastIdx >= 0 ? msgs[lastIdx] : null;
  const idea = msgs.find((x) => x.role === 'user')?.text;
  const hint = last ? '说说想怎么改，比如：第二场加一点冲突' : '说说你的故事想法，AI 帮你写剧本';

  function send() {
    const t = text.trim();
    if (!t || busy) return;
    requireLogin(async () => {
      setFull(true); setText(''); setOpen(null); setBusy(true);
      setMsgs((l) => [...l, { role: 'user', text: t }]);
      try {
        const content = last
          ? await reviseScript({ script: last.content, feedback: t, model: model.name })
          : await writeScript({ idea: t, genre, model: model.name });
        setMsgs((l) => [...l, { role: 'ai', kind: 'script', content }]);
      } catch (e) {
        setMsgs((l) => [...l, { role: 'ai', kind: 'err', content: e.message || '生成失败' }]);
      }
      setBusy(false);
    });
  }

  function saveScript(content) {
    requireLogin(async () => {
      setSaveMsg('');
      const res = savedId
        ? await supabase.from('scripts').update({ content, updated_at: new Date().toISOString() }).eq('id', savedId)
        : await supabase.from('scripts').insert({ title: (idea || '未命名').slice(0, 20), prompt: idea, content }).select('id').single();
      if (res.error) return setSaveMsg(res.error.message);
      if (!savedId) setSavedId(res.data.id);
      setSaveMsg('已保存到“我的剧本”');
    });
  }

  function newChat() { setMsgs([]); setSavedId(null); setSaveMsg(''); setText(''); }

  return (
    <>
      <div style={{ textAlign: 'center', padding: '20px 0 16px' }}>
        <h1>把想法变成短剧</h1>
        <div className="mute" style={{ marginTop: 4 }}>说出你的想法，AI 帮你写剧本，满意了再保存</div>
      </div>

      <div className="card" style={{ maxWidth: 720, margin: '0 auto', display: 'grid', gap: 10, padding: 12 }}>
        <div role="button" tabIndex={0} onClick={() => setFull(true)} onKeyDown={(e) => e.key === 'Enter' && setFull(true)}
          style={{ ...fld, minHeight: 80, cursor: 'text', color: text ? 'var(--ink)' : 'var(--mute)', whiteSpace: 'pre-wrap' }}>
          {text || hint}
        </div>
        {DEMO && <div className="mute"><span className="tag">演示模式</span> 剧本是模拟的，不花钱。</div>}
      </div>

      <div style={{ marginTop: 28 }}>
        {ads === null ? null : ads.length === 0 ? (
          <div className="empty" style={{ border: '1px dashed var(--line)', borderRadius: 12 }}>广告位（在管理后台添加广告）</div>
        ) : <Ads ads={ads} />}
      </div>

      {full && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
            <button className="btn" onClick={() => setFull(false)}>收起</button>
            <b style={{ flex: 1 }}>创作对话</b>
            {msgs.length > 0 && <button className="btn" onClick={newChat}>新对话</button>}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'grid', gap: 12, alignContent: 'start' }}>
            {msgs.length === 0 && <div className="empty">说说你的故事想法，AI 会写出剧本。不满意就继续说修改意见，满意了再点“保存剧本”。</div>}
            {msgs.map((x, i) =>
              x.role === 'user' ? (
                <div key={i} style={{ justifySelf: 'end', maxWidth: '85%', background: 'var(--acc)', borderRadius: 12, padding: '7px 11px', whiteSpace: 'pre-wrap', fontSize: 13 }}>{x.text}</div>
              ) : x.kind === 'err' ? (
                <div key={i} className="card err" style={{ justifySelf: 'start', padding: 10, fontSize: 13 }}>{x.content}</div>
              ) : (
                <div key={i} className="card" style={{ justifySelf: 'start', maxWidth: '95%', display: 'grid', gap: 10, padding: 10 }}>
                  <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{x.content}</div>
                  {i === lastIdx && (
                    <>
                      <div className="row">
                        <button className="btn p" style={{ minHeight: 32, padding: '2px 12px', fontSize: 12 }} onClick={() => saveScript(x.content)}>{savedId ? '保存更改' : '保存剧本'}</button>
                        <span className="mute" style={{ fontSize: 11 }}>不满意？直接在下面说修改意见</span>
                      </div>
                      {saveMsg && <div className="mute" style={{ fontSize: 11 }}>{saveMsg}　{!saveMsg.includes('错') && <Link href="/scripts" style={{ color: '#c7d2fe' }}>去我的剧本</Link>}</div>}
                    </>
                  )}
                </div>
              )
            )}
            {busy && <div className="mute" style={{ fontSize: 12 }}>AI 正在写…</div>}
            <div ref={end} />
          </div>

          <div style={{ padding: '10px 12px calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--line)' }}>
            <div style={{ position: 'relative', border: '1px solid var(--line)', borderRadius: 14, background: 'var(--panel)', padding: 6, display: 'grid', gap: 4 }}>
              {/* 模型浮层 */}
              {open === 'model' && (
                <div ref={modelRef} style={{ ...popBox, minWidth: 160 }}>
                  <div className="mute" style={{ fontSize: 11, marginBottom: 4 }}>语言模型</div>
                  {LLM_MODELS.map((m) => (
                    <button key={m.id} onClick={() => { setModel(m); setOpen(null); }}
                      style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '6px 8px', borderRadius: 6, border: 0, cursor: 'pointer', background: m.id === model.id ? 'var(--acc)' : 'transparent', color: m.id === model.id ? '#fff' : 'var(--ink)', whiteSpace: 'nowrap' }}>
                      {m.name}
                    </button>
                  ))}
                </div>
              )}

              {/* 题材浮层 */}
              {open === 'genre' && (
                <div ref={genreRef} style={{ ...popBox, minWidth: 260, maxWidth: '100%', maxHeight: '45vh', overflowY: 'auto' }}>
                  <div className="mute" style={{ fontSize: 11, marginBottom: 6 }}>题材</div>
                  <button onClick={() => { setGenre(''); setOpen(null); }} style={!genre ? chipOn : chip}>不限</button>
                  {GENRES.map((g) => (
                    <div key={g.group}>
                      <div className="mute" style={{ margin: '8px 0 4px', fontSize: 11 }}>{g.group}</div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {g.items.map((it) => (
                          <button key={it} onClick={() => { setGenre(it); setOpen(null); }} style={genre === it ? chipOn : chip}>{it}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <textarea
                ref={input}
                value={text}
                placeholder={hint}
                onChange={(e) => setText(e.target.value)}
                style={{ border: 0, background: 'transparent', width: '100%', minHeight: 40, maxHeight: 120, resize: 'none', padding: '4px 6px', fontSize: 13, outline: 'none', color: 'var(--ink)', fontFamily: 'inherit' }}
              />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
                <div style={{ position: 'relative', flex: '0 0 auto', minWidth: 0 }}>
                  <button ref={modelBtnRef} onClick={() => setOpen(open === 'model' ? null : 'model')} style={pill}>
                    {model.name}
                  </button>
                </div>
                <div style={{ position: 'relative', flex: '0 0 auto', minWidth: 0 }}>
                  <button ref={genreBtnRef} onClick={() => setOpen(open === 'genre' ? null : 'genre')} style={pill}>
                    {genre || '题材不限'}
                  </button>
                </div>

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
          </div>
        </div>
      )}
    </>
  );
}