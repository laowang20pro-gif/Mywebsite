'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import { useAuth } from '../../../../lib/auth';
import { Menu } from '../../../../lib/Menu';
import { EpisodeEditor } from '../../../../lib/EpisodeEditor';
import { makeCover, uploadCoverFile, pickFile } from '../../../../lib/cover';

const grad = 'linear-gradient(135deg,#312e81,#0f172a)';

export default function ProjectPage() {
  const { id } = useParams();
  const { user, ready, requireLogin } = useAuth();
  const [project, setProject] = useState(undefined);
  const [eps, setEps] = useState([]);
  const [shots, setShots] = useState([]);
  const [vers, setVers] = useState([]);
  const [busy, setBusy] = useState({});
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState('');

  async function load() {
    const [p, e, s, v] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).single(),
      supabase.from('episodes').select('*').eq('project_id', id).order('number'),
      supabase.from('storyboards').select('id,episode_id').eq('project_id', id),
      supabase.from('video_versions').select('storyboard_id').eq('project_id', id),
    ]);
    setProject(p.data || null);
    setEps(e.data || []);
    setShots(s.data || []);
    setVers(v.data || []);
    const err = [e, s, v].find((r) => r.error);
    if (err) setMsg(err.error.message);
  }
  useEffect(() => {
    if (!ready) return;
    if (user) load(); else setProject(null);
  }, [user, ready, id]);

  const setB = (eid, t) => setBusy((b) => { const n = { ...b }; if (t) n[eid] = t; else delete n[eid]; return n; });
  const withVid = new Set(vers.map((v) => v.storyboard_id));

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
    const { error } = await supabase.from('episodes').update(patch).eq('id', editing.id);
    setMsg(error ? error.message : ''); setEditing(null); load();
  }
  async function delEp(ep) {
    if (!confirm(`确定删除“${ep.title}”？这一集的所有分镜和视频也会被删除。`)) return;
    const { error } = await supabase.from('episodes').delete().eq('id', ep.id);
    if (error) setMsg(error.message);
    load();
  }
  async function addEp() {
    const number = eps.length ? Math.max(...eps.map((x) => x.number)) + 1 : 1;
    const { error } = await supabase.from('episodes').insert({ project_id: id, number, title: `第${number}集` });
    if (error) setMsg(error.message);
    load();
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

  return (
    <>
      <div className="row">
        <Link href="/projects" className="btn">返回</Link>
        <h1 className="g">{project.name}</h1>
      </div>
      <div className="mute">
        {[project.genre, project.aspect, project.style].filter(Boolean).join(' · ')}
        <div>{eps.length} 集 · {shots.length} 个分镜 · {shots.filter((s) => withVid.has(s.id)).length} 个已有视频</div>
      </div>
      {msg && <p className="err">{msg}</p>}

      <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
        {eps.length === 0 && <div className="empty">还没有剧集，点下面的“新增一集”开始。</div>}
        {eps.map((ep) => {
          const mine = shots.filter((s) => s.episode_id === ep.id);
          const done = mine.filter((s) => withVid.has(s.id)).length;
          const pct = mine.length ? Math.round((done / mine.length) * 100) : 0;
          return (
            <div key={ep.id} style={{ position: 'relative' }}>
              <Link href={`/projects/${id}/episodes/${ep.id}`} className="card" style={{ display: 'flex', gap: 12, padding: 12, color: 'inherit', textDecoration: 'none' }}>
                <div style={{ position: 'relative', width: 88, height: 88, flex: '0 0 88px', borderRadius: 10, overflow: 'hidden', background: grad, display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 700, color: '#fff' }}>
                  {ep.cover_url ? <img src={ep.cover_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : `第${ep.number}集`}
                  {busy[ep.id] && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.6)', display: 'grid', placeItems: 'center', fontSize: 12 }}>处理中…</div>}
                </div>
                <div style={{ flex: 1, minWidth: 0, paddingRight: 44 }}>
                  <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>第{ep.number}集　{ep.title}</h3>
                  <div className="mute">{mine.length} 个分镜 · {done}/{mine.length} 已有视频</div>
                  <div style={{ height: 6, background: 'var(--bg)', borderRadius: 3, margin: '6px 0' }}><div style={{ width: pct + '%', height: '100%', background: 'var(--acc)', borderRadius: 3 }} /></div>
                  <div className="mute">{busy[ep.id] || new Date(ep.created_at).toLocaleDateString('zh-CN')}</div>
                </div>
              </Link>
              <Menu style={{ position: 'absolute', top: 8, right: 8 }} items={[
                { label: '编辑', onClick: () => setEditing(ep) },
                { label: '重新生成主图', off: !!busy[ep.id], onClick: () => genCover(ep) },
                { label: '上传主图', off: !!busy[ep.id], onClick: () => upload(ep) },
                { label: '删除', danger: true, onClick: () => delEp(ep) },
              ]} />
            </div>
          );
        })}
        <button className="btn p" onClick={addEp}>新增一集</button>
      </div>

      {editing && <EpisodeEditor key={editing.id} ep={editing} onClose={() => setEditing(null)} onSave={saveEp} />}
    </>
  );
}

