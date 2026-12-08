# GitHub 登录中继（Cloudflare Worker）

Wink 站要支持「登录 GitHub 账号后发布」，需要一个很小的中转服务：
GitHub 的 OAuth（Device Flow）接口不返回 CORS 头，浏览器不能直接请求；
这个 Worker 只做两件事——转发 GitHub 的 `/login/device/code` 与 `/login/oauth/access_token`，
并补上 CORS 头。对浏览器暴露的路由是 `/device/code` 与 `/oauth/access_token`（站点里填 Worker 根地址即可）。
它**不保存 token、不记录请求体**。

## 第一步：创建 OAuth App（拿到 Client ID）

1. 打开 <https://github.com/settings/developers> → **OAuth Apps** → **New OAuth App**
2. 填写：
   - Application name：`Wink 站同步`
   - Homepage URL：`https://hutao48.github.io/petit-planet-wink/`
   - Authorization callback URL：`https://hutao48.github.io/petit-planet-wink/`（Device Flow 用不到，但创建时必填）
3. 创建后在设置页勾选 **Enable Device Flow**
4. 记下 **Client ID**（形如 `Iv1.xxxxxxxxxxxxxxxx`）

> Client ID 是公开信息，可以填在站点里；**不要**把 Client Secret 放进前端。

## 第二步：部署 Worker

### 方式 A：Cloudflare 控制台（不用安装工具）

1. 打开 <https://dash.cloudflare.com/> → Workers & Pages → **Create** → Worker
2. 把 [worker.js](./worker.js) 的全部内容粘贴进去，部署
3. 在 Worker 的 **Settings → Variables** 里添加：
   - `ALLOWED_ORIGINS` = `https://hutao48.github.io,http://127.0.0.1:8899,http://localhost:8899`
4. 记下 Worker 地址，形如 `https://wink-oauth-relay.<你的子域>.workers.dev`

### 方式 B：wrangler（本机有 Node.js）

```bash
cd oauth-relay
npx wrangler deploy
```

部署后同样在控制台确认 `ALLOWED_ORIGINS` 已设置。

## 第三步：在站点里配置并登录

1. 打开站点 → 工具栏「同步」
2. 点「登录 GitHub」
3. 首次会要求填 **OAuth App Client ID** 与 **中继服务地址**，保存
4. 点「登录 GitHub」→ 复制页面上的代码 → 在 GitHub 的验证页面输入并授权
5. 授权完成后回到站点，会显示「已登录 @你的名字」；此后「发布到仓库」直接用账号授权，无需再填 Token

## 安全说明

- 站点只申请 `public_repo` 权限（对公开仓库写入 Contents）；如果你的仓库是私有的，需要把 `auth.js` 里的 scope 改成 `repo`。
- Token 保存在访问者自己的浏览器 localStorage 里，只用于直接调用 GitHub API；不会写进仓库。
- 中继不保存 token；但它会看到 OAuth 响应（包含 token），请只部署在你自己控制的账号下。
- 如果不想部署中继，站点仍保留「使用 Token（备用）」的入口。
