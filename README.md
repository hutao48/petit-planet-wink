# Wink 站 · 星布谷地

一个可以直接在浏览器里编辑文字与图片的《星布谷地》种星人小站，外加一个同样能编辑的攻略站。
纯静态、无构建；编辑内容保存在浏览器本地，登录 GitHub 账号（或改填 Token）就能把整页内容（文字 + 图片）发布回仓库，
配合 GitHub Pages 自动部署，所有访客都能看到更新后的版本。

> 本站是非官方粉丝作品，与米哈游及《星布谷地》官方无关。

线上地址：<https://hutao48.github.io/petit-planet-wink/>

## 预览

| 桌面端 | 移动端 |
| --- | --- |
| ![桌面预览](./docs/screenshots/preview-desktop.png) | ![移动端预览](./docs/screenshots/preview-mobile.png) |

小站编辑状态（文字可直接改，图片可上传）：

![编辑模式](./docs/screenshots/preview-editing.png)

攻略页与攻略编辑（支持文字、封面、配图，发布到仓库）：

![攻略页](./docs/screenshots/preview-guide.png)

![攻略编辑](./docs/screenshots/preview-guide-editing.png)

站内搜索：

![搜索](./docs/screenshots/preview-search.png)

## 页面里有什么

### 星球小站（index.html）

- **首页主视觉**：手绘 SVG 小星球 + 实时星空画布 + 缓慢轨道动画，可替换成你自己的截图
- **星球名片**：头像、昵称、星球名、简介、标签、今日天气 / 计划 / 心情，全部可编辑
- **星球相册**：多图上传、图注、灯箱大图预览、删除
- **今日足迹**：可增删的日常卡片
- **星海小抄**：公测时间、平台、玩法与付费方式的公开资料（可编辑，便于更新）
- **编辑模式**：Ctrl / Cmd + E 或点「编辑」；文字直接改，图片可上传 / 拖拽 / 粘贴
- **本地保存**：IndexedDB + localStorage 兜底，约 450ms 防抖自动保存
- **备份迁移**：导出 JSON（含图片 base64）/ 导入覆盖 / 一键恢复默认
- **同步到仓库**：登录 GitHub 后把当前整页内容发布到 `data/site.json`，触发 Pages 自动部署（也支持手动填 Token）

### 攻略站（guide.html）

**卡片列表 + 单篇详情**，每篇攻略只讲一件事：

- 14 篇独立攻略，按主题分开：入门、星球、**钓鱼、烹饪、种植、捕虫、赶海、采集**、家园、社交、外观、疑难、本站
- 列表页是卡片墙：支持中文搜索、分类筛选；每张卡片都有「阅读」和「编辑」两个入口
- **单独打开编辑**：点「编辑」会以独立链接打开这一篇（例如 `guide.html#g-fishing/edit`），只编辑当前攻略，不会影响其它篇
- **可编辑内容**：分类、标题、简介、标签、正文段落与列表项；可新增 / 删除攻略、增删段落与列表项
- **图片上传**：每篇攻略可单独上传封面图和多张配图，配图可写图注、可删除；图片自动压缩后存在浏览器本地
- **新增与删除**：列表页可「新增一篇攻略」；进入编辑后可「删除这篇」（会先确认）
- **重置**：工具栏「重置」可恢复默认攻略（会先确认）
- **发布到仓库**：登录 GitHub 后把全部攻略与图片发布到 `data/guides.json`，GitHub Pages 自动重新部署；首页搜索会读取发布后的攻略
- **深链接**：每篇攻略都有独立链接（如 `guide.html#g-fishing`），可直接分享
- **作者署名**：新攻略发布时自动从 GitHub 账号获取作者 ID 与头像（不需要手填），显示在攻略列表和正文
- **编辑权限**：只有攻略的发布者能打开编辑页，其他人只能阅读；发布时也只更新自己发布的攻略，不会改动别人的攻略
- **图片查看**：攻略封面和配图点击可打开大图查看，支持左右切换
- **自动更新**：页面每 25 秒检查一次仓库里的 `data/guides.json`（用 ETag 只做轻量检查），有更新会自动刷新；本地有未发布的修改时会先提示，不会直接覆盖
- **编辑者署名**：每篇攻略会记录最后修改的 GitHub 用户和时间，列表和文章里显示「最后编辑 @xxx」
- **谁正在编辑**：编辑中的攻略会通过 Worker 上报在线状态，其他访客能看到「现在正在编辑：@xxx 正在编辑《…》」
- **旧草稿兼容**：本地还留着旧版攻略时，打开新版会自动补齐新增的专题攻略（不覆盖你自己改过的内容）

### 全站搜索

导航栏的放大镜（或 Ctrl / Cmd + K）会同时搜索：

