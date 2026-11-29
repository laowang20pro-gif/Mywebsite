# 短剧工坊 项目说明

AI 短剧创作网站：主页对话写剧本 → 保存到“我的剧本” → 一键生成项目（集、分镜、提示词、主图、素材）→ 给分镜生成视频。
技术：Next.js（App Router，JavaScript）部署在 Vercel，数据库、登录、存储用 Supabase，计划接 fal.ai。

**现在是演示模式**：所有 AI 生成（剧本、图片、视频、改写、提示词）都是模拟的，不花钱。接真实服务的位置见下面“替换真实接口”。

## 环境变量（只放在 Vercel，不要放进仓库）
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- 以后接真实服务再加：`FAL_KEY`、`SUPABASE_SERVICE_ROLE_KEY`（目前代码没用到）

## 文件说明

### app/
| 文件 | 作用 |
|---|---|
| `layout.js` | 根布局，引入 `globals.css`（只有 html、body） |
| `globals.css` | 全站样式：深色主题变量、按钮 `.btn`、卡片 `.card`、侧边栏、手机端抽屉菜单（宽度 ≤760px） |
| `page.js` | 首页，跳转到 `/home` |
| `login/page.js` | 独立登录页（现在主要用弹窗登录，这个页面基本不用） |

### app/(app)/ （带侧边栏的页面，括号是文件夹名的一部分）
| 文件 | 作用 |
|---|---|
| `layout.js` | 侧边栏和顶栏、登录状态、`NAV` 导航列表（主页、我的剧本、项目管理、素材库、个人中心、设置） |
| `home/page.js` | 主页：居中的对话框，点开全屏对话写剧本，下面是广告位 |
| `scripts/page.js` | 我的剧本：查看、修改、删除，按钮进入“生成项目” |
| `scripts/[id]/plan/page.js` | 剧本变项目：AI 规划、审核、素材选新建或用现有（带角色名），确认后一次创建全部 |
| `projects/page.js` | 项目列表：卡片（左主图），右上角悬浮菜单（编辑、默认参数、批量生成整部、主图、复制、归档、删除） |
| `projects/[id]/page.js` | 项目页：每一集是一张卡片 |
| `projects/[id]/episodes/[eid]/page.js` | 集页：主图、参数、大纲、分镜卡片、视频轮播、批量生成本集 |
| `assets/page.js` | 素材库：分类缩略图，点进素材看各角度图，“详情”里改提示词 |
| `settings/page.js` | 全局默认视频参数 |
| `account/page.js` | 个人中心：积分、充值套餐（支付未接入）、积分明细、改密码 |
| `admin/page.js` | 管理后台（只有 admins 表里的用户能进）：给用户调积分、管理充值套餐 |
| `[slug]/page.js` | 未开发页面的占位（路径没有专门页面时显示“开发中”） |

### lib/ （共用代码）
| 文件 | 作用 |
|---|---|
| `supabase.js` | Supabase 客户端 |
| `auth.js` | `AuthProvider`、`useAuth()`、`requireLogin(fn)`（需要登录的操作都包一层，没登录先弹窗，登录后自动继续） |
| `ui.js` | `fld`（输入框样式）、`Field`（带标签的字段）、`CATS`（素材类别） |
| `demo.js` | **演示开关和假生成**：`DEMO`、`IMAGE_MODELS`、`VIDEO_MODELS`、`generateScript/Image/Video` |
| `chat.js` | 主页用：`LLM_MODELS`、`GENRES`（题材）、`writeScript`、`reviseScript` |
| `plan.js` | `planProject`：剧本拆成项目结构（演示版按“第N场”拆） |
| `assetgen.js` | `generateAngles`：素材各角度图片（`ANGLES` 是各类别的角度） |
| `gen.js` | 视频参数三级继承 `resolve`、`RATIOS`、`suggestPrompt`、`makeVideo` |
| `promptchat.js` | `VIDEO_STYLES`（视频风格）、`withStyle`、`revisePrompt` |
| `batch.js` | 整部批量生成：`prepareBatch`、`runBatch` |
| `cover.js` | 主图：`makeCover`（生成）、`uploadCoverFile`（上传）、`pickFile` |
| `Pickers.js` | 视频参数下拉（设置页、项目默认参数用） |
| `Menu.js` | ⋮ 悬浮菜单（显示在按钮左边） |
| `Dialog.js` | 编辑窗口外壳：手机全屏、电脑居中窗口 |
| `PromptEditor.js` | 分镜编辑界面：对话改提示词，底部“视频模型”和“参数”两个选项 |
| `EpisodeEditor.js` | 集编辑界面：改集名和大纲，可手动或 AI 修改 |
| `VideoCarousel.js` | 分镜视频卡牌轮播：箭头切换、点开播放、下载、删除 |
| `Ad.js` | 广告显示：`Ad`、`Carousel`、`Ads`（主图、横幅、轮播、视频预览 4 种样式） |

