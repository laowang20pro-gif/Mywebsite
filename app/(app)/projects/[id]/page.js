'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import { useAuth } from '../../../../lib/auth';
import { CATS, fld, Field } from '../../../../lib/ui';
import { Menu } from '../../../../lib/Menu';
import { Dialog } from '../../../../lib/Dialog';
import { Pickers } from '../../../../lib/Pickers';
import { PromptEditor } from '../../../../lib/PromptEditor';
import { EpisodeEditor } from '../../../../lib/EpisodeEditor';
import { VideoCarousel } from '../../../../lib/VideoCarousel';
import { makeCover, uploadCoverFile, pickFile } from '../../../../lib/cover';
import { resolve, makeVideo, suggestPrompt } from '../../../../lib/gen';
import { prepareBatch, runBatch } from '../../../../lib/batch';

const ASPECTS = ['9:16', '16:9', '1:1'];
const sm = { minHeight: 32, padding: '2px 10px' };
const grad = 'linear-gradient(135deg,#312e81,#0f172a)';
const fmtSec = (s) => {
  if (!s) return '';
  if (s % 60 === 0) return `${s / 60} 分钟`;
  return `${s} 秒`;
};
const isVid = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || '');
const extOf = (u) => {
  if (isVid(u)) return (u.match(/\.(mp4|webm|mov)(\?|$)/i) || [])[1].toLowerCase();
  if (/^data:image\/svg/i.test(u)) return 'svg';
  if (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(u || '')) return (u.match(/\.(png|jpe?g|gif|webp)(\?|$)/i) || [])[1].toLowerCase();
  return 'bin';
};
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 60);

