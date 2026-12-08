# GitHub 登录中继（Cloudflare Worker）

Wink 站要支持「登录 GitHub 账号后发布」，需要一个很小的中转服务：
GitHub 的 OAuth 接口不返回 CORS 头，纯静态网页不能直接完成「授权码换 token」。
这个 Worker 做两件事，并补上 CORS 头：

- `POST /oauth/exchange`：用授权码换 access_token（站点默认走这个，用户只看得到标准 GitHub 授权页）
- `POST /device/code`、`POST /oauth/access_token`：设备码流程（保留给旧版/备用）
- `POST /presence/heartbeat`、`POST /presence/leave`、`GET /presence`：攻略页「谁正在编辑」在线状态（需要 D1 数据库）

Client Secret 只保存在 Worker 环境变量里，**不写进仓库、不发给浏览器**。Worker 不保存 token、不记录请求体。

## 第一步：创建 OAuth App

1. 打开 <https://github.com/settings/developers> → **OAuth Apps** → **New OAuth App**
2. 填写：
   - Application name：`Wink 站同步`
   - Homepage URL：`https://hutao48.github.io/petit-planet-wink/`
   - Authorization callback URL：`https://hutao48.github.io/petit-planet-wink/`（必须和站点地址完全一致）
3. 创建后记下 **Client ID**
4. 在 **Client secrets** 处点 **Generate a new client secret**，记下 **Client Secret**（只显示一次）

> Client ID 是公开信息，可以填在站点里；Client Secret 是机密，只能放在 Worker 环境变量里。

## 第二步：部署 Worker

### 方式 A：Cloudflare 控制台（不用安装工具）

1. 打开 <https://dash.cloudflare.com/> → Workers & Pages → **Create** → Worker
2. 把 [worker.js](./worker.js) 的全部内容粘贴进去，部署
3. 在 Worker 的 **Settings → Variables and Secrets** 里添加：
   - `ALLOWED_ORIGINS` = `https://hutao48.github.io,http://127.0.0.1:8899,http://localhost:8899`
   - `GITHUB_CLIENT_SECRET` = 上一步的 Client Secret（选择 Secret / 加密类型）
4. 记下 Worker 地址（例如绑定自定义域名后的 `https://wink-relay.example.com`）
5. （可选，攻略页「谁正在编辑」需要）在 **Storage & Databases → D1** 新建数据库，然后在 Worker 的 **Settings → Bindings** 添加 D1 绑定，变量名用 `PRESENCE_DB`；表结构由 Worker 在首次使用时自动创建。

> `*.workers.dev` 在部分网络会被阻断，建议像本站一样绑定一个自定义域名。

### 方式 B：wrangler（本机有 Node.js）

```bash
cd oauth-relay
npx wrangler deploy
npx wrangler secret put GITHUB_CLIENT_SECRET
```

部署后在控制台确认 `ALLOWED_ORIGINS` 已设置。

## 第三步：在站点里配置

1. 打开站点 → 工具栏「同步」→ 点「登录 GitHub」
2. 展开「高级设置（Client ID / 中继地址）」，填 **Client ID** 与 **中继地址**，保存
3. 再点「登录 GitHub」→ 在 GitHub 授权页点「授权」→ 自动回到站点并显示「已登录 @你的名字」
4. 之后「发布到仓库」直接用账号授权，不需要再填 Token

## 安全说明

- 站点只申请 `public_repo` 权限（对公开仓库写入 Contents）；如果仓库是私有的，把 `auth.js` 里的 scope 改成 `repo`。
- Token 保存在访问者自己的浏览器 localStorage 里，只用于直接调用 GitHub API；不会写进仓库。
- 中继会转发 OAuth token 响应，请只部署在你自己控制的 Cloudflare 账号下。
- 中继不保存 token；但请确认 `ALLOWED_ORIGINS` 只包含你的站点域名，避免被别的网站借用。
- 如果不想部署中继，站点仍保留「使用 Token（备用）」的入口。
