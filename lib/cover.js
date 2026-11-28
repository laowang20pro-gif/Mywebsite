import { supabase } from './supabase';
import { IMAGE_MODELS, generateImage } from './demo';

// 生成主图。提示词由后台自动拼好，不显示给用户。
// 现在是演示占位图；接真实图片模型后，改 demo.js 里的 generateImage 即可。
export async function makeCover(parts) {
  const m = IMAGE_MODELS[0];
  const r = await generateImage({ prompt: parts.filter(Boolean).join(' '), model: m.name, quality: m.qualities[0] });
  return r.url;
}

// 上传主图到存储桶 covers（需要已运行过 covers.sql），返回公开链接
export async function uploadCoverFile(userId, key, file) {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (file.size > 5 * 1024 * 1024) throw new Error('图片不能超过 5MB');
  const ext = ((file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'jpg';
  const path = `${userId}/${key}-${Date.now()}.${ext}`;
  const up = await supabase.storage.from('covers').upload(path, file, { contentType: file.type });
  if (up.error) throw new Error('上传失败：' + up.error.message);
  return supabase.storage.from('covers').getPublicUrl(path).data.publicUrl;
}

// 打开系统的选图窗口
export function pickFile(onFile) {
  const i = document.createElement('input');
  i.type = 'file';
  i.accept = 'image/*';
  i.onchange = () => { if (i.files?.[0]) onFile(i.files[0]); };
  i.click();
}
