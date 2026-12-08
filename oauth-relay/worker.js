/**
 * Wink 站 GitHub OAuth 中转（Cloudflare Worker）
 * 只转发两个 GitHub Device Flow 请求，并补充浏览器需要的 CORS 头。
 * 不保存 token、不记录请求体。部署时请设置 ALLOWED_ORIGINS 环境变量。
 *
 * 路由：
 *   POST /device/code          -> https://github.com/login/device/code
 *   POST /oauth/access_token   -> https://github.com/login/oauth/access_token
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
