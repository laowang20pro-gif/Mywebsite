'use client';
import { Menu } from './Menu';

const grad = 'linear-gradient(135deg,#312e81,#0f172a)';
const fmtSec = (s) => {
  if (!s) return '';
  if (s % 60 === 0) return `${s / 60} 分钟`;
  return `${s} 秒`;
};

// 项目信息卡 + 右上角 ⋮ 菜单
export function ProjectHeader({ project, eps, shots, vers, assets, projectAssets, busy, actions }) {
  const hasVid = (s) => vers.some((v) => v.storyboard_id === s.id);
  const done = shots.filter(hasVid).length;
  const assetNames = projectAssets
    .map((r) => assets.find((a) => a.id === r.asset_id)?.name)
    .filter(Boolean);
  return (
    <div className="card" style={{ marginTop: 12, position: 'relative', display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 14 }}>
        <div style={{ width: 96, height: 96, flex: '0 0 96px', borderRadius: 10, overflow: 'hidden', background: grad, display: 'grid', placeItems: 'center', fontSize: 30, fontWeight: 700, color: '#fff' }}>
          {project.cover_url
            ? <img src={project.cover_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : (project.name || '?').slice(0, 1)}
        </div>
        <div style={{ flex: 1, minWidth: 0, paddingRight: 44, fontSize: 13, lineHeight: 1.8 }}>
          <div className="mute">{[project.genre, project.aspect, project.style].filter(Boolean).join(' · ') || '未设置'}</div>
          <div className="mute">单集时长 {project.episode_seconds ? fmtSec(project.episode_seconds) : '未设置'}</div>
          <div className="mute">{eps.length} 集 · {shots.length} 个分镜 · {done}/{shots.length} 已有视频</div>
          <div className="mute" style={{ marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            素材：{assetNames.length ? assetNames.join('、') : '未引用'}
          </div>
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
          { label: '编辑项目', onClick: actions.onEdit },
          { label: '默认参数', onClick: actions.onParams },
          { label: '批量生成整部', off: !!busy, onClick: actions.onBatch },
          { label: busy && busy.startsWith('下载') ? busy : '批量下载视频', off: !!busy, onClick: actions.onDownload },
          { label: '重新生成主图', off: !!busy, onClick: actions.onGenCover },
          { label: '上传主图', off: !!busy, onClick: actions.onUpload },
          { label: '复制项目', off: !!busy, onClick: actions.onCopy },
          { label: project.status === 'archived' ? '恢复项目' : '归档项目', onClick: actions.onArchive },
          { label: '删除项目', danger: true, onClick: actions.onDelete },
        ]} />
      </div>
    </div>
  );
}