'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '../../../../../../lib/supabase';
import { useAuth } from '../../../../../../lib/auth';
import { CATS } from '../../../../../../lib/ui';
import { Menu } from '../../../../../../lib/Menu';
import { Dialog } from '../../../../../../lib/Dialog';
import { PromptEditor } from '../../../../../../lib/PromptEditor';
import { EpisodeEditor } from '../../../../../../lib/EpisodeEditor';
import { VideoCarousel } from '../../../../../../lib/VideoCarousel';
import { makeCover, uploadCoverFile, pickFile } from '../../../../../../lib/cover';
import { resolve, makeVideo, suggestPrompt } from '../../../../../../lib/gen';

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
  const [refFor, setRefFor] = useState(null);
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

  // 没有提示词的分镜，自动生成一条并保存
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

  // 项目默认参数：项目的画面比例作为默认比例，再叠加项目设置
  const ps = { ...(project?.aspect ? { aspect: project.aspect } : {}), ...(project?.settings || {}) };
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
      const { error } = await supabase.from('video_versions').insert({ project_id: id, storyboard_id: s.id, ...v });
      if (error) throw error;
    } catch (e) {
      setFail((f) => ({ ...f, [shot.id]: e.message || '生成失败' }));
    }
    busyOff(shot.id);
  }
  async function genAndReload(s) { await genOne(s); load(); }
  async function batch() {
    const todo = shots.filter((s) => !hasVid(s));
    if (!todo.length) return setMsg('没有需要生成的分镜：都已经有视频了。想重新生成，请点分镜右下角的“生成”。');
    if (!confirm(`批量生成本集：将为 ${todo.length} 个还没有视频的分镜生成视频（演示）。已有视频的不会被覆盖。继续？`)) return;
    setMsg('');
    for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(genOne));
    load();
  }
  async function delVer(v) {
    if (!confirm('确定删除这个视频？其他视频不受影响。')) return;
    await supabase.from('video_versions').delete().eq('id', v.id);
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
    const busy = !!run[s.id];
    const names = namesOf(s);
    return (
      <div key={s.id}>
        <div className="card" style={{ position: 'relative', display: 'grid', gap: 10, padding: 12 }}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ width: 96, height: 128, flex: '0 0 96px', borderRadius: 8, overflow: 'hidden', background: grad, display: 'grid', placeItems: 'center' }}>
              {mine[0] ? <img src={mine[0].url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="mute">暂无</span>}
            </div>
            <div style={{ flex: 1, minWidth: 0, height: 128, overflow: 'hidden', paddingRight: 44, fontSize: 13, lineHeight: 1.7 }}>
              <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.4 }}>镜头 {i + 1}　{s.title}</div>
              <div className="mute">模型：{eff.model.name}</div>
              <div className="mute">{eff.aspect} · {eff.quality} · {eff.duration}秒{s.gen?.style ? ` · ${s.gen.style}` : ''}</div>
              <div className="mute">素材：{names.length ? names.join('、') : '未引用'}</div>
            </div>
          </div>
          <Menu style={{ position: 'absolute', top: 8, right: 8 }} items={[
            { label: '编辑', off: !s.prompt_text, onClick: () => setEditing(s.id) },
            { label: '引用素材', onClick: () => setRefFor(s.id) },
            { label: '上移', off: i === 0, onClick: () => move(s, -1) },
            { label: '下移', off: i === shots.length - 1, onClick: () => move(s, 1) },
            { label: '删除', danger: true, onClick: () => confirm('确定删除这个镜头？') && q(supabase.from('storyboards').delete().eq('id', s.id)) },
          ]} />
          <div style={{ position: 'relative', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 10px 46px', fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', minHeight: 80, cursor: s.prompt_text ? 'pointer' : 'default' }}
            onClick={() => s.prompt_text && setEditing(s.id)}>
            {s.prompt_text || <span className="mute">提示词生成中…</span>}
            <button className="btn p" style={{ ...sm, position: 'absolute', right: 8, bottom: 8 }} disabled={busy}
              onClick={(e) => { e.stopPropagation(); genAndReload(s); }}>{busy ? '生成中…' : '生成'}</button>
          </div>
          {fail[s.id] && <div className="err" style={{ fontSize: 13 }}>失败：{fail[s.id]}，可以再点一次“生成”重试</div>}
        </div>
        {mine.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <VideoCarousel versions={mine} base={`第${ep.number}集-镜头${i + 1}`} onDelete={delVer} />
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
  const refShot = shots.find((x) => x.id === refFor);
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
      <div style={{ display: 'grid', gap: 20 }}>
        {shots.length === 0 && <div className="empty">这一集还没有分镜，点右上角 ⋮ 里的“添加分镜”。</div>}
        {shots.map(renderShot)}
      </div>

      {editShot && (
        <PromptEditor key={editShot.id} shot={editShot} gs={gs} ps={ps} onClose={() => setEditing(null)}
          onSave={async (patch) => { patchShot(editShot.id, patch); await saveShot(editShot.id, patch); setEditing(null); }} />
      )}
      {refShot && (
        <Dialog title={`引用素材 · ${refShot.title}`} onClose={() => setRefFor(null)}>
          <div className="mute" style={{ marginBottom: 10 }}>点一下选中或取消，选中的素材会用在这个分镜里。</div>
          <div className="row">
            {assets.length === 0 && <span className="mute">素材库还没有素材，<Link href="/assets" style={{ color: '#c7d2fe' }}>去添加</Link></span>}
            {assets.map((a) => (
              <button key={a.id} className={'btn' + ((refShot.asset_ids || []).includes(a.id) ? ' p' : '')} style={sm} onClick={() => tog(refShot, a.id)}>{CATS[a.category]}·{a.name}</button>
            ))}
          </div>
        </Dialog>
      )}
      {epEdit && (
        <EpisodeEditor key={ep.id} ep={ep} onClose={() => setEpEdit(false)}
          onSave={async (patch) => { await supabase.from('episodes').update(patch).eq('id', eid); setEpEdit(false); load(); }} />
      )}
    </>
  );
}
