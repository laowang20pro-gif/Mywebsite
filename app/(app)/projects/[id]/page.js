
'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import { useAuth } from '../../../../lib/auth';
import { CATS, fld, Field } from '../../../../lib/ui';
import { Menu } from '../../../../lib/Menu';
import { Dialog } from '../../../../lib/Dialog';
import { PromptEditor } from '../../../../lib/PromptEditor';
import { EpisodeEditor } from '../../../../lib/EpisodeEditor';
import { VideoCarousel } from '../../../../lib/VideoCarousel';
import { Pickers } from '../../../../lib/Pickers';
import { makeCover, uploadCoverFile, pickFile } from '../../../../lib/cover';
import { resolve, source, makeVideo, suggestPrompt } from '../../../../lib/gen';

const sm = { minHeight: 32, padding: '2px 10px' };
const grad = 'linear-gradient(135deg,#312e81,#0f172a)';

export default function ProjectPage() {
  const { id } = useParams();
  const { user, ready, requireLogin } = useAuth();
  const [project, setProject] = useState(undefined);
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
  const [assetView, setAssetView] = useState(null);
  const [msg, setMsg] = useState('');

  async function load() {
    const [p, e, s, a, v, g] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).single(),
      supabase.from('episodes').select('*').eq('project_id', id).order('number'),
      supabase.from('storyboards').select('*').eq('project_id', id).order('number'),
      supabase.from('assets').select('id,name,category,images').order('name'),
      supabase.from('video_versions').select('*').eq('project_id', id).order('created_at', { ascending: false }),
      supabase.from('user_settings').select('settings').maybeSingle(),
    ]);
    setProject(p.data || null);
    setEps(e.data || []);
    setShots((s.data || []).map((x) => ({ ...x, prompt_text: x.prompt_text || x.prompt?.content || '' })));
    setAssets(a.data || []);
    setVers(v.data || []);
    setGs(g.data?.settings || {});
    const err = [e, s, a, v].find((r) => r.error);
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

  const setB = (eid, t) => setBusy((b) => { const n = { ...b }; if (t) n[eid] = t; else delete n[eid]; return n; });
  const q = async (p) => { const { error } = await p; setMsg(error ? error.message : ''); await load(); };
  const patchShot = (sid, patch) => setShots((l) => l.map((x) => (x.id === sid ? { ...x, ...patch } : x)));
  const saveShot = (sid, patch) => supabase.from('storyboards').update(patch).eq('id', sid);
  const busyOn = (sid) => setRun((r) => ({ ...r, [sid]: true }));
  const busyOff = (sid) => setRun((r) => { const n = { ...r }; delete n[sid]; return n; });
  const namesOf = (s) => assets.filter((a) => (s.asset_ids || []).includes(a.id)).map((a) => a.name);
  const synopsisOf = (s) => eps.find((x) => x.id === s.episode_id)?.synopsis;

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

  function epAssetList(list) {
    const ids = [...new Set(list.flatMap((s) => s.asset_ids || []))];
    return ids.map((aid) => assets.find((a) => a.id === aid)).filter(Boolean);
  }
  async function replaceAsset(ep, oldId, newId) {
    const list = shotsOf(ep.id).filter((s) => (s.asset_ids || []).includes(oldId));
    if (!list.length) return;
    await Promise.all(list.map((s) => {
      const next = s.asset_ids.map((x) => (x === oldId ? newId : x));
      patchShot(s.id, { asset_ids: next });
      return saveShot(s.id, { asset_ids: next });
    }));
    setAssetView(null);
    setMsg(`已把本集 ${list.length} 个分镜里的素材换掉`);
    load();
  }

  function setShotGen(s, patch) {
    const gen = { ...(s.gen || {}), ...patch };
    patchShot(s.id, { gen });
    saveShot(s.id, { gen });
  }
  function tog(s, aid) {
    const ids = s.asset_ids || [];
    const next = ids.includes(aid) ? ids.filter((x) => x !== aid) : [...ids, aid];
    patchShot(s.id, { asset_ids: next });
    saveShot(s.id, { asset_ids: next });
  }
  async function aiPrompt(s) {
    busyOn(s.id);
    const t = await suggestPrompt({ title: s.title, synopsis: synopsisOf(s), names: namesOf(s) });
    patchShot(s.id, { prompt_text: t });
    await saveShot(s.id, { prompt_text: t });
    busyOff(s.id);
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
    if (!todo.length) return setMsg('没有需要生成的分镜：都已经有视频了。想重新生成，请点分镜里的“生成”。');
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
    const busy = !!run[s.id];
    const names = namesOf(s);
    return (
      <div key={s.id} className="card" style={{ position: 'relative', display: 'grid', gap: 10, padding: 12 }}>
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
          { label: '上移', off: i === 0, onClick: () => move(s, -1, list) },
          { label: '下移', off: i === list.length - 1, onClick: () => move(s, 1, list) },
          { label: '删除', danger: true, onClick: () => confirm('确定删除这个镜头？') && q(supabase.from('storyboards').delete().eq('id', s.id)) },
        ]} />
        <div style={{ position: 'relative', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 10px 46px', fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', minHeight: 80, cursor: s.prompt_text ? 'pointer' : 'default' }}
          onClick={() => s.prompt_text && setEditing(s.id)}>
          {s.prompt_text || <span className="mute">还没有提示词，点下面的“AI 生成提示词”</span>}
          <button className="btn p" style={{ ...sm, position: 'absolute', right: 8, bottom: 8 }} disabled={busy}
            onClick={(e) => { e.stopPropagation(); genAndReload(s); }}>{busy ? '生成中…' : '生成'}</button>
        </div>
        <details>
          <summary className="mute">引用素材（{(s.asset_ids || []).length}）</summary>
          <div className="row" style={{ marginTop: 8 }}>
            {assets.length === 0 && <span className="mute">素材库还没有素材，<Link href="/assets" style={{ color: '#c7d2fe' }}>去添加</Link></span>}
            {assets.map((a) => (
              <button key={a.id} className={'btn' + ((s.asset_ids || []).includes(a.id) ? ' p' : '')} style={sm} onClick={() => tog(s, a.id)}>{CATS[a.category]}·{a.name}</button>
            ))}
          </div>
        </details>
        <details>
          <summary className="mute">生成参数：{eff.model.name} · {eff.quality} · {eff.duration} 秒（来自{source('model', gs, ps, s.gen)}）</summary>
          <div style={{ marginTop: 8 }}><Pickers value={s.gen || {}} eff={eff} onChange={(patch) => setShotGen(s, patch)} /></div>
        </details>
        <div className="row">
          <button className="btn" style={sm} disabled={busy} onClick={() => aiPrompt(s)}>AI 生成提示词</button>
          <button className="btn p" style={sm} disabled={busy} onClick={() => genAndReload(s)}>{busy ? '生成中…' : mine.length ? '生成新版本' : '生成视频'}</button>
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
  const assetItem = assetView ? assets.find((a) => a.id === assetView.assetId) : null;
  const assetPool = assetItem ? assets.filter((a) => a.category === assetItem.category) : [];
  const assetEp = assetView ? eps.find((e) => e.id === assetView.epId) : null;

  return (
    <>
      <div className="row">
        <Link href="/projects" className="btn">返回</Link>
        <h1 className="g">{project.name}</h1>
      </div>
      <div className="mute">
        {[project.genre, project.aspect, project.style].filter(Boolean).join(' · ')}
        <div>{eps.length} 集 · {shots.length} 个分镜 · {count(shots)} 个已有视频</div>
      </div>
      {msg && <p className="err">{msg}</p>}

      <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
        {eps.length === 0 && <div className="empty">还没有剧集，点下面的“新增一集”开始。</div>}
        {eps.map((ep) => {
          const list = shotsOf(ep.id);
          const done = list.filter(hasVid).length;
          const pct = list.length ? Math.round((done / list.length) * 100) : 0;
          const open = openEp === ep.id;
          const one = (ep.synopsis || '').replace(/\s+/g, ' ').trim();
          const epAssets = epAssetList(list);
          const info = [
            ['题材', project.genre], ['风格', project.style], ['画面比例', project.aspect],
            ['单集时长', project.episode_seconds ? project.episode_seconds + ' 秒' : ''],
            ['分镜', `${list.length} 个 · ${done}/${list.length} 已有视频`],
          ].filter((r) => r[1]);
          return (
            <div key={ep.id} style={{ position: 'relative' }}>
              <div className="card" style={{ padding: 0 }}>
                {/* 卡片头：收起/展开都一样，始终显示缩略图+标题+统计+梗概+进度条 */}
                <div onClick={() => setOpenEp(open ? null : ep.id)}
                  style={{ padding: 12, cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center' }}>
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
                  <span className="mute" style={{ fontSize: 18 }}>{open ? '▲' : '▼'}</span>
                </div>

                {/* 展开追加区：只在展开时显示 */}
                {open && (
                  <div style={{ padding: '0 12px 12px', display: 'grid', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                    <div className="mute" style={{ fontSize: 13, lineHeight: 1.8 }}>
                      {info.map(([k, v]) => <span key={k} style={{ marginRight: 14 }}><span style={{ opacity: 0.6 }}>{k}：</span>{v}</span>)}
                    </div>

                    <Field label="剧情梗概">
                      <textarea style={{ ...fld, minHeight: 70 }} value={ep.synopsis || ''}
                        onChange={(e) => setEps((l) => l.map((x) => (x.id === ep.id ? { ...x, synopsis: e.target.value } : x)))}
                        onBlur={() => supabase.from('episodes').update({ synopsis: ep.synopsis }).eq('id', ep.id)} />
                    </Field>

                    <div>
                      <div className="mute" style={{ marginBottom: 4 }}>本集素材（点击查看或更换）</div>
                      <div className="row">
                        {epAssets.length === 0 && <span className="mute">未引用素材</span>}
                        {epAssets.map((a) => (
                          <button key={a.id}
                            onClick={() => setAssetView({ assetId: a.id, epId: ep.id })}
                            style={{ background: 'none', border: 0, padding: 0, color: '#c7d2fe', textDecoration: 'underline', cursor: 'pointer', fontSize: 13 }}>
                            {CATS[a.category]}·{a.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="row">
                      <button className="btn" style={sm} onClick={() => setEpEdit(ep)}>编辑本集</button>
                      <Link href={`/projects/${id}/episodes/${ep.id}`} className="btn" style={sm}>单独打开</Link>
                      <button className="btn p" style={sm} disabled={!list.length} onClick={() => batch(list, '批量生成本集')}>批量生成本集（已有 {count(list)}）</button>
                      <button className="btn" style={sm} onClick={() => addShot(ep, list)}>新增分镜</button>
                    </div>

                    {list.length === 0 && <div className="empty">这一集还没有分镜。</div>}
                    {list.map((s, i) => renderShot(s, i, list, ep))}
                  </div>
                )}
              </div>

              {/* Menu 放在卡片头右上，点击不触发展开/收起 */}
              <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', top: 8, right: 8 }}>
                <Menu items={[
                  { label: '展开', onClick: () => setOpenEp(ep.id) },
                  { label: '编辑', onClick: () => setEpEdit(ep) },
                  { label: '重新生成主图', off: !!busy[ep.id], onClick: () => genCover(ep) },
                  { label: '上传主图', off: !!busy[ep.id], onClick: () => upload(ep) },
                  { label: '删除', danger: true, onClick: () => delEp(ep) },
                ]} />
              </div>
            </div>
          );
        })}
        <button className="btn p" onClick={addEp}>新增一集</button>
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

      {assetItem && assetEp && (
        <Dialog title={`素材 · ${CATS[assetItem.category]}·${assetItem.name}`} onClose={() => setAssetView(null)}>
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="row">
              {(assetItem.images || []).length === 0 && <span className="mute">这个素材还没有图片。</span>}
              {(assetItem.images || []).map((im, k) => (
                <div key={k} style={{ width: 120 }}>
                  <img src={im.url} alt={im.angle || ''} style={{ width: '100%', borderRadius: 8, display: 'block' }} />
                  <div className="mute" style={{ textAlign: 'center' }}>{im.angle || ''}</div>
                </div>
              ))}
            </div>
            <Field label="更换为同类素材（会替换本集所有引用它的分镜）">
              <select style={fld} value="" onChange={(e) => { if (e.target.value) replaceAsset(assetEp, assetItem.id, e.target.value); }}>
                <option value="">请选择要换成的素材</option>
                {assetPool.filter((a) => a.id !== assetItem.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          </div>
        </Dialog>
      )}

      {epEdit && <EpisodeEditor key={epEdit.id} ep={epEdit} onClose={() => setEpEdit(null)} onSave={saveEp} />}
    </>
  );
}