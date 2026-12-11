'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../lib/auth';
import { fld } from '../../../lib/ui';
import { Pickers } from '../../../lib/Pickers';
import { Menu } from '../../../lib/Menu';
import { Dialog } from '../../../lib/Dialog';
import { ProjectEditor } from '../../../lib/ProjectEditor';
import { resolve } from '../../../lib/gen';
import { makeCover, uploadCoverFile, pickFile } from '../../../lib/cover';
import { prepareBatch, runBatch } from '../../../lib/batch';

const isVid = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || '');
const extOf = (u) => {
  if (isVid(u)) return (u.match(/\.(mp4|webm|mov)(\?|$)/i) || [])[1].toLowerCase();
  if (/^data:image\/svg/i.test(u)) return 'svg';
  if (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(u || '')) return (u.match(/\.(png|jpe?g|gif|webp)(\?|$)/i) || [])[1].toLowerCase();
  return 'bin';
};
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 60);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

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

const Thumb = ({ p, busy }) => (
  <div style={{ position: 'relative', width: 88, height: 88, flex: '0 0 88px', borderRadius: 10, overflow: 'hidden', background: 'linear-gradient(135deg,#312e81,#0f172a)', display: 'grid', placeItems: 'center', fontSize: 30, fontWeight: 700, color: '#fff' }}>
    {p.cover_url ? <img src={p.cover_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (p.name || '?').slice(0, 1)}
    {busy && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.6)', display: 'grid', placeItems: 'center', fontSize: 12 }}>处理中…</div>}
  </div>
);

export default function ProjectsPage() {
  const { user, ready, requireLogin } = useAuth();
  const [list, setList] = useState(null);
  const [stat, setStat] = useState({});
  const [gs, setGs] = useState({});
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [dlg, setDlg] = useState(null); // { type: 'edit' | 'params', id }
  const [busy, setBusy] = useState({});
  const [msg, setMsg] = useState('');

  const [assets, setAssets] = useState([]);
  const [projectAssets, setProjectAssets] = useState([]);
  const [eps, setEps] = useState([]);
  const [shots, setShots] = useState([]);
  const [vers, setVers] = useState([]);

  async function load() {
    const [p, e, s, v, g, pa, a] = await Promise.all([
      supabase.from('projects').select('*').order('created_at', { ascending: false }),
      supabase.from('episodes').select('id,project_id,number').order('number'),
      supabase.from('storyboards').select('id,project_id,episode_id,number,asset_ids').order('number'),
      supabase.from('video_versions').select('storyboard_id,project_id,url,is_current').order('created_at', { ascending: false }),
      supabase.from('user_settings').select('settings').maybeSingle(),
      supabase.from('project_assets').select('project_id,asset_id,role_name'),
      supabase.from('assets').select('id,name,category,images').order('name'),
    ]);
    if (p.error) setMsg(p.error.message);
    const st = {};
    (p.data || []).forEach((x) => { st[x.id] = { eps: 0, shots: 0, vid: new Set() }; });
    (e.data || []).forEach((x) => { if (st[x.project_id]) st[x.project_id].eps++; });
    (s.data || []).forEach((x) => { if (st[x.project_id]) st[x.project_id].shots++; });
    (v.data || []).forEach((x) => { st[x.project_id]?.vid.add(x.storyboard_id); });
    setStat(st);
    setGs(g.data?.settings || {});
    setList(p.data || []);
    setEps(e.data || []);
    setShots(s.data || []);
    setVers(v.data || []);
    setProjectAssets(pa.data || []);
    setAssets(a.data || []);
  }
  useEffect(() => {
    if (!ready) return;
    if (user) load(); else setList([]);
  }, [user, ready]);

  const setB = (id, t) => setBusy((b) => { const n = { ...b }; if (t) n[id] = t; else delete n[id]; return n; });
  const update = (id, patch) => supabase.from('projects').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);

  async function saveProjectAll(p, { patch, roleMap }) {
    setB(p.id, '保存中…');
    try {
      const { error: e1 } = await update(p.id, patch);
      if (e1) throw e1;

      const changes = Object.entries(roleMap).filter(([o, n]) => o !== n);
      for (const [oldId, newId] of changes) {
        await supabase.from('project_assets').update({ asset_id: newId }).eq('project_id', p.id).eq('asset_id', oldId);
        const affected = shots.filter((s) => s.project_id === p.id && (s.asset_ids || []).includes(oldId));
        for (const s of affected) {
          const next = s.asset_ids.map((x) => (x === oldId ? newId : x));
          await supabase.from('storyboards').update({ asset_ids: next }).eq('id', s.id);
        }
      }

      await supabase.from('storyboards').update({ gen: {} }).eq('project_id', p.id);

      setB(p.id, null);
      setDlg(null);
      load();
      setMsg('已保存并应用到所有集和分镜');
    } catch (e) {
      setB(p.id, null);
      setMsg('保存失败：' + (e.message || e));
    }
  }

  function setDefaults(p, patch) {
    const settings = { ...(p.settings || {}), ...patch };
    setList((l) => l.map((x) => (x.id === p.id ? { ...x, settings } : x)));
    update(p.id, { settings });
  }

  async function batchWhole(p) {
    setMsg(''); setB(p.id, '准备中…');
    const ctx = await prepareBatch(p.id);
    if (!ctx.todo.length) { setB(p.id, null); return setMsg(`“${p.name}”：没有需要生成的分镜（都已有视频，或还没有分镜）`); }
    if (!confirm(`批量生成整部：将为 ${ctx.todo.length} 个还没有视频的分镜生成视频（演示）。已有视频的不会被覆盖。继续？`)) return setB(p.id, null);
    const r = await runBatch(ctx, (d, t) => setB(p.id, `批量生成 ${d}/${t}`));
    setB(p.id, null);
    setMsg(`“${p.name}”：完成 ${r.done - r.failed} 个${r.failed ? `，失败 ${r.failed} 个，可以再点一次重试` : ''}`);
    load();
  }

  async function downloadAll(p) {
    const projEps = eps.filter((x) => x.project_id === p.id).sort((a, b) => a.number - b.number);
    const projShots = shots.filter((x) => x.project_id === p.id);
    const projVers = vers.filter((x) => x.project_id === p.id);
    const missing = [];
    const items = [];
    projEps.forEach((ep) => {
      const lst = projShots.filter((s) => s.episode_id === ep.id).sort((a, b) => a.number - b.number);
      lst.forEach((s, i) => {
        const mine = projVers.filter((v) => v.storyboard_id === s.id);
        const cur = mine.find((v) => v.is_current) || mine[0];
        if (!cur) { missing.push(`第${ep.number}集第${i + 1}个分镜`); return; }
        items.push({ url: cur.url, epNum: ep.number, shotIdx: i + 1 });
      });
    });
    if (missing.length) return setMsg(`以下分镜还没有生成视频，请先生成再下载：${missing.join('、')}`);
    if (!items.length) return setMsg('这个项目还没有任何分镜。');
    if (!confirm(`将为 ${items.length} 个分镜下载当前视频。浏览器可能会提示“允许下载多个文件”，请点允许。继续？`)) return;
    setMsg('');
    setB(p.id, `下载 0/${items.length}`);
    const pname = safeName(p.name) || '项目';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const ext = extOf(it.url);
      const filename = `${pname}-第${it.epNum}集-第${it.shotIdx}个分镜.${ext}`;
      await saveFile(it.url, filename);
      setB(p.id, `下载 ${i + 1}/${items.length}`);
      await wait(300);
    }
    setB(p.id, null);
    setMsg(`“${p.name}”已触发 ${items.length} 个下载`);
  }

  async function genCover(p) {
    setMsg(''); setB(p.id, '生成主图…');
    const url = await makeCover([p.name, p.genre, p.style, p.synopsis?.slice(0, 80)]);
    const { error } = await update(p.id, { cover_url: url });
    setB(p.id, null); setMsg(error ? error.message : ''); load();
  }
  function upload(p) {
    pickFile(async (f) => {
      setMsg(''); setB(p.id, '上传中…');
      try {
        const url = await uploadCoverFile(user.id, p.id, f);
        const { error } = await update(p.id, { cover_url: url });
        if (error) throw error;
      } catch (e) { setMsg(e.message); }
      setB(p.id, null); load();
    });
  }
  async function copy(p) {
    setMsg(''); setB(p.id, '复制中…');
    const { data: np, error } = await supabase.from('projects').insert({
      name: p.name + '（副本）', genre: p.genre, synopsis: p.synopsis, aspect: p.aspect, style: p.style,
      episode_seconds: p.episode_seconds, settings: p.settings, cover_url: p.cover_url,
    }).select().single();
    if (error) { setB(p.id, null); return setMsg(error.message); }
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
    setB(p.id, null);
    setMsg(`已复制为“${np.name}”（不复制已生成的视频）`);
    load();
  }
  async function del(p) {
    if (!confirm(`确定删除“${p.name}”？项目里的剧集、分镜和视频也会一起删除，无法恢复。`)) return;
    const { error } = await supabase.from('projects').delete().eq('id', p.id);
    if (error) setMsg(error.message);
    load();
  }

  const shown = (list || []).filter((p) => (p.status === 'archived') === archived && p.name.toLowerCase().includes(q.toLowerCase()));
  const dlgProj = dlg ? list?.find((x) => x.id === dlg.id) : null;

  return (
    <>
      <h1>项目管理</h1>
      <p className="mute">项目从“我的剧本”里生成。点卡片进入项目，右上角 ⋮ 有更多操作。</p>
      {msg && <p className="err">{msg}</p>}

      {ready && !user ? (
        <div className="card row" style={{ marginTop: 16 }}>
          <div className="g mute">登录后可以管理你的项目。</div>
          <button className="btn p" onClick={() => requireLogin()}>登录 / 注册</button>
        </div>
      ) : (
        <>
          <div className="row" style={{ marginTop: 12 }}>
            <div className="g"><input style={fld} placeholder="搜索项目" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <button className="btn" onClick={() => setArchived(!archived)}>{archived ? '查看进行中' : '查看已归档'}</button>
          </div>
          {list === null ? <div className="empty">加载中…</div> : shown.length === 0 ? (
            <div className="empty">
              {archived ? '没有已归档的项目' : <>还没有项目。去“我的剧本”选一个剧本，点“用此剧本生成项目”。<div style={{ marginTop: 12 }}><Link href="/scripts" className="btn p">去我的剧本</Link></div></>}
            </div>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))', alignItems: 'start' }}>
              {shown.map((p) => {
                const s = stat[p.id] || { eps: 0, shots: 0, vid: new Set() };
                const pct = s.shots ? Math.round((s.vid.size / s.shots) * 100) : 0;
                const b = busy[p.id];
                return (
                  <div key={p.id} style={{ position: 'relative' }}>
                    <Link href={`/projects/${p.id}`} className="card" style={{ display: 'flex', gap: 12, padding: 12, color: 'inherit', textDecoration: 'none' }}>
                      <Thumb p={p} busy={!!b} />
                      <div style={{ flex: 1, minWidth: 0, paddingRight: 44 }}>
                        <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}{p.status === 'archived' && <span className="tag" style={{ marginLeft: 8 }}>已归档</span>}</h3>
                        <div className="mute">{[p.genre, p.aspect, p.style, p.episode_seconds ? p.episode_seconds + '秒/集' : ''].filter(Boolean).join(' · ') || '未设置'}</div>
                        <div className="mute">{s.eps} 集 · {s.shots} 个分镜 · {s.vid.size}/{s.shots} 已有视频</div>
                        <div style={{ height: 6, background: 'var(--bg)', borderRadius: 3, margin: '6px 0' }}><div style={{ width: pct + '%', height: '100%', background: 'var(--acc)', borderRadius: 3 }} /></div>
                        <div className="mute">{b ? <span style={{ color: '#c7d2fe' }}>{b}</span> : `最近更新 ${new Date(p.updated_at || p.created_at).toLocaleDateString('zh-CN')}`}</div>
                      </div>
                    </Link>
                    <Menu style={{ position: 'absolute', top: 8, right: 8 }} items={[
                      { label: '编辑项目', onClick: () => setDlg({ type: 'edit', id: p.id }) },
                      { label: '默认参数', onClick: () => setDlg({ type: 'params', id: p.id }) },
                      { label: '批量生成整部', off: !!b, onClick: () => batchWhole(p) },
                      { label: b && b.startsWith('下载') ? b : '批量下载视频', off: !!b, onClick: () => downloadAll(p) },
                      { label: '重新生成主图', off: !!b, onClick: () => genCover(p) },
                      { label: '上传主图', off: !!b, onClick: () => upload(p) },
                      { label: '复制项目', off: !!b, onClick: () => copy(p) },
                      { label: p.status === 'archived' ? '恢复项目' : '归档项目', onClick: async () => { await update(p.id, { status: p.status === 'archived' ? 'active' : 'archived' }); load(); } },
                      { label: '删除项目', danger: true, onClick: () => del(p) },
                    ]} />
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {dlg?.type === 'edit' && dlgProj && (
        <ProjectEditor
          project={dlgProj}
          assets={assets}
          projectAssets={projectAssets.filter((x) => x.project_id === dlgProj.id)}
          onClose={() => setDlg(null)}
          onSave={(payload) => saveProjectAll(dlgProj, payload)}
        />
      )}

      {dlg?.type === 'params' && dlgProj && (
        <Dialog title={`默认参数 · ${dlgProj.name}`} onClose={() => setDlg(null)}>
          <div style={{ display: 'grid', gap: 10 }}>
            <Pickers value={dlgProj.settings || {}} eff={resolve(gs, dlgProj.settings || {}, {})} onChange={(patch) => setDefaults(dlgProj, patch)} />
            <div className="mute">分镜没有单独设置时用这里。“跟随上级”就是用全局默认，在“设置”页修改。</div>
          </div>
        </Dialog>
      )}
    </>
  );
}