- 攻略页的全部文章（优先使用仓库里发布后的版本；跳转到对应文章）
- 本页的各区块（首页 / 星球名片 / 相册 / 足迹 / 星海小抄 / 结尾）
- 本站功能（编辑模式、导出、导入、同步、说明、恢复默认）

搜索结果支持 ↑ ↓ 选择、Enter 打开、Esc 关闭，关键词会高亮。

## 本地预览

字体与脚本需要通过 http(s) 访问，**不要直接双击打开 index.html**（`file://` 下字体可能被浏览器拦截）。

```bash
cd petit-planet-wink
python -m http.server 8899
# 或者 npx serve .
```

浏览器打开 <http://127.0.0.1:8899/>，攻略页在 <http://127.0.0.1:8899/guide.html>。

## 目录结构

```text
index.html                         星球小站（含默认文案，作为无 JS 兜底）
guide.html                         攻略列表 + 单篇详情 + 工具栏/同步对话框
styles.css                         设计令牌 + 组件样式 + 攻略/搜索/编辑样式
app.js                             小站状态、IndexedDB、编辑、渲染、搜索、发布
guide.js                           攻略列表/详情路由 + 单篇编辑（文字/图片）+ 备份 + 发布
auth.js                            GitHub 账号登录（Device Flow）+ 同步面板登录状态
oauth-relay/ GitHub 登录中继（Cloudflare Worker，代理 OAuth 接口绕开浏览器 CORS）
search.js                          全站共用的搜索/高亮工具
starfield.js                       攻略页星空画布（首页有自身实现）
data/guides.js                     攻略默认数据（首次打开/重置时使用）
data/guides.json                   已发布的攻略数据（发布时由客户端写入）
data/site.json                     已发布的小站数据（发布时由客户端写入）
assets/fonts/SDK_SC_Web-Regular.ttf  星布谷地网页字体（中文）
assets/img/favicon.svg             favicon
assets/img/og.png                  社交分享图 1200×630
assets/img/cursor.png              PC 端自定义鼠标指针 32×32
docs/screenshots/                  预览截图
.github/workflows/pages.yml        GitHub Pages 自动部署
.nojekyll                          GitHub Pages 关闭 Jekyll
robots.txt
```

## 数据流

```text
编辑（浏览器）
  ├─ 小站：IndexedDB「wink-station」/ 攻略：IndexedDB「wink-guides」
  ├─ localStorage 文案兜底副本
  ├─ 导出 / 导入：可迁移的 JSON 备份（含图片 base64）
  ├─ 登录：GitHub Device Flow（经 oauth-relay 中继换取 token，token 只存 localStorage）
  └─ 同步到仓库：PUT /repos/{owner}/{repo}/contents/{data/site.json | data/guides.json}
        └─ GitHub Pages 触发部署 → 所有访客加载发布后的数据文件

首页搜索：启动时读取 data/guides.json，索引发布后的攻略；本地没有草稿时攻略页也直接读取它。
```

访客第一次打开页面（本地没有草稿）时会自动读取对应数据文件，因此发布后的内容就是站点的“正式数据”。
发布覆盖顺序：后发布覆盖先发布；多人同时编辑没有自动合并。

## 登录 GitHub 并发布

站点支持两种授权方式：**登录 GitHub 账号**（推荐）或**手动填 Token**（备用）。

### 方式一：登录 GitHub 账号（一键授权）

点「登录 GitHub」会跳到 GitHub 的授权页面，点一次「授权」自动回到站点，已经登录；
不需要输入代码、不需要任何配置，发布直接用账号授权。

站点已经内置了一套可用的配置（`auth.js` 里的 `DEFAULTS`），访客完全不用管中继：

- OAuth App：**Wink 站同步**，Client ID `Ov23liSaT04y8x1ScaCj`
- 中继：Cloudflare Worker `wink-oauth-relay`，地址 `https://wink-relay.takanashiseiu.fun`
- 中继代码在 [`oauth-relay/worker.js`](./oauth-relay/worker.js)，部署步骤见 [`oauth-relay/README.md`](./oauth-relay/README.md)

> 为什么需要中继：GitHub 的 OAuth 接口不返回 CORS 头，纯静态网页无法直接完成「授权码换 token」。
> 中继只在后台做这一步，Client Secret 保存在 Worker 环境变量里（不进仓库、不进浏览器），
> 用户看到的只是标准的 GitHub 授权页面，点一次「授权」即可。

如果想换成自己的 OAuth App / 中继，按下面的步骤重新部署，并在「登录 GitHub」弹窗的「高级设置」里填新的 Client ID 与中继地址：

