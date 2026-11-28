export const VIDEO_STYLES = [
  '卡通', '3D动画', '日系动漫', '写实', '电影感', '国风古风', '水墨', '赛博朋克',
  '复古胶片', '黑白', '美漫', '像素', '油画', '纪录片', '恐怖暗黑', '治愈清新',
];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const RE = new RegExp(`，(${VIDEO_STYLES.join('|')})风格。?$`);

// 把所选风格写进提示词末尾（换风格时会替换掉旧的）
export const withStyle = (t, s) => {
  const base = (t || '').replace(RE, '');
  return s ? `${base.replace(/[。.]$/, '')}，${s}风格。` : base;
};

// 演示：按修改意见改提示词，只是把意见接在后面，不是真的改写。以后换成真实文字模型。
export async function revisePrompt({ prompt, feedback, style, model }) {
  await wait(900);
  const base = (prompt || '').replace(RE, '').replace(/[。.]$/, '');
  return withStyle(`${base}，${feedback}。`, style);
}
