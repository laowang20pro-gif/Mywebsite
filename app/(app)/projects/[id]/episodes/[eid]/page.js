'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '../../../../../../lib/supabase';
import { useAuth } from '../../../../../../lib/auth';
import { fld, CATS } from '../../../../../../lib/ui';
import { Menu } from '../../../../../../lib/Menu';
import { PromptEditor } from '../../../../../../lib/PromptEditor';
import { EpisodeEditor } from '../../../../../../lib/EpisodeEditor';
import { makeCover, uploadCoverFile, pickFile } from '../../../../../../lib/cover';
import { resolve, source, makeVideo, suggestPrompt } from '../../../../../../lib/gen';

const sm = { minHeight: 32, padding: '2px 10px' };
const grad = 'linear-gradient(135deg,#312e81,#0f172a)';

export default function EpisodePage() {
  const { id, eid } = useParams();
  const router = useRouter();
  const { user, ready, requireLogin } = useAuth();
  const [project, setProject] = useState(undefined);
  const [ep, setEp] = useState(null);
  const [gs, setGs] = useState({});
  const [shots, setShots] = useState([]);
  const [assets, setAssets] = useState([]);
  const [vers, setVers] = useState([]);
  const [run, setRun] = useState({});
  const [fail, setFail] = useState({});
  const [msg, setMsg] = useState('');
  const [cb, setCb] = useState('');
  const [editing, setEditing] = useState(null);
  const [epEdit, setEpEdit] = useState(false);
  const filled = useRef(new Set());

  async function load() {
    const [p, e, s, a, v, g] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).single(),
      supabase.from('episodes').select('*').eq('id', eid).single(),
      supabase.from('storyboards').select('*').eq('episode_id', eid).order('number'),
      supabase.from('assets').select('id,name,category').order('name'),
      supabase.from('video_versions').select('*').eq('project_id', id).order('created_at', { ascending: false }),
      supabase.from('user_settings').select('settings').maybeSingle(),
    ]);
    const list = (s.data || []).map((x) => ({ ...x, prompt_text: x.prompt_text || x.prompt?.content || '' }));
    setProject(p.data || null);
    setEp(e.data || null);
    setShots(list);
    setAssets(a.data || []);
    setVers(v.data || []);
    setGs(g.data?.settings || {});
    const err = [s, a, v].find((r) => r.error);
    if (err) setMsg(err.error.message);
    autoFill(list, e.data, a.data || []);
  }
  useEffect(() => {
    if (!ready) return;
    if (user) load(); else setProject(null);
  }, [user, ready, id, eid]);

  async function autoFill(list, epRow, assetList) {
    const need = list.filter((s) => !s.prompt_text.trim() && !filled.current.has(s.id));
    need.forEach((s) => filled.current.add(s.id));
    await Promise.all(need.map(async (s) => {
      const names = assetList.filter((a) => (s.asset_ids || []).includes(a.id)).map((a) => a.name);
      const t = await suggestPrompt({ title: s.title, synopsis: epRow?.synopsis, names });
      patchShot(s.id, { prompt_text: t });
      await saveShot(s.id, { prompt_text: t });
    }));
  }

  const ps = project?.settings || {};
  const hasVid = (s) => vers.some((v) => v.storyboard_id === s.id);
  const count = (list) => `${list.filter(hasVid).length}/${list.length}`;
  const q = async (p) => { const { error } = await p; setMsg(error ? error.message : ''); await load(); };
  const patchShot = (sid, patch) => setShots((l) => l.map((x) => (x.id === sid ? { ...x, ...patch } : x)));
  const saveShot = (sid, patch) => supabase.from('storyboards').update(patch).eq('id', sid);
  const busyOn = (sid) => setRun((r) => ({ ...r, [sid]: true }));
  const busyOff = (sid) => setRun((r) => { const n = { ...r }; delete n[sid]; return n; });
  const namesOf = (s) => assets.filter((a) => (s.asset_ids || []).includes(a.id)).map((a) => a.name);

  /* ---------- 本集主图 ---------- */
  async function genCover() {
    setCb('生成主图…'); setMsg('');
    const url = await makeCover([ep.title, ep.synopsis, project.style, project.genre]);
    const { error } = await supabase.from('episodes').update({ cover_url: url }).eq('id', eid);
    setCb(''); setMsg(error ? error.message + '（请确认已运行集主图的 SQL）' : ''); load();
  }
  function upload() {
    pickFile(async (f) => {
      setCb('上传中…'); setMsg('');
      try {
        const url = await uploadCoverFile(user.id, 'ep-' + eid, f);
        const { error } = await supabase.from('episodes').update({ cover_url: url }).eq('id', eid);
        if (error) throw error;
      } catch (e) { setMsg(e.message); }
      setCb(''); load();
    });
  }

  /* ---------- 分镜与生成 ---------- */
  function tog(s, aid) {
    const ids = s.asset_ids || [];
    const next = ids.includes(aid) ? ids.filter((x) => x !== aid) : [...ids, aid];
    patchShot(s.id, { asset_ids: next });
    saveShot(s.id, { asset_ids: next });
  }
  async function genOne(shot) {
    busyOn(shot.id);
    setFail((f) => ({ ...f, [shot.id]: '' }));
    try {
      let s = shot;
      if (!s.prompt_text.trim()) {
        const t = await suggestPrompt({ title: s.title, synopsis: ep?.synopsis, names: namesOf(s) });
        s = { ...s, prompt_text: t };
        await saveShot(s.id, { prompt_text: t });
      }
      const v = await makeVideo(s, resolve(gs, ps, s.gen));
      const hasCur = vers.some((x) => x.storyboard_id === s.id && x.is_current);
      const { error } = await supabase.from('video_versions').insert({ project_id: id, storyboard_id: s.id, ...v, is_current: !hasCur });
      if (error) throw error;
    } catch (e) {
      setFail((f) => ({ ...f, [shot.id]: e.message || '生成失败' }));
    }
    busyOff(shot.id);
  }
  async function genAndReload(s) { await genOne(s); load(); }
  async function batch() {
    const todo = shots.filter((s) => !hasVid(s));
    if (!todo.length) return setMsg('没有需要生成的分镜：都已经有视频了。想重新生成，请在分镜里点“生成新版本”。');
    if (!confirm(`批量生成本集：将为 ${todo.length} 个还没有视频的分镜生成视频（演示）。已有视频的不会被覆盖。继续？`)) return;
    setMsg('');
    for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(genOne));
    load();
  }
  async function setCurrent(v) {
    await supabase.from('video_versions').update({ is_current: false }).eq('storyboard_id', v.storyboard_id);
    await supabase.from('video_versions').update({ is_current: true }).eq('id', v.id);
    load();
  }
  async function delVer(v) {
    if (!confirm('确定删除这个视频版本？其他版本不受影响。')) return;
    await supabase.from('video_versions').delete().eq('id', v.id);
    if (v.is_current) {
      const next = vers.find((x) => x.storyboard_id === v.storyboard_id && x.id !== v.id);
      if (next) await supabase.from('video_versions').update({ is_current: true }).eq('id', next.id);
    }
    load();
  }
  function addShot() {
    const number = shots.length ? Math.max(...shots.map((x) => x.number)) + 1 : 1;
    q(supabase.from('storyboards').insert({ project_id: id, episode_id: eid, number, title: `镜头${number}` }));
  }
  async function move(s, dir) {
    const o = shots[shots.findIndex((x) => x.id === s.id) + dir];
    if (!o) return;
    await Promise.all([saveShot(s.id, { number: o.number }), saveShot(o.id, { number: s.number })]);
    load();
  }
  async function delEp() {
    if (!confirm(`确定删除“${ep.title}”？这一集的所有分镜和视频也会被删除。`)) return;
    await supabase.from('episodes').delete().eq('id', eid);
    router.push(`/projects/${id}`);
  }

  function renderShot(s, i) {
    const eff = resolve(gs, ps, s.gen);
    const mine = vers.filter((x) => x.storyboard_id === s.id);
    const cur = mine.find((x) => x.is_current) || mine[0];
    const busy = !!run[s.id];
    return (
      <div key={s.id} className="card" style={{ display: 'grid', gap: 8, background: 'var(--bg)' }}>
        <div className="row">
          <b className="g" style={{ fontSize: 14 }}>镜头 {i + 1}　{s.title}</b>
          <button className="btn" style={sm} disabled={i === 0} onClick={() => move(s, -1)}>上移</button>
          <button className="btn" style={sm} disabled={i === shots.length - 1} onClick={() => move(s, 1)}>下移</button>
          <button className="btn d" style={sm} onClick={() => confirm('确定删除这个镜头？') && q(supabase.from('storyboards').delete().eq('id', s.id))}>删除</button>
        </div>
        <div>
          <div className="mute">提示词（自动生成，点“编辑”修改）</div>
          <div style={{ whiteSpace: 'pre-wrap', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, padding: 10, marginTop: 4, minHeight: 44, fontSize: 13 }}>{s.prompt_text || <span className="mute">提示词生成中…</span>}</div>
        </div>
        <div className="mute">生成参数：{eff.model.name} · {eff.quality} · {eff.duration} 秒{s.gen?.style ? ` · ${s.gen.style}` : ''}（模型来自{source('model', gs, ps, s.gen)}）</div>
        <details>
          <summary className="mute">引用素材（{(s.asset_ids || []).length}）</summary>
          <div className="row" style={{ marginTop: 8 }}>
            {assets.length === 0 && <span className="mute">素材库还没有素材，<Link href="/assets" style={{ color: '#c7d2fe' }}>去添加</Link></span>}
            {assets.map((a) => (
              <button key={a.id} className={'btn' + ((s.asset_ids || []).includes(a.id) ? ' p' : '')} style={sm} onClick={() => tog(s, a.id)}>{CATS[a.category]}·{a.name}</button>
            ))}
          </div>
        </details>
        <div className="row">
          <button className="btn" disabled={busy || !s.prompt_text} onClick={() => setEditing(s.id)}>编辑</button>
          <button className="btn p" disabled={busy} onClick={() => genAndReload(s)}>{busy ? '生成中…' : mine.length ? '生成新版本' : '生成视频'}</button>
          {fail[s.id] && <span className="err">失败：{fail[s.id]}，可以再点一次重试</span>}
        </div>
        {cur && (
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ width: 200 }}>
              <img src={cur.url} alt="" style={{ width: '100%', borderRadius: 8, display: 'block' }} />
              <div className="mute"><span className="tag">演示视频</span> {cur.model} · {cur.quality} · {cur.duration}秒</div>
            </div>
            {mine.length > 1 && (
              <details className="g">
                <summary className="mute">历史版本（{mine.length}）</summary>
                <div className="row" style={{ marginTop: 8 }}>
                  {mine.map((v) => (
                    <div key={v.id} style={{ width: 120 }}>
                      <img src={v.url} alt="" style={{ width: '100%', borderRadius: 6, display: 'block', outline: v.id === cur.id ? '2px solid var(--acc)' : 'none' }} />
                      <div className="mute">{new Date(v.created_at).toLocaleString('zh-CN')}</div>
                      <div className="row">
                        {v.id !== cur.id && <button className="btn" style={sm} onClick={() => setCurrent(v)}>设为当前</button>}
                        <button className="btn d" style={sm} onClick={() => delVer(v)}>删除</button>
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </div>
    );
  }

  if (ready && !user) {
    return (
      <div className="card row">
        <div className="g mute">登录后才能查看。</div>
        <button className="btn p" onClick={() => requireLogin()}>登录 / 注册</button>
      </div>
    );
  }
  if (project === undefined) return <div className="empty">加载中…</div>;
  if (!project || !ep) return <div className="empty">找不到这一集。<br /><Link href={`/projects/${id}`} style={{ color: '#c7d2fe' }}>返回项目</Link></div>;

  const editShot = shots.find((x) => x.id === editing);
  const info = [
    ['题材', project.genre], ['风格', project.style], ['画面比例', project.aspect],
    ['单集时长', project.episode_seconds ? project.episode_seconds + ' 秒' : ''],
    ['分镜', `${shots.length} 个 · ${count(shots)} 已有视频`],
  ].filter((r) => r[1]);

  return (
    <>
      <div className="row">
        <Link href={`/projects/${id}`} className="btn">返回</Link>
        <div className="g mute">{project.name}</div>
      </div>

      <div style={{ position: 'relative', display: 'flex', gap: 12, marginTop: 12 }}>
        <div style={{ position: 'relative', width: 132, height: 176, flex: '0 0 132px', borderRadius: 10, overflow: 'hidden', background: grad, display: 'grid', placeItems: 'center' }}>
          {ep.cover_url ? <img src={ep.cover_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="mute">暂无主图</span>}
          {cb && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.6)', display: 'grid', placeItems: 'center', fontSize: 12 }}>{cb}</div>}
        </div>
        <div style={{ flex: 1, minWidth: 0, height: 176, overflow: 'hidden', paddingRight: 48, fontSize: 13, lineHeight: 1.7 }}>
          <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>第{ep.number}集　{ep.title}</div>
          {info.map(([k, v]) => <div key={k} className="mute"><span style={{ opacity: 0.7 }}>{k}：</span>{v}</div>)}
        </div>
        <Menu style={{ position: 'absolute', top: 0, right: 0 }} items={[
          { label: '编辑', onClick: () => setEpEdit(true) },
          { label: '重新生成主图', off: !!cb, onClick: genCover },
          { label: '上传主图', off: !!cb, onClick: upload },
          { label: '添加分镜', onClick: addShot },
          { label: '批量生成本集', onClick: batch },
          { label: '删除', danger: true, onClick: delEp },
        ]} />
      </div>

      <div style={{ marginTop: 14, fontSize: 13 }}>
        <div className="mute">大纲</div>
        <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{ep.synopsis || <span className="mute">还没有大纲，点右上角 ⋮ 里的“编辑”添加</span>}</div>
      </div>
      {msg && <p className="err">{msg}</p>}

      <div className="mute" style={{ margin: '16px 0 8px' }}><span className="tag">演示模式</span> 视频和 AI 改写都是模拟的，不花钱。</div>
      <div style={{ display: 'grid', gap: 12 }}>
        {shots.length === 0 && <div className="empty">这一集还没有分镜，点右上角 ⋮ 里的“添加分镜”。</div>}
        {shots.map(renderShot)}
      </div>

      {editShot && (
        <PromptEditor key={editShot.id} shot={editShot} gs={gs} ps={ps} onClose={() => setEditing(null)}
          onSave={async (patch) => { patchShot(editShot.id, patch); await saveShot(editShot.id, patch); setEditing(null); }} />
      )}
      {epEdit && (
        <EpisodeEditor key={ep.id} ep={ep} onClose={() => setEpEdit(false)}
          onSave={async (patch) => { await supabase.from('episodes').update(patch).eq('id', eid); setEpEdit(false); load(); }} />
      )}
    </>
  );
}