1. 按 [`oauth-relay/README.md`](./oauth-relay/README.md) 创建 OAuth App（回调地址填站点地址），拿到 Client ID 与 Client Secret
2. 把 `oauth-relay/worker.js` 部署到 Cloudflare Worker，设置 `ALLOWED_ORIGINS`，并用 `wrangler secret put` 或控制台设置 `GITHUB_CLIENT_SECRET`
3. 打开站点 → 工具栏「同步」→「登录 GitHub」→ 展开「高级设置」→ 填写 **Client ID** 与 **中继地址** → 保存
4. 点「登录 GitHub」→ 在 GitHub 授权页点「授权」→ 回到站点即登录成功

> Token 保存在访问者自己的浏览器 localStorage，只用于直接调用 GitHub API；中继不保存 token。
> 站点默认申请 `public_repo` 权限；仓库若为私有，把 `auth.js` 里的 scope 改为 `repo`。

### 方式二：手动填 Token（备用）

1. **准备 fine-grained token**：GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens
   - Repository access 只勾选 `petit-planet-wink`
   - Permissions → Contents → **Read and write**
2. 小站：工具栏「同步」→ 展开「使用 Token（备用）」→ 填 Token → 发布
3. 攻略页：工具栏「同步」→ 同样的仓库与 Token，路径默认 `data/guides.json` → 发布
4. 每次发布后 GitHub Pages 会自动重新部署（约 1 分钟）；「载入已发布版本」可把仓库版本拉回本地

> 两个页面共用同一个登录状态（或同一个 Token，保存在当前浏览器 localStorage），但各用各的数据文件路径与发布记录。
> Token 只用于直接调用 GitHub API，不会写进仓库或导出文件；怀疑泄露时立刻在 GitHub 撤销。

## 部署到 GitHub Pages

已内置 workflow（`.github/workflows/pages.yml`，使用支持 SHA-256 仓库的 actions/checkout@v7）：

1. 把代码 push 到 `main`；
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**（已配置）；
3. 之后每次 push `main`（包括客户端发布数据触发的提交）都会自动构建并发布。

线上地址：<https://hutao48.github.io/petit-planet-wink/>

## 自定义

- **小站默认文案**：`app.js` 顶部的 `DEFAULT_DATA`；`index.html` 里也有一份静态兜底文案。
- **攻略默认内容**：`data/guides.js`（首次打开或「恢复默认」时使用）；日常增删改在页面上完成并发布即可。
- **攻略分类**：分类来自每篇攻略的 `category` 字段，列表页的分类标签会自动去重生成。
- **配色 / 字号 / 间距**：`styles.css` 顶部 `:root` 的设计令牌，改令牌即可整体换肤。
- **字体**：替换 `assets/fonts/SDK_SC_Web-Regular.ttf` 并同步 `@font-face` 的 `src`。
- **社交分享图**：替换 `assets/img/og.png`（建议 1200×630），并保持 `<meta property="og:image">` 路径一致。
- **图片尺寸**：`app.js` / `guide.js` 里压缩参数（主视觉 1600、攻略配图 1400、头像 720）可调。
- **发布文件路径**：两个同步对话框里都可以改。

## 字体与素材授权（请先确认）

- 字体为《星布谷地》网页字体（汉仪 SDK 字库，`SDK_SC_Web`），版权归汉仪 / 米哈游相关权利人。
  仓库公开或正式部署前，请自行确认授权范围；不确定时建议替换为开源中文字体
  （如思源黑体、霞鹜文楷等），只改 `@font-face` 与 `--font` 即可。
- 页面插画、图标、favicon、OG 图、预览截图均为项目自绘，随项目按 MIT 使用。
- 《星布谷地》名称、角色、游戏素材版权归 miHoYo 所有；本站为非官方粉丝作品。

## 已知限制

- 纯静态托管没有多人实时同步：多人同时编辑时，后发布的内容会覆盖先发布的（没有自动合并）。
- 发布的图片会以 base64 塞进对应的 JSON 数据文件；单次发布上限约 12MB（客户端会拦截）。
- 直接双击 `index.html`（`file://`）时不保证字体与 IndexedDB 行为，请用本地服务器。
- 搜索是纯前端关键词匹配（不分词、无拼音），适合站内小体量内容。
- 攻略内容为玩家整理，具体游戏机制请以游戏内与官方公告为准。
- 「登录 GitHub 上传」依赖一次性的中继服务部署（`oauth-relay/`）；没有配置时仍可用「使用 Token（备用）」发布。
- 如果你之前打开过旧版本，浏览器里可能保留着旧的攻略草稿；新版会在首次打开时自动补齐新增专题，也可以点工具栏「重置」恢复默认。

## License

[MIT](./LICENSE)。字体与游戏素材除外，见上文授权说明。