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
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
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
    if (request.method === 'GET' && url.pathname === '/presence') {
      return listPresence(env, cors);
    }
    if (request.method === 'POST' && url.pathname === '/presence/heartbeat') {
      let body = {};
      try { body = await request.json(); } catch (err) { body = {}; }
      return heartbeatPresence(env, body, cors);
    }
    if (request.method === 'POST' && url.pathname === '/presence/leave') {
      let body = {};
      try { body = await request.json(); } catch (err) { body = {}; }
      return leavePresence(env, body, cors);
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


/* ---------- 在线编辑状态（D1） ---------- */
const PRESENCE_TTL = 60 * 1000;
const PRESENCE_KEEP = 180 * 1000;

async function ensurePresenceTable(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS presence (k TEXT PRIMARY KEY, login TEXT, name TEXT, guide_id TEXT, title TEXT, action TEXT, ts INTEGER)').run();
}

function cleanEditor(row) {
  return {
    key: row.k,
    login: row.login || '',
    name: row.name || '',
    guideId: row.guide_id || '',
    title: row.title || '',
    action: row.action || '编辑',
    ts: row.ts
  };
}

async function activeEditors(db) {
  const now = Date.now();
  await db.prepare('DELETE FROM presence WHERE ts < ?').bind(now - PRESENCE_KEEP).run();
  const result = await db.prepare('SELECT * FROM presence WHERE ts > ? ORDER BY ts DESC LIMIT 20').bind(now - PRESENCE_TTL).all();
  return (result.results || []).map(cleanEditor);
}

async function listPresence(env, cors) {
  const db = env && env.PRESENCE_DB;
  if (!db) return json({ ok: false, editors: [], error: 'presence_unavailable' }, 200, cors);
  try {
    await ensurePresenceTable(db);
    return json({ ok: true, editors: await activeEditors(db) }, 200, cors);
  } catch (err) {
    return json({ ok: false, editors: [], error: String(err && err.message || err) }, 200, cors);
  }
}

async function heartbeatPresence(env, body, cors) {
  const db = env && env.PRESENCE_DB;
  if (!db) return json({ ok: false, editors: [], error: 'presence_unavailable' }, 200, cors);
  const key = String(body.key || '').slice(0, 120);
  const login = String(body.login || '').slice(0, 80);
  const name = String(body.name || '').slice(0, 80);
  const guideId = String(body.guideId || '').slice(0, 120);
  const title = String(body.title || '').slice(0, 160);
  const action = String(body.action || '编辑').slice(0, 20);
  if (!key) return json({ ok: false, error: 'missing_key' }, 400, cors);
  try {
    await ensurePresenceTable(db);
    const now = Date.now();
    await db.prepare('INSERT INTO presence (k, login, name, guide_id, title, action, ts) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET login=excluded.login, name=excluded.name, guide_id=excluded.guide_id, title=excluded.title, action=excluded.action, ts=excluded.ts').bind(key, login, name, guideId, title, action, now).run();
    return json({ ok: true, editors: await activeEditors(db) }, 200, cors);
  } catch (err) {
    return json({ ok: false, editors: [], error: String(err && err.message || err) }, 200, cors);
  }
}

async function leavePresence(env, body, cors) {
  const db = env && env.PRESENCE_DB;
  if (!db) return json({ ok: false, error: 'presence_unavailable' }, 200, cors);
  const key = String(body.key || '').slice(0, 120);
  const login = String(body.login || '').slice(0, 80);
  if (!key) return json({ ok: false, error: 'missing_key' }, 400, cors);
  try {
    await ensurePresenceTable(db);
    if (login) await db.prepare('DELETE FROM presence WHERE k = ? AND login = ?').bind(key, login).run();
    else await db.prepare('DELETE FROM presence WHERE k = ?').bind(key).run();
    return json({ ok: true, editors: await activeEditors(db) }, 200, cors);
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) }, 200, cors);
  }
}
