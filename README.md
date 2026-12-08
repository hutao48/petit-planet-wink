# Wink 站 · 星布谷地

一个可以直接在浏览器里编辑文字与图片的《星布谷地》种星人小站。纯静态、无后端、无构建，
打开页面点「编辑」就能改文案、换主视觉、上传相册照片，所有改动自动保存在你自己的浏览器里。

> 本站是非官方粉丝作品，与米哈游及《星布谷地》官方无关。

## 预览

| 桌面端 | 移动端 |
| --- | --- |
| ![桌面预览](./docs/screenshots/preview-desktop.png) | ![移动端预览](./docs/screenshots/preview-mobile.png) |

编辑状态（文字可直接改，图片可上传）：

![编辑模式](./docs/screenshots/preview-editing.png)

相册（上传后的效果）：

![相册](./docs/screenshots/preview-gallery.png)

## 页面里有什么

- **首页主视觉**：手绘 SVG 小星球 + 实时星空画布 + 缓慢轨道动画，可替换成你自己的截图
- **星球名片**：头像、昵称、星球名、简介、标签、今日天气 / 计划 / 心情，全部可编辑
- **星球相册**：多图上传、图注、灯箱大图预览、删除
- **今日足迹**：可增删的日常卡片
- **星海小抄**：关于游戏公测时间、平台、玩法的公开资料（可编辑，便于更新）
- **编辑模式**：Ctrl / Cmd + E 或点「编辑」；文字直接改、图片可上传/拖拽/粘贴
- **本地保存**：IndexedDB + localStorage 兜底，约 450ms 防抖自动保存
- **备份迁移**：导出 JSON（含图片 base64）/ 导入覆盖 / 一键恢复默认
- **动效降级**：尊重 `prefers-reduced-motion`，移动端 390px 无横向溢出

## 本地预览

字体与脚本需要通过 http(s) 访问，**不要直接双击打开 index.html**（`file://` 下字体可能被浏览器拦截）。

```bash
cd petit-planet-wink
python -m http.server 8899
# 或者 npx serve .
```

浏览器打开 <http://127.0.0.1:8899/>。

## 目录结构

```text
index.html                         页面结构（含默认文案，作为无 JS 兜底）
styles.css                         设计令牌 + 组件样式 + 响应式
app.js                             状态、IndexedDB、编辑、渲染、动效
404.html                           品牌化 404
assets/fonts/SDK_SC_Web-Regular.ttf  星布谷地网页字体（中文）
assets/img/favicon.svg             favicon
assets/img/og.png                  社交分享图 1200×630
.github/workflows/pages.yml        GitHub Pages 自动部署
.nojekyll                          GitHub Pages 关闭 Jekyll
robots.txt
```

## 数据存在哪里

| 位置 | 内容 |
| --- | --- |
| IndexedDB `wink-station` / `state` store，key `site` | 页面文案 JSON |
| IndexedDB `wink-station` / `images` store | 压缩后的图片 Blob（id 与文案里的 `imageId` 对应） |
| localStorage `wink:state-backup` | 文案兜底副本（不含图片） |
| 导出 JSON | 文案 + 全部图片（base64），用于换设备/换浏览器 |

所以：**清理浏览器数据、换浏览器、换设备都不会自动带走内容**，请先点「导出」做备份。

## 备份 JSON 结构

```json
{
  "app": "wink-station",
  "version": 1,
  "exportedAt": "2026-...",
  "state": { "hero": {}, "profile": {}, "gallery": {}, "notes": {}, "facts": {}, "footer": {} },
  "images": {
    "img-xxxx": { "mime": "image/webp", "width": 1600, "height": 1200, "dataUrl": "data:image/webp;base64,..." }
  }
}
```

## 部署到 GitHub Pages

已内置 workflow（`.github/workflows/pages.yml`）：

1. 把代码 push 到 `main`；
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**；
3. 之后每次 push `main` 都会自动构建并发布；
   也可以改成 **Deploy from a branch** → `main` → `/ (root)`（`.nojekyll` 已就位）。

预计访问地址：`https://hutao48.github.io/petit-planet-wink/`

## 自定义

- **默认文案**：`app.js` 顶部的 `DEFAULT_DATA`。页面首次打开、点「重置」都会用它；
  `index.html` 里也有一份相同文案作为无 JS 兜底，建议同步修改。
- **配色 / 字号 / 间距**：`styles.css` 顶部 `:root` 的设计令牌，改令牌即可整体换肤。
- **字体**：替换 `assets/fonts/SDK_SC_Web-Regular.ttf` 并同步 `@font-face` 的 `src`；
  换字体后建议检查 `--font` 回退列表。
- **社交分享图**：替换 `assets/img/og.png`（建议 1200×630），并保持 `<meta property="og:image">` 路径一致。
- **图片尺寸**：`app.js` 里 `addImages()` 的 `maxSize`（主视觉 1600、头像 720）可调。

## 字体与素材授权（请先确认）

- 字体为《星布谷地》网页字体（汉仪 SDK 字库，`SDK_SC_Web`），版权归汉仪 / 米哈游相关权利人。
  仓库公开或正式部署前，请自行确认授权范围；不确定时建议替换为开源中文字体
  （如思源黑体、霞鹜文楷等），只改 `@font-face` 与 `--font` 即可。
- 页面插画、图标、favicon、OG 图为项目自绘，随项目按 MIT 使用。
- 《星布谷地》名称、角色、游戏素材版权归 miHoYo 所有；本站为非官方粉丝作品。

## 已知限制

- 纯静态托管下没有多人同步：每个人的编辑只存在自己的浏览器里。
  如果需要“所有访客看到同一份内容 / 一起编辑”，需要接一个后端（Supabase、Cloudflare D1、Firebase 等）。
- 图片在浏览器端压缩为 WebP（失败回退 JPEG），超大原图在低内存设备上可能失败。
- 直接双击 `index.html`（`file://`）时不保证字体与 IndexedDB 行为，请用本地服务器。

## License

[MIT](./LICENSE)。字体与游戏素材除外，见上文授权说明。
