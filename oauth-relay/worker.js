/**
 * Wink 站 GitHub OAuth 中转（Cloudflare Worker）
 * 让纯静态站点能完成 GitHub OAuth：浏览器直连 GitHub 的 OAuth 接口会被 CORS 拦截，
 * 由这个 Worker 代为完成授权码换 token（client_secret 只保存在 Worker 环境变量里）。
 * 不保存 token、不记录请求体。
 *
 * 路由：
 *   POST /oauth/exchange       -> 用授权码换 access_token（推荐，浏览器走标准 OAuth 跳转）
 *   POST /device/code          -> 设备码（备用）
 *   POST /oauth/access_token   -> 设备码换 token（备用）
 *
 * 环境变量：
 *   ALLOWED_ORIGINS      允许的站点来源，逗号分隔，例如 https://hutao48.github.io
 *   GITHUB_CLIENT_SECRET OAuth App 的 Client Secret（secret_text）
 */
const GITHUB = 'https://github.com';
const DEVICE_CODE_PATH = '/login/device/code';
const TOKEN_PATH = '/login/oauth/access_token';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const configured = String((env && env.ALLOWED_ORIGINS) || '*')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const allowOrigin = configured.includes('*')
      ? '*'
      : (configured.includes(origin) ? origin : '');
    const cors = {
      'Access-Control-Allow-Origin': allowOrigin || 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method === 'GET' && url.pathname === '/') {
      return json({ ok: true, service: 'wink-oauth-relay' }, 200, cors);
    }
    if (request.method !== 'POST') {
      return json({ error: 'method_not_allowed' }, 405, cors);
    }
    if (!allowOrigin) {
      return json({ error: 'origin_not_allowed', error_description: '当前来源不在 ALLOWED_ORIGINS 中' }, 403, cors);
    }

    let body = {};
    try { body = await request.json(); } catch (err) { body = {}; }
    const clientId = String(body.client_id || (env && env.GITHUB_CLIENT_ID) || '');
    if (!clientId) {
      return json({ error: 'missing_client_id', error_description: '缺少 client_id' }, 400, cors);
    }

    if (url.pathname === '/device/code') {
      const params = new URLSearchParams({ client_id: clientId });
      if (body.scope) params.set('scope', String(body.scope));
      return forward(DEVICE_CODE_PATH, params, cors);
    }
    if (url.pathname === '/oauth/access_token') {
      const params = new URLSearchParams({
        client_id: clientId,
        device_code: String(body.device_code || ''),
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
      });
      return forward(TOKEN_PATH, params, cors);
    }
    if (url.pathname === '/oauth/exchange') {
      const secret = String((env && env.GITHUB_CLIENT_SECRET) || '');
      const code = String(body.code || '');
      const redirectUri = String(body.redirect_uri || '');
      if (!secret) {
        return json({ error: 'missing_client_secret', error_description: 'Worker 未配置 GITHUB_CLIENT_SECRET' }, 500, cors);
      }
      if (!code || !redirectUri) {
        return json({ error: 'missing_params', error_description: '缺少 code 或 redirect_uri' }, 400, cors);
      }
      const redirectAllowed = configured.includes('*') || configured.some((item) => redirectUri.indexOf(item) === 0);
      if (!redirectAllowed) {
        return json({ error: 'redirect_not_allowed', error_description: 'redirect_uri 不在允许的站点中' }, 403, cors);
      }
      const params = new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        code,
        redirect_uri: redirectUri
      });
      return forward(TOKEN_PATH, params, cors);
    }
    return json({ error: 'not_found' }, 404, cors);
  }
};

async function forward(path, params, cors) {
  const upstream = await fetch(GITHUB + path, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'wink-oauth-relay'
    },
    body: params
  });
  const text = await upstream.text();
  const headers = Object.assign({}, cors, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  return new Response(text, { status: upstream.status, headers });
}

function json(payload, status, cors) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: Object.assign({}, cors, { 'Content-Type': 'application/json; charset=utf-8' })
  });
}
