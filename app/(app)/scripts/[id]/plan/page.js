'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '../../../../../lib/supabase';
import { useAuth } from '../../../../../lib/auth';
import { planProject } from '../../../../../lib/plan';
import { generateAngles } from '../../../../../lib/assetgen';
import { makeCover } from '../../../../../lib/cover';
import { suggestPrompt } from '../../../../../lib/gen';
import { IMAGE_MODELS } from '../../../../../lib/demo';
import { fld, Field } from '../../../../../lib/ui';

const sm = { minHeight: 32, padding: '2px 10px' };
const ok = (r) => { if (r.error) throw r.error; return r.data; };

// 人物或场景的一行：名字（人物是“角色名”），AI 新建 或 用现有素材
function AssetRow({ x, pool, isRole, onChange, onDrop }) {
  return (
    <div style={{ display: 'grid', gap: 6, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
      <div className="row">
        <div className="g"><input style={fld} value={x.name} onChange={(e) => onChange({ name: e.target.value })} aria-label={isRole ? '角色名' : '场景名'} /></div>
        <button className="btn d" style={sm} onClick={onDrop}>删除</button>
      </div>
      <div className="row">
        <button className={'btn' + (x.mode === 'new' ? ' p' : '')} style={sm} onClick={() => onChange({ mode: 'new' })}>AI 新建</button>
        <button className={'btn' + (x.mode === 'existing' ? ' p' : '')} style={sm} onClick={() => onChange({ mode: 'existing' })}>用现有素材</button>
        {x.mode === 'existing' && (
          <select style={{ ...fld, width: 'auto', flex: 1, minWidth: 140 }} value={x.assetId} onChange={(e) => onChange({ assetId: e.target.value })}>
            <option value="">请选择</option>
            {pool.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
      </div>
      {x.mode === 'existing' && isRole && <div className="mute" style={{ fontSize: 12 }}>素材的名字不会改，上面这个名字是它在本项目里的角色名（像演员演不同的角色）。</div>}
    </div>
  );
}

export default function PlanPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user, ready, requireLogin } = useAuth();
  const [script, setScript] = useState(undefined);
  const [plan, setPlan] = useState(null);
  const [pool, setPool] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [modelId, setModelId] = useState(IMAGE_MODELS[0].id);
  const [quality, setQuality] = useState('');

  const m = IMAGE_MODELS.find((x) => x.id === modelId) || IMAGE_MODELS[0];
  const ql = m.qualities.includes(quality) ? quality : m.qualities[0];

  useEffect(() => {
    if (!ready) return;
    if (!user) return setScript(null);
    supabase.from('scripts').select('*').eq('id', id).single().then(({ data }) => setScript(data || null));
    supabase.from('assets').select('id,name,category').order('name').then(({ data }) => setPool(data || []));
  }, [user, ready, id]);

  async function run() {
    setBusy(true); setMsg('');
    const p = await planProject(script);
    const wrap = (n) => ({ name: n, mode: 'new', assetId: '' });
    setPlan({ ...p, characters: p.characters.map(wrap), scenes: p.scenes.map(wrap) });
    setBusy(false);
  }

  const setEp = (i, patch) => setPlan((p) => ({ ...p, episodes: p.episodes.map((e, k) => (k === i ? { ...e, ...patch } : e)) }));
  const setShot = (i, j, patch) => setEp(i, { shots: plan.episodes[i].shots.map((s, k) => (k === j ? { ...s, ...patch } : s)) });
  const setItem = (key, i, patch) => setPlan((p) => ({ ...p, [key]: p[key].map((x, k) => (k === i ? { ...x, ...patch } : x)) }));
  const dropItem = (key, i) => setPlan((p) => ({ ...p, [key]: p[key].filter((_, k) => k !== i) }));
  const setAll = (mode) => setPlan((p) => ({ ...p, characters: p.characters.map((x) => ({ ...x, mode })), scenes: p.scenes.map((x) => ({ ...x, mode })) }));

  async function confirmCreate() {
    const miss = [...plan.characters, ...plan.scenes].find((x) => x.mode === 'existing' && !x.assetId);
    if (miss) return setMsg(`请为“${miss.name}”选择一个现有素材，或改成“AI 新建”`);
    setBusy(true); setMsg('');
    let pid = null;
    const newIds = [];
    try {
      // 1. 项目和项目主图（主图提示词在后台自动拼，不显示）
      const cover = await makeCover([plan.name, plan.genre, '海报']);
      pid = ok(await supabase.from('projects').insert({ name: plan.name.trim() || '未命名', genre: plan.genre.trim(), synopsis: script.content.slice(0, 500), cover_url: cover }).select().single()).id;

      // 2. 素材：AI 新建的会生成各角度图片；用现有的不改名字
      const nc = plan.characters.length;
      const items = [...plan.characters.map((x) => ({ ...x, category: 'character' })), ...plan.scenes.map((x) => ({ ...x, category: 'scene' }))];
      const news = items.filter((x) => x.mode === 'new');
      let created = [];
      if (news.length) {
        const imgs = await Promise.all(news.map((x) => generateAngles({ category: x.category, name: x.name, description: '', model: m.name, quality: ql })));
        created = ok(await supabase.from('assets').insert(news.map((x, i) => ({ category: x.category, name: x.name.trim(), prompt: '', images: imgs[i] }))).select('id'));
        created.forEach((a) => newIds.push(a.id));
      }
      let k = 0;
      const assetOf = items.map((x) => (x.mode === 'new' ? created[k++].id : x.assetId));
      ok(await supabase.from('project_assets').insert(items.map((x, i) => ({ project_id: pid, asset_id: assetOf[i], role_name: x.category === 'character' ? x.name.trim() : null }))));
      const charIds = assetOf.slice(0, nc);

      // 3. 各集：大纲和集主图
      const covers = await Promise.all(plan.episodes.map((e) => makeCover([e.title, e.synopsis, plan.genre])));
      const eps = ok(await supabase.from('episodes').insert(plan.episodes.map((e, i) => ({ project_id: pid, number: i + 1, title: e.title, synopsis: e.synopsis, cover_url: covers[i] }))).select('id,number'));

      // 4. 分镜：自动生成提示词，关联人物和场景
      const roles = plan.characters.map((x) => x.name);
      const flat = plan.episodes.flatMap((e, i) => e.shots.map((s, j) => ({ e, i, s, j })));
      const texts = await Promise.all(flat.map(({ e, s }) => suggestPrompt({ title: s.title, synopsis: s.content || e.synopsis, names: [...roles, e.scene].filter(Boolean) })));
      const rows = flat.map(({ e, i, s, j }, n) => {
        const si = plan.scenes.findIndex((x) => x.name === e.scene);
        return {
          project_id: pid, episode_id: eps.find((x) => x.number === i + 1).id, number: j + 1, title: s.title, duration: s.duration || 5,
          prompt_text: texts[n], asset_ids: [...charIds, ...(si >= 0 ? [assetOf[nc + si]] : [])],
        };
      });
      if (rows.length) ok(await supabase.from('storyboards').insert(rows));
    } catch (e) {
      if (pid) await supabase.from('projects').delete().eq('id', pid);
      if (newIds.length) await supabase.from('assets').delete().in('id', newIds);
      setBusy(false);
      return setMsg('创建失败：' + (e.message || e) + '（请确认已运行最新的 SQL）');
    }
    router.push(`/projects/${pid}`);
  }

  if (ready && !user) {
    return (
      <div className="card row">
        <div className="g mute">登录后才能使用。</div>
        <button className="btn p" onClick={() => requireLogin()}>登录 / 注册</button>
      </div>
    );
  }
  if (script === undefined) return <div className="empty">加载中…</div>;
  if (script === null) return <div className="empty">找不到这个剧本。<br /><Link href="/scripts" style={{ color: '#c7d2fe' }}>返回我的剧本</Link></div>;

  return (
    <>
      <div className="row">
        <Link href="/scripts" className="btn">返回我的剧本</Link>
        <h1 className="g">用剧本生成项目</h1>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>{script.title}</h3>
        <div className="mute" style={{ whiteSpace: 'pre-wrap', maxHeight: 120, overflow: 'auto' }}>{script.content}</div>
        {!plan && <button className="btn p" style={{ marginTop: 12 }} onClick={run} disabled={busy}>{busy ? '规划中…' : '开始 AI 规划'}</button>}
      </div>
      {msg && <p className="err">{msg}</p>}

      {plan && (
        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          <div className="mute"><span className="tag">演示规划</span> 现在只是按“第N场”简单拆分，不是真实 AI。确认后会一次做完：项目主图、每集主图和大纲、分镜提示词、素材。你可以先修改。</div>
          <div className="card row">
            <div className="g"><Field label="项目名称"><input style={fld} value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} /></Field></div>
            <div className="g"><Field label="题材"><input style={fld} value={plan.genre} onChange={(e) => setPlan({ ...plan, genre: e.target.value })} /></Field></div>
          </div>

          <div className="card" style={{ display: 'grid', gap: 10 }}>
            <div className="row"><h3 className="g">素材</h3>
              <button className="btn" style={sm} onClick={() => setAll('new')}>全部 AI 新建</button>
              <button className="btn" style={sm} onClick={() => setAll('existing')}>全部用现有</button>
            </div>
            <div className="row">
              <div className="g"><Field label="新建素材用的图片模型"><select style={fld} value={m.id} onChange={(e) => setModelId(e.target.value)}>{IMAGE_MODELS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></div>
              <div className="g"><Field label="质量"><select style={fld} value={ql} onChange={(e) => setQuality(e.target.value)}>{m.qualities.map((q) => <option key={q}>{q}</option>)}</select></Field></div>
            </div>
            <div className="mute">人物</div>
            {plan.characters.map((x, i) => <AssetRow key={i} x={x} isRole pool={pool.filter((a) => a.category === 'character')} onChange={(p) => setItem('characters', i, p)} onDrop={() => dropItem('characters', i)} />)}
            <div className="mute">场景</div>
            {plan.scenes.map((x, i) => <AssetRow key={i} x={x} pool={pool.filter((a) => a.category === 'scene')} onChange={(p) => setItem('scenes', i, p)} onDrop={() => dropItem('scenes', i)} />)}
          </div>

          {plan.episodes.map((e, i) => (
            <div key={i} className="card" style={{ display: 'grid', gap: 8 }}>
              <div className="row">
                <div className="g"><input style={fld} value={e.title} onChange={(ev) => setEp(i, { title: ev.target.value })} /></div>
                <button className="btn d" style={sm} onClick={() => setPlan((p) => ({ ...p, episodes: p.episodes.filter((_, k) => k !== i) }))}>删除本集</button>
              </div>
              <textarea style={{ ...fld, minHeight: 60 }} value={e.synopsis} onChange={(ev) => setEp(i, { synopsis: ev.target.value })} placeholder="这一集的大纲" />
              {e.shots.map((s, j) => (
                <div key={j} className="row">
                  <div className="g"><input style={fld} value={s.title} onChange={(ev) => setShot(i, j, { title: ev.target.value })} /></div>
                  <div className="g" style={{ flex: 3 }}><input style={fld} value={s.content} onChange={(ev) => setShot(i, j, { content: ev.target.value })} placeholder="画面内容" /></div>
                  <button className="btn d" style={sm} onClick={() => setEp(i, { shots: e.shots.filter((_, k) => k !== j) })}>删除</button>
                </div>
              ))}
            </div>
          ))}

          <div className="row">
            <button className="btn p" onClick={confirmCreate} disabled={busy || !plan.episodes.length}>{busy ? '正在创建（生成主图、素材、提示词）…' : '确认并创建项目'}</button>
            <button className="btn" onClick={run} disabled={busy}>重新规划</button>
          </div>
        </div>
      )}
    </>
  );
}