## 数据库（Supabase）

### 表
- `profiles`：用户资料（注册时自动创建）
- `projects`：name、genre、synopsis、status、settings(jsonb，项目默认视频参数)、aspect、style、episode_seconds、cover_url
- `scripts`：title、prompt、content
- `assets`：category(character/scene/prop/costume/other)、name、description、prompt、images(jsonb 各角度图)
- `project_assets`：项目和素材的关联，role_name = 人物素材在本项目里的角色名（素材像演员，名字不改）
- `episodes`：number、title、synopsis（大纲）、cover_url
- `storyboards`：number、title、duration、prompt_text（提示词）、asset_ids(uuid[])、gen(jsonb，分镜单独参数)、prompt(旧字段，只读兼容)
- `video_versions`：每次生成一条，不覆盖
- `user_settings`：全局默认参数
- `credit_accounts`、`credit_transactions`、`credit_packages`、`admins`：积分、流水、套餐、管理员
- `banners`：广告
- 存储桶：`banners`（广告图片视频，仅管理员上传）、`covers`（主图，每人只能传到自己的文件夹）

所有用户数据表都开了行级权限（只能看自己的），新建表后记得给 authenticated 授权，否则会报 permission denied。

### SQL 运行顺序（都可重复运行）
`schema-fix.sql` → `scripts.sql` → `part2-all.sql` → `batch1b.sql` → `batch3.sql` → `ads.sql` → `covers.sql`，另外单独运行过：projects 加 aspect、style、episode_seconds；episodes 加 cover_url；创建 project_assets。

设管理员：在 SQL Editor 运行
`insert into public.admins (user_id) select id from auth.users where email = '你的邮箱' on conflict do nothing;`

## 约定
- **不登录也能浏览**，要保存或生成时才弹登录（`requireLogin`）。
- **视频参数三级继承**：全局（user_settings）→ 项目（projects.aspect + settings）→ 分镜（storyboards.gen），后面的覆盖前面的。模型不支持的参数自动换成该模型第一个可选项。
- **提示词自动生成**：剧本变项目时就写好；集页打开时，没有提示词的分镜也会自动补。
- **所有 ⋮ 菜单**用 `Menu.js`；**所有编辑界面**用 `Dialog.js`。
- **新增页面链接路径深度**：文件在几层文件夹里，`import` 就要写几个 `../` 回到根目录再进 `lib`（`app/(app)/projects/[id]/episodes/[eid]/page.js` 是 6 个）。
- 样式主要是行内样式加 `globals.css` 里的 `.btn`、`.card`、`.row`、`.mute`、`.tag`、`.grid` 等类。
- 每次生成视频都新建一条 `video_versions`，不覆盖旧的。批量生成默认只生成还没有视频的分镜。

## 替换真实接口（以后接真实服务只改这些）
- 视频、图片、剧本：`lib/demo.js` 里的 `generateVideo / generateImage / generateScript`（真实版要通过服务器接口调用，密钥不能放浏览器）
- 文字模型（剧本、改写、提示词、大纲）：`lib/chat.js`、`lib/promptchat.js`、`lib/gen.js` 的 `suggestPrompt`、`lib/EpisodeEditor.js` 的 `reviseOutline`、`lib/plan.js` 的 `planProject`、`lib/assetgen.js` 的 `suggestAsset`
- 模型列表：`lib/demo.js` 的 `IMAGE_MODELS`、`VIDEO_MODELS`，`lib/chat.js` 的 `LLM_MODELS`，各模型支持的比例在 `lib/gen.js` 的 `RATIOS`
- 图片现在是占位图，直接存在数据库里；接真实图片后要改成上传到 Supabase Storage，只存链接。
- 批量生成现在在浏览器里跑，关页面就停；真实版要改成服务器队列。

## 还没做的
- 广告管理后台（`banners` 表和显示已有，缺编辑页）
- 分镜引用素材显示成“角色名（演员名）”
- 真实 fal.ai、真实文字模型、真实支付；积分扣费和失败退款接进生成；防刷
- 价格规则、模型管理、订单管理、运营统计；视频下载整集和整个项目
- 已决定不做：视频剪辑和成片编辑、单独的视频生成页、任务中心

## 在新对话里让 Claude 接着改
把这个说明贴给 Claude，再贴要改的那几个文件。Claude 只会给“找到这一行，替换成这一行”，新文件才会完整给出。