async function saveFile(url, filename) {
  try {
    const b = await (await fetch(url)).blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (e) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.target = '_blank';
    a.rel = 'noopener';
    a.click();
  }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 素材选择：分类筛选 + 缩略图网格 + 名字小字 + 选中勾
function RefPicker({ assets, selected, onToggle }) {
  const [cat, setCat] = useState('all');
  const list = cat === 'all' ? assets : assets.filter((a) => a.category === cat);
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className={'btn' + (cat === 'all' ? ' p' : '')} style={sm} onClick={() => setCat('all')}>全部</button>
        {Object.entries(CATS).map(([k, v]) => (
          <button key={k} className={'btn' + (cat === k ? ' p' : '')} style={sm} onClick={() => setCat(k)}>{v}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="empty">没有素材。<Link href="/assets" style={{ color: '#c7d2fe' }}>去添加</Link></div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(88px,1fr))', gap: 10 }}>
          {list.map((a) => {
            const on = selected.includes(a.id);
            const img = (a.images || [])[0];
            return (
              <button key={a.id} onClick={() => onToggle(a.id)}
                style={{ position: 'relative', background: 'var(--panel)', border: on ? '2px solid var(--acc)' : '1px solid var(--line)', borderRadius: 10, padding: 4, cursor: 'pointer', color: 'inherit', display: 'grid', gap: 4, textAlign: 'center', minWidth: 0 }}>
                <div style={{ width: '100%', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg)', display: 'grid', placeItems: 'center', color: 'var(--mute)', fontSize: 12 }}>
                  {img ? <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '无图'}
                </div>
                <div style={{ fontSize: 11, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
                {on && <span style={{ position: 'absolute', top: 4, right: 4, width: 16, height: 16, borderRadius: 8, background: 'var(--acc)', color: '#fff', fontSize: 10, display: 'grid', placeItems: 'center' }}>✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function ProjectPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user, ready, requireLogin } = useAuth();
  const [project, setProject] = useState(undefined);
  const [projectAssets, setProjectAssets] = useState([]);
  const [gs, setGs] = useState({});
  const [eps, setEps] = useState([]);
  const [shots, setShots] = useState([]);
  const [assets, setAssets] = useState([]);
  const [vers, setVers] = useState([]);
  const [busy, setBusy] = useState({});
  const [run, setRun] = useState({});
  const [fail, setFail] = useState({});
  const [openEp, setOpenEp] = useState(null);
  const [editing, setEditing] = useState(null);
  const [refFor, setRefFor] = useState(null);
  const [epEdit, setEpEdit] = useState(null);
  const [dlg, setDlg] = useState(null); // { type: 'edit' | 'params' }
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState('');

  async function load() {
    const [p, e, s, a, v, g, pa] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).single(),
      supabase.from('episodes').select('*').eq('project_id', id).order('number'),
      supabase.from('storyboards').select('*').eq('project_id', id).order('number'),
      supabase.from('assets').select('id,name,category,images').order('name'),
      supabase.from('video_versions').select('*').eq('project_id', id).order('created_at', { ascending: false }),
      supabase.from('user_settings').select('settings').maybeSingle(),
      supabase.from('project_assets').select('asset_id, role_name').eq('project_id', id),
    ]);
    setProject(p.data || null);
    setEps(e.data || []);
    setShots((s.data || []).map((x) => ({ ...x, prompt_text: x.prompt_text || x.prompt?.content || '' })));
    setAssets(a.data || []);
    setVers(v.data || []);
    setGs(g.data?.settings || {});
    setProjectAssets(pa.data || []);
    const err = [e, s, a, v, pa].find((r) => r.error);
    if (err) setMsg(err.error.message);
  }
  useEffect(() => {
    if (!ready) return;
    if (user) load(); else setProject(null);
  }, [user, ready, id]);

  const ps = { ...(project?.aspect ? { aspect: project.aspect } : {}), ...(project?.settings || {}) };
  const hasVid = (s) => vers.some((v) => v.storyboard_id === s.id);
  const count = (list) => `${list.filter(hasVid).length}/${list.length}`;
  const shotsOf = (eid) => shots.filter((s) => s.episode_id === eid);

  const setB = (k, t) => setBusy((b) => { const n = { ...b }; if (t) n[k] = t; else delete n[k]; return n; });
  const updateProject = (patch) => supabase.from('projects').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
  const q = async (p) => { const { error } = await p; setMsg(error ? error.message : ''); await load(); };
  const patchShot = (sid, patch) => setShots((l) => l.map((x) => (x.id === sid ? { ...x, ...patch } : x)));
  const saveShot = (sid, patch) => supabase.from('storyboards').update(patch).eq('id', sid);
  const busyOn = (sid) => setRun((r) => ({ ...r, [sid]: true }));
  const busyOff = (sid) => setRun((r) => { const n = { ...r }; delete n[sid]; return n; });
  const namesOf = (s) => assets.filter((a) => (s.asset_ids || []).includes(a.id)).map((a) => a.name);
  const synopsisOf = (s) => eps.find((x) => x.id === s.episode_id)?.synopsis;
  const projectAssetNames = projectAssets.map((r) => assets.find((a) => a.id === r.asset_id)?.name).filter(Boolean);

  /* ---------- 项目级操作 ---------- */
  async function saveEdit() {
    const { name, genre, aspect, style, episode_seconds, synopsis } = edit;
    const { error } = await updateProject({ name: name.trim(), genre, aspect, style, synopsis, episode_seconds: episode_seconds ? Number(episode_seconds) : null });
    setMsg(error ? error.message : '');
    if (!error) setDlg(null);
    load();
  }
  function setDefaults(patch) {
    const settings = { ...(project.settings || {}), ...patch };
    setProject({ ...project, settings });
    updateProject({ settings });
  }
  async function batchWhole() {
    setMsg(''); setB('project', '准备中…');
    const ctx = await prepareBatch(id);
    if (!ctx.todo.length) { setB('project', null); return setMsg('没有需要生成的分镜（都已有视频，或还没有分镜）'); }
    if (!confirm(`批量生成整部：将为 ${ctx.todo.length} 个还没有视频的分镜生成视频（演示）。已有视频的不会被覆盖。继续？`)) return setB('project', null);
    const r = await runBatch(ctx, (d, t) => setB('project', `批量生成 ${d}/${t}`));
    setB('project', null);
    setMsg(`完成 ${r.done - r.failed} 个${r.failed ? `，失败 ${r.failed} 个，可以再点一次重试` : ''}`);
    load();
  }
  async function genCoverProject() {
    setMsg(''); setB('project', '生成主图…');
    const url = await makeCover([project.name, project.genre, project.style, project.synopsis?.slice(0, 80)]);
    const { error } = await updateProject({ cover_url: url });
    setB('project', null); setMsg(error ? error.message : ''); load();
  }
  function uploadProject() {
    pickFile(async (f) => {
      setMsg(''); setB('project', '上传中…');
      try {
        const url = await uploadCoverFile(user.id, project.id, f);
        const { error } = await updateProject({ cover_url: url });
        if (error) throw error;
      } catch (e) { setMsg(e.message); }
      setB('project', null); load();
    });
  }
  async function copyProject() {
    setMsg(''); setB('project', '复制中…');
    const p = project;
    const { data: np, error } = await supabase.from('projects').insert({
      name: p.name + '（副本）', genre: p.genre, synopsis: p.synopsis, aspect: p.aspect, style: p.style,
      episode_seconds: p.episode_seconds, settings: p.settings, cover_url: p.cover_url,
    }).select().single();
    if (error) { setB('project', null); return setMsg(error.message); }
    const eps0 = (await supabase.from('episodes').select('*').eq('project_id', p.id).order('number')).data || [];
    if (eps0.length) {
      const ne = (await supabase.from('episodes').insert(eps0.map((e) => ({ project_id: np.id, number: e.number, title: e.title, synopsis: e.synopsis, cover_url: e.cover_url }))).select('id,number')).data || [];
      const map = Object.fromEntries(eps0.map((e) => [e.id, ne.find((x) => x.number === e.number)?.id]));
      const sb = (await supabase.from('storyboards').select('*').eq('project_id', p.id)).data || [];
      if (sb.length) {
        await supabase.from('storyboards').insert(sb.map((s) => ({
          project_id: np.id, episode_id: map[s.episode_id], number: s.number, title: s.title, duration: s.duration,
          prompt: s.prompt, prompt_text: s.prompt_text, asset_ids: s.asset_ids, gen: s.gen,
        })));
      }
    }
    const pa = (await supabase.from('project_assets').select('asset_id,role_name').eq('project_id', p.id)).data || [];
    if (pa.length) await supabase.from('project_assets').insert(pa.map((x) => ({ project_id: np.id, asset_id: x.asset_id, role_name: x.role_name })));
    setB('project', null);
    setMsg(`已复制为“${np.name}”（不复制已生成的视频）`);
    load();
  }
  async function toggleArchive() {
    await updateProject({ status: project.status === 'archived' ? 'active' : 'archived' });
    load();
  }
  async function delProject() {
    if (!confirm(`确定删除“${project.name}”？项目里的剧集、分镜和视频也会一起删除，无法恢复。`)) return;
    const { error } = await supabase.from('projects').delete().eq('id', id);
    if (error) return setMsg(error.message);
    router.push('/projects');
  }
  async function downloadAll() {
    // 按集号、分镜号排序，收集每集每个分镜的当前版本
    const epsSorted = [...eps].sort((a, b) => a.number - b.number);
    const missing = [];
    const items = [];
    epsSorted.forEach((ep) => {
      const list = shotsOf(ep.id).slice().sort((a, b) => a.number - b.number);
      list.forEach((s, i) => {
        const mine = vers.filter((v) => v.storyboard_id === s.id);
        const cur = mine.find((v) => v.is_current) || mine[0];
        if (!cur) { missing.push(`第${ep.number}集第${i + 1}个分镜`); return; }
        items.push({ url: cur.url, epNum: ep.number, shotIdx: i + 1 });
      });
    });
    if (missing.length) {
      return setMsg(`以下分镜还没有生成视频，请先生成再下载：${missing.join('、')}`);
    }
    if (!items.length) return setMsg('这个项目还没有任何分镜。');
    if (!confirm(`将为 ${items.length} 个分镜下载当前视频。浏览器可能会提示“允许下载多个文件”，请点允许。继续？`)) return;
    setMsg('');
    setB('project', `下载 0/${items.length}`);
    const pname = safeName(project.name) || '项目';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const ext = extOf(it.url);
      const filename = `${pname}-第${it.epNum}集-第${it.shotIdx}个分镜.${ext}`;
      await saveFile(it.url, filename);
      setB('project', `下载 ${i + 1}/${items.length}`);
      await wait(300);
    }
    setB('project', null);
    setMsg(`已触发 ${items.length} 个下载`);
  }

  /* ---------- 集级操作 ---------- */
  async function genCover(ep) {
    setB(ep.id, '生成主图…'); setMsg('');
    const url = await makeCover([ep.title, ep.synopsis, project.style, project.genre]);
    const { error } = await supabase.from('episodes').update({ cover_url: url }).eq('id', ep.id);
    setB(ep.id, null); setMsg(error ? error.message + '（请确认已运行集主图的 SQL）' : ''); load();
  }
  function upload(ep) {
    pickFile(async (f) => {
      setB(ep.id, '上传中…'); setMsg('');
      try {
        const url = await uploadCoverFile(user.id, 'ep-' + ep.id, f);
        const { error } = await supabase.from('episodes').update({ cover_url: url }).eq('id', ep.id);
        if (error) throw error;
      } catch (e) { setMsg(e.message); }
      setB(ep.id, null); load();
    });
  }
  async function saveEp(patch) {
    const { error } = await supabase.from('episodes').update(patch).eq('id', epEdit.id);
    setMsg(error ? error.message : ''); setEpEdit(null); load();
  }
  async function delEp(ep) {
    if (!confirm(`确定删除“${ep.title}”？这一集的所有分镜和视频也会被删除。`)) return;
    const { error } = await supabase.from('episodes').delete().eq('id', ep.id);
    if (error) setMsg(error.message);
    if (openEp === ep.id) setOpenEp(null);
    load();
  }
  async function addEp() {
    const number = eps.length ? Math.max(...eps.map((x) => x.number)) + 1 : 1;
    const { error } = await supabase.from('episodes').insert({ project_id: id, number, title: `第${number}集` });
    if (error) setMsg(error.message);
    load();
  }

  /* ---------- 分镜操作 ---------- */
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
        const t = await suggestPrompt({ title: s.title, synopsis: synopsisOf(s), names: namesOf(s) });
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
  async function batch(list, label) {
    const todo = list.filter((s) => !hasVid(s));
    if (!todo.length) return setMsg('没有需要生成的分镜：都已经有视频了。想重新生成，请点分镜里的“生成新版本”。');
    if (!confirm(`${label}：将为 ${todo.length} 个还没有视频的分镜生成视频（演示）。已有视频的不会被覆盖。继续？`)) return;
    setMsg('');
    for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(genOne));
    load();
  }
  async function delVer(v) {
    if (!confirm('确定删除这个视频？其他视频不受影响。')) return;
    await supabase.from('video_versions').delete().eq('id', v.id);
    load();
  }
  function addShot(ep, list) {
    const number = list.length ? Math.max(...list.map((x) => x.number)) + 1 : 1;
    q(supabase.from('storyboards').insert({ project_id: id, episode_id: ep.id, number, title: `镜头${number}` }));
  }
  async function move(s, dir, list) {
    const o = list[list.findIndex((x) => x.id === s.id) + dir];
    if (!o) return;
    await Promise.all([saveShot(s.id, { number: o.number }), saveShot(o.id, { number: s.number })]);
    load();
  }

  function renderShot(s, i, list, ep) {
    const eff = resolve(gs, ps, s.gen);
    const mine = vers.filter((x) => x.storyboard_id === s.id);
    const busyShot = !!run[s.id];
    const names = namesOf(s);
    return (
      <div key={s.id} className="card" style={{ position: 'relative', display: 'grid', gap: 10, padding: 12, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 12, minWidth: 0 }}>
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
          { label: '上移', off: i === 0, onClick: () => move(s, -1, list) },
          { label: '下移', off: i === list.length - 1, onClick: () => move(s, 1, list) },
          { label: '删除', danger: true, onClick: () => confirm('确定删除这个镜头？') && q(supabase.from('storyboards').delete().eq('id', s.id)) },
        ]} />
        <div style={{ position: 'relative', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 10px 46px', fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', minHeight: 80, cursor: s.prompt_text ? 'pointer' : 'default', minWidth: 0 }}
          onClick={() => s.prompt_text && setEditing(s.id)}>
          {s.prompt_text || <span className="mute">还没有提示词，点右上角 ⋮ 里的“编辑”添加</span>}
          <button className="btn p" style={{ ...sm, position: 'absolute', right: 8, bottom: 8 }} disabled={busyShot}
            onClick={(e) => { e.stopPropagation(); genAndReload(s); }}>{busyShot ? '生成中…' : mine.length ? '生成新版本' : '生成视频'}</button>
        </div>
        {fail[s.id] && <div className="err" style={{ fontSize: 13 }}>失败：{fail[s.id]}，可以再点一次“生成”重试</div>}
        {mine.length > 0 && (
          <VideoCarousel versions={mine} base={`第${ep.number}集-镜头${i + 1}`} onDelete={delVer} />
        )}
      </div>
    );
  }

  if (ready && !user) {
    return (
      <div className="card row">
        <div className="g mute">登录后才能查看项目。</div>
        <button className="btn p" onClick={() => requireLogin()}>登录 / 注册</button>
      </div>
    );
  }
  if (project === undefined) return <div className="empty">加载中…</div>;
  if (project === null) return <div className="empty">找不到这个项目。<br /><Link href="/projects" style={{ color: '#c7d2fe' }}>返回项目列表</Link></div>;

  const editShot = shots.find((x) => x.id === editing);
  const refShot = shots.find((x) => x.id === refFor);

  return (
    <>
      <div className="row">
        <Link href="/projects" className="btn">返回</Link>
        <h1 className="g">{project.name}</h1>
      </div>
      {msg && <p className="err">{msg}</p>}

      {/* 项目信息卡 */}
      <div className="card" style={{ marginTop: 12, position: 'relative', display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', gap: 14 }}>
          <div style={{ width: 96, height: 96, flex: '0 0 96px', borderRadius: 10, overflow: 'hidden', background: grad, display: 'grid', placeItems: 'center', fontSize: 30, fontWeight: 700, color: '#fff' }}>
            {project.cover_url ? <img src={project.cover_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (project.name || '?').slice(0, 1)}
          </div>
          <div style={{ flex: 1, minWidth: 0, paddingRight: 44, fontSize: 13, lineHeight: 1.8 }}>
            <div className="mute">{[project.genre, project.aspect, project.style].filter(Boolean).join(' · ') || '未设置'}</div>
            <div className="mute">单集时长 {project.episode_seconds ? fmtSec(project.episode_seconds) : '未设置'}</div>
            <div className="mute">{eps.length} 集 · {shots.length} 个分镜 · {count(shots)} 已有视频</div>
            <div className="mute" style={{ marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis' }}>素材：{projectAssetNames.length ? projectAssetNames.join('、') : '未引用'}</div>
          </div>
        </div>
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <div className="mute" style={{ marginBottom: 2 }}>故事大纲</div>
          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, fontSize: 13, minWidth: 0 }}>
            {project.synopsis || <span className="mute">还没有故事大纲。</span>}
          </div>
        </div>

        <div style={{ position: 'absolute', top: 8, right: 8 }}>
          <Menu items={[
            { label: '编辑项目', onClick: () => { setEdit({ ...project }); setDlg({ type: 'edit' }); } },
            { label: '默认参数', onClick: () => setDlg({ type: 'params' }) },
            { label: '批量生成整部', off: !!busy.project, onClick: batchWhole },
            { label: busy.project && busy.project.startsWith('下载') ? busy.project : '批量下载视频', off: !!busy.project, onClick: downloadAll },
            { label: '重新生成主图', off: !!busy.project, onClick: genCoverProject },
            { label: '上传主图', off: !!busy.project, onClick: uploadProject },
            { label: '复制项目', off: !!busy.project, onClick: copyProject },
            { label: project.status === 'archived' ? '恢复项目' : '归档项目', onClick: toggleArchive },
            { label: '删除项目', danger: true, onClick: delProject },
          ]} />
        </div>
      </div>

      {/* 集列表 */}
      <div style={{ display: 'grid', gap: 10, marginTop: 16, gridTemplateColumns: 'minmax(0,1fr)' }}>
        {eps.length === 0 && <div className="empty">还没有剧集，点下面的“新增一集”开始。</div>}
        {eps.map((ep) => {
          const list = shotsOf(ep.id);
          const done = list.filter(hasVid).length;
          const pct = list.length ? Math.round((done / list.length) * 100) : 0;
          const open = openEp === ep.id;
          const one = (ep.synopsis || '').replace(/\s+/g, ' ').trim();
          const info = [
            ['题材', project.genre], ['风格', project.style], ['画面比例', project.aspect],
            ['单集时长', project.episode_seconds ? fmtSec(project.episode_seconds) : ''],
            ['分镜', `${list.length} 个 · ${done}/${list.length} 已有视频`],
          ].filter((r) => r[1]);
          return (
            <div key={ep.id} style={{ position: 'relative', minWidth: 0 }}>
              <div className="card" style={{ padding: 0, minWidth: 0 }}>
                <div onClick={() => setOpenEp(open ? null : ep.id)}
                  style={{ padding: 12, cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                  <div style={{ position: 'relative', width: 88, height: 88, flex: '0 0 88px', borderRadius: 10, overflow: 'hidden', background: grad, display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 700, color: '#fff' }}>
                    {ep.cover_url ? <img src={ep.cover_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : `第${ep.number}集`}
                    {busy[ep.id] && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.6)', display: 'grid', placeItems: 'center', fontSize: 12 }}>处理中…</div>}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, paddingRight: 44 }}>
                    <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>第{ep.number}集　{ep.title}</h3>
                    <div className="mute">{list.length} 个分镜 · {done}/{list.length} 已有视频</div>
                    <div className="mute" style={{ marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {one ? one.slice(0, 60) + (one.length > 60 ? '…' : '') : '暂无梗概'}
                    </div>
                    <div style={{ height: 6, background: 'var(--bg)', borderRadius: 3, margin: '6px 0' }}><div style={{ width: pct + '%', height: '100%', background: 'var(--acc)', borderRadius: 3 }} /></div>
                  </div>
                </div>

                {open && (
                  <div style={{ padding: '12px', display: 'grid', gap: 12, borderTop: '1px solid var(--line)', gridTemplateColumns: 'minmax(0,1fr)', minWidth: 0 }}>
                    <div className="mute" style={{ fontSize: 13, lineHeight: 1.8 }}>
                      {info.map(([k, v]) => <span key={k} style={{ marginRight: 14 }}><span style={{ opacity: 0.6 }}>{k}：</span>{v}</span>)}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div className="mute" style={{ marginBottom: 2 }}>剧情梗概</div>
                      <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, minWidth: 0, fontSize: 13 }}>
                        {ep.synopsis || <span className="mute">还没有梗概。点右上角 ⋮ 里的“编辑本集”添加。</span>}
                      </div>
                    </div>

                    {list.length === 0 && <div className="empty">这一集还没有分镜，点右上角 ⋮ 里的“新增分镜”。</div>}
                    {list.map((s, i) => renderShot(s, i, list, ep))}
                  </div>
                )}
              </div>

              <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', top: 8, right: 8 }}>
                <Menu items={[
                  { label: open ? '收起' : '展开', onClick: () => setOpenEp(open ? null : ep.id) },
                  { label: '编辑本集', onClick: () => setEpEdit(ep) },
                  { label: '单独打开', onClick: () => router.push(`/projects/${id}/episodes/${ep.id}`) },
                  { label: `批量生成本集（已有 ${count(list)}）`, off: !list.length, onClick: () => batch(list, '批量生成本集') },
                  { label: '新增分镜', onClick: () => addShot(ep, list) },
                  { label: '重新生成主图', off: !!busy[ep.id], onClick: () => genCover(ep) },
                  { label: '上传主图', off: !!busy[ep.id], onClick: () => upload(ep) },
                  { label: '删除本集', danger: true, onClick: () => delEp(ep) },
                ]} />
              </div>
            </div>
          );
        })}
        <button className="btn p" onClick={addEp}>新增一集</button>
      </div>

      {/* 编辑项目弹窗 */}
      {dlg?.type === 'edit' && edit && (
        <Dialog title="编辑项目" onClose={() => setDlg(null)} actions={<button className="btn p" onClick={saveEdit}>保存</button>}>
          <div style={{ display: 'grid', gap: 10 }}>
            <Field label="名称"><input style={fld} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <div className="row">
              <div className="g"><Field label="题材"><input style={fld} value={edit.genre || ''} onChange={(e) => setEdit({ ...edit, genre: e.target.value })} /></Field></div>
              <div className="g"><Field label="视觉风格"><input style={fld} value={edit.style || ''} onChange={(e) => setEdit({ ...edit, style: e.target.value })} /></Field></div>
            </div>
            <div className="row">
              <div className="g"><Field label="画面比例"><select style={fld} value={edit.aspect || '9:16'} onChange={(e) => setEdit({ ...edit, aspect: e.target.value })}>{ASPECTS.map((a) => <option key={a}>{a}</option>)}</select></Field></div>
              <div className="g"><Field label="单集时长（秒）"><input style={fld} type="number" min="0" value={edit.episode_seconds || ''} onChange={(e) => setEdit({ ...edit, episode_seconds: e.target.value })} /></Field></div>
            </div>
            <Field label="故事大纲"><textarea style={{ ...fld, minHeight: 140 }} value={edit.synopsis || ''} onChange={(e) => setEdit({ ...edit, synopsis: e.target.value })} /></Field>
          </div>
        </Dialog>
      )}

      {/* 默认参数弹窗 */}
      {dlg?.type === 'params' && project && (
        <Dialog title={`默认参数 · ${project.name}`} onClose={() => setDlg(null)}>
          <div style={{ display: 'grid', gap: 10 }}>
            <Pickers value={project.settings || {}} eff={resolve(gs, project.settings || {}, {})} onChange={setDefaults} />
            <div className="mute">分镜没有单独设置时用这里。“跟随上级”就是用全局默认，在“设置”页修改。</div>
          </div>
        </Dialog>
      )}

      {editShot && (
        <PromptEditor key={editShot.id} shot={editShot} gs={gs} ps={ps} onClose={() => setEditing(null)}
          onSave={async (patch) => { patchShot(editShot.id, patch); await saveShot(editShot.id, patch); setEditing(null); }} />
      )}
      {refShot && (
        <Dialog title={`引用素材 · ${refShot.title}`} onClose={() => setRefFor(null)}>
          <div className="mute" style={{ marginBottom: 10 }}>点一下选中或取消，选中的素材会用在这个分镜里。</div>
          <RefPicker assets={assets} selected={refShot.asset_ids || []} onToggle={(aid) => tog(refShot, aid)} />
        </Dialog>
      )}
      {epEdit && <EpisodeEditor key={epEdit.id} ep={epEdit} onClose={() => setEpEdit(null)} onSave={saveEp} />}
    </>
  );
}