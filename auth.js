/* GitHub 账号登录（Device Flow）+ 同步面板状态
   说明：GitHub 的 OAuth 端点不返回 CORS 头，浏览器不能直接请求。
   本文件通过一个可选的中继服务（oauth-relay/worker.js）代理设备授权流程；
   中继只转发两个 OAuth 请求，不保存 token。未配置中继时仍可使用备用 Token。
*/
(function () {
  'use strict';

  var LS_CONFIG = 'wink:oauth-config';
  var LS_TOKEN = 'wink:github-token';
  var LS_USER = 'wink:github-user';
  var DEFAULTS = { clientId: 'Ov23liSaT04y8x1ScaCj', relayUrl: 'https://wink-relay.takanashiseiu.fun', scope: 'public_repo' };
  var activeDialog = null;
  var pollToken = 0;
  var loginPending = null;
  var loginResolve = null;
  var onChangeHandlers = [];
  var view = { state: 'idle', device: null, error: '', status: '' };

  function readConfig() {
    var config = Object.assign({}, DEFAULTS);
    try {
      var raw = localStorage.getItem(LS_CONFIG);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          if (saved.clientId) config.clientId = String(saved.clientId);
          if (saved.relayUrl) config.relayUrl = String(saved.relayUrl);
          if (saved.scope) config.scope = String(saved.scope);
        }
      }
    } catch (err) { /* ignore */ }
    return config;
  }
  function saveConfig(config) {
    try { localStorage.setItem(LS_CONFIG, JSON.stringify({ clientId: config.clientId, relayUrl: config.relayUrl, scope: config.scope || DEFAULTS.scope })); } catch (err) { /* ignore */ }
  }
  function getToken() {
    try { return localStorage.getItem(LS_TOKEN) || ''; } catch (err) { return ''; }
  }
  function setToken(token) {
    try { if (token) localStorage.setItem(LS_TOKEN, token); else localStorage.removeItem(LS_TOKEN); } catch (err) { /* ignore */ }
  }
  function getUser() {
    try {
      var raw = localStorage.getItem(LS_USER);
      if (!raw) return null;
      var user = JSON.parse(raw);
      return user && user.login ? user : null;
    } catch (err) { return null; }
  }
  function setUser(user) {
    try { if (user) localStorage.setItem(LS_USER, JSON.stringify(user)); else localStorage.removeItem(LS_USER); } catch (err) { /* ignore */ }
  }
  function notify() {
    var user = getUser();
    var token = getToken();
    onChangeHandlers.forEach(function (handler) {
      try { handler({ loggedIn: Boolean(token), user: user }); } catch (err) { /* ignore */ }
    });
  }
  function onChange(handler) {
    if (typeof handler === 'function') onChangeHandlers.push(handler);
    return function () {
      var index = onChangeHandlers.indexOf(handler);
      if (index !== -1) onChangeHandlers.splice(index, 1);
    };
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function toast(message, duration) {
    var region = document.getElementById('toast-region');
    if (!region) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    region.appendChild(el);
    window.setTimeout(function () {
      el.classList.add('is-leaving');
      window.setTimeout(function () { el.remove(); }, 320);
    }, duration || 3800);
  }
  function sleep(ms) { return new Promise(function (resolve) { window.setTimeout(resolve, ms); }); }

  function apiUrl(path) {
    var relay = readConfig().relayUrl.replace(/\/+$/, '');
    return relay + path;
  }
  function postRelay(path, payload) {
    return fetch(apiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) {
          var message = data && (data.error_description || data.error || data.message);
          throw new Error(message ? String(message) : ('HTTP ' + response.status));
        }
        return data;
      });
    });
  }
  function fetchGitHubUser(token) {
    return fetch('https://api.github.com/user', {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      cache: 'no-store'
    }).then(function (response) {
      if (!response.ok) return null;
      return response.json().then(function (data) {
        return { login: data.login, name: data.name || '', avatar: data.avatar_url || '' };
      });
    }).catch(function () { return null; });
  }
  function refreshUser() {
    var token = getToken();
    if (!token) { setUser(null); notify(); return Promise.resolve(null); }
    return fetchGitHubUser(token).then(function (user) {
      if (user) {
        setUser(user);
        notify();
        return user;
      }
      setToken('');
      setUser(null);
      notify();
      return null;
    });
  }

  /* ---------- 对话框 ---------- */
  function ensureDialog() {
    if (activeDialog) return activeDialog;
    var dialog = document.createElement('dialog');
    dialog.className = 'dialog dialog--auth';
    dialog.id = 'wink-auth';
    dialog.setAttribute('aria-labelledby', 'wink-auth-title');
    dialog.innerHTML = '<div class="dialog-head">' +
      '<h2 class="heading-6" id="wink-auth-title">登录 GitHub</h2>' +
      '<button type="button" class="icon-btn" data-auth-action="close" aria-label="关闭登录窗口">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-x"></use></svg>' +
      '</button>' +
    '</div>' +
    '<div class="dialog-body" id="wink-auth-body"></div>';
    document.body.appendChild(dialog);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) closeDialog();
    });
    dialog.addEventListener('cancel', function () { cancelLogin(); });
    activeDialog = dialog;
    return dialog;
  }
  function closeDialog() {
    cancelLogin();
    if (activeDialog && activeDialog.open) activeDialog.close();
  }
  function setBody(html) {
    var dialog = ensureDialog();
    var body = dialog.querySelector('#wink-auth-body');
    if (body) body.innerHTML = html;
    if (!dialog.open) dialog.showModal();
  }

  function configFields(config) {
    return '<div class="form-grid auth-config">' +
      '<label class="field field--wide"><span class="caption-4">OAuth App Client ID</span>' +
        '<input class="text-input" id="wink-auth-client" type="text" autocomplete="off" spellcheck="false" placeholder="Iv1.xxxxxxxxxxxx" value="' + escapeHtml(config.clientId) + '" />' +
      '</label>' +
      '<label class="field field--wide"><span class="caption-4">中继服务地址</span>' +
        '<input class="text-input" id="wink-auth-relay" type="text" autocomplete="off" spellcheck="false" placeholder="https://wink-oauth-relay.xxx.workers.dev" value="' + escapeHtml(config.relayUrl) + '" />' +
      '</label>' +
      '<div class="field--wide auth-config-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" data-auth-action="save-config">保存登录配置</button>' +
        '<a class="link-btn" href="https://github.com/hutao48/petit-planet-wink/blob/main/oauth-relay/README.md" target="_blank" rel="noopener noreferrer">查看部署说明</a>' +
      '</div>' +
    '</div>';
  }

  function renderLoggedIn() {
    var user = getUser();
    var config = readConfig();
    if (!user) { renderLoggedOut(); return; }
    setBody(
      '<div class="auth-user">' +
        (user.avatar ? '<img class="auth-avatar" src="' + escapeHtml(user.avatar) + '" alt="GitHub 头像" width="48" height="48" />' : '') +
        '<div class="auth-user-info"><p class="title-2">@' + escapeHtml(user.login) + '</p>' +
        '<p class="caption-2">已登录 GitHub，发布时使用账号授权，不需要手动填 Token。</p></div>' +
      '</div>' +
      '<div class="auth-actions">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-auth-action="logout">退出登录</button>' +
        '<button type="button" class="btn btn-primary btn-sm" data-auth-action="close">完成</button>' +
      '</div>' +
      '<details class="auth-config-details"><summary class="caption-2">登录配置（Client ID / 中继地址）</summary>' + configFields(config) + '</details>'
    );
  }
  function renderLoggedOut() {
    var config = readConfig();
    var configured = Boolean(config.clientId && config.relayUrl);
    if (!configured) {
      setBody(
        '<p class="body-6">用 GitHub 账号授权后即可发布，不再需要手动输入 Token。第一次使用需要先准备一个 OAuth App 和一个很小的工作流中继（因为 GitHub 的 OAuth 接口不允许浏览器直接跨域访问）。</p>' +
        '<ol class="auth-steps body-6">' +
          '<li>在 GitHub 创建一个 OAuth App，勾选 <strong>Enable Device Flow</strong>，拿到 Client ID。</li>' +
          '<li>按说明部署一次 <code>oauth-relay/worker.js</code>（Cloudflare Worker，免费额度足够）。</li>' +
          '<li>把 Client ID 和中继地址填到下面，保存后就可以登录了。</li>' +
        '</ol>' +
        configFields(config) +
        '<p class="caption-2 auth-error">' + (view.error ? escapeHtml(view.error) : '') + '</p>'
      );
      return;
    }
    setBody(
      '<p class="body-6">点击下方按钮，会得到一个临时代码；在 GitHub 打开验证页面输入代码即可完成登录。授权结束后本页会自动继续。</p>' +
      '<div class="auth-actions">' +
        '<button type="button" class="btn btn-primary btn-md" data-auth-action="login">登录 GitHub</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-auth-action="close">取消</button>' +
      '</div>' +
      '<details class="auth-config-details"><summary class="caption-2">登录配置（Client ID / 中继地址）</summary>' + configFields(config) + '</details>' +
      '<p class="caption-2 auth-error">' + (view.error ? escapeHtml(view.error) : '') + '</p>'
    );
  }
  function renderDeviceCode() {
    var device = view.device;
    if (!device) { renderLoggedOut(); return; }
    setBody(
      '<p class="body-6">请在 GitHub 的验证页面输入下面的代码，并授权给这个站点：</p>' +
      '<div class="auth-code-row">' +
        '<code class="auth-code">' + escapeHtml(device.user_code || '') + '</code>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-auth-action="copy-code">复制代码</button>' +
      '</div>' +
      '<p class="body-6"><a class="link-btn" href="' + escapeHtml(device.verification_uri || 'https://github.com/login/device') + '" target="_blank" rel="noopener noreferrer">打开 GitHub 验证页面</a>（已尝试自动打开）</p>' +
      '<p class="caption-2 auth-status" aria-live="polite">' + escapeHtml(view.status || '等待你在 GitHub 完成授权…') + '</p>' +
      '<div class="auth-actions"><button type="button" class="btn btn-ghost btn-sm" data-auth-action="close">取消登录</button></div>'
    );
  }

  function readConfigFields() {
    var clientEl = activeDialog ? activeDialog.querySelector('#wink-auth-client') : null;
    var relayEl = activeDialog ? activeDialog.querySelector('#wink-auth-relay') : null;
    return {
      clientId: clientEl ? clientEl.value.trim() : '',
      relayUrl: relayEl ? relayEl.value.trim().replace(/\/+$/, '') : '',
      scope: DEFAULTS.scope
    };
  }
  function saveConfigFromUI() {
    var config = readConfigFields();
    if (!/^[A-Za-z0-9._-]+$/.test(config.clientId)) { view.error = 'Client ID 看起来不正确。'; renderIfIdle(); return; }
    if (!/^https?:\/\//i.test(config.relayUrl)) { view.error = '中继服务地址需要以 https:// 或 http:// 开头。'; renderIfIdle(); return; }
    saveConfig(config);
    view.error = '';
    toast('登录配置已保存，继续登录…');
    startLogin();
  }

  function renderIfIdle() {
    if (view.state === 'waiting') renderDeviceCode();
    else if (getToken() && getUser()) renderLoggedIn();
    else renderLoggedOut();
  }

  function cancelLogin() {
    if (pollToken) { window.clearTimeout(pollToken); pollToken = 0; }
    if (view.state === 'waiting') {
      view.state = 'idle';
      if (loginPending) {
        var resolve = loginPending;
        loginPending = null;
        resolve('');
      }
    }
  }

  function startLogin() {
    var config = readConfig();
    if (!config.clientId || !config.relayUrl) { renderLoggedOut(); return; }
    view.state = 'starting';
    view.error = '';
    setBody('<p class="body-6">正在向 GitHub 申请登录代码…</p>');
    postRelay('/device/code', { client_id: config.clientId, scope: config.scope })
      .then(function (data) {
        if (!data || !data.device_code || !data.user_code) throw new Error('中继返回的数据不完整，请检查中继地址。');
        view.state = 'waiting';
        view.device = data;
        view.status = '等待你在 GitHub 完成授权…';
        view.interval = Math.max(5, Number(data.interval) || 5) * 1000;
        view.expiresAt = Date.now() + (Number(data.expires_in) || 900) * 1000;
        renderDeviceCode();
        try { window.open(data.verification_uri, '_blank', 'noopener'); } catch (err) { /* ignore */ }
        pollLogin(config, data);
      })
      .catch(function (err) {
        view.state = 'idle';
        view.error = '申请登录失败：' + (err && err.message ? err.message : '未知错误');
        renderLoggedOut();
      });
  }
  function pollLogin(config, device) {
    if (view.state !== 'waiting') return;
    if (Date.now() > view.expiresAt) {
      view.state = 'idle';
      view.error = '登录代码已过期，请重新开始。';
      renderLoggedOut();
      if (loginPending) { var expiredResolver = loginPending; loginPending = null; expiredResolver(''); }
      return;
    }
    pollToken = window.setTimeout(function () {
      if (view.state !== 'waiting') return;
      postRelay('/oauth/access_token', { client_id: config.clientId, device_code: device.device_code })
        .then(function (data) {
          if (data.access_token) {
            setToken(data.access_token);
            view.state = 'idle';
            view.device = null;
            return fetchGitHubUser(data.access_token).then(function (user) {
              if (user) setUser(user);
              notify();
              toast('已登录 GitHub' + (user ? '：@' + user.login : ''));
              if (loginPending) {
                var resolve = loginPending;
                loginPending = null;
                closeDialog();
                resolve(data.access_token);
              } else {
                renderLoggedIn();
              }
            });
          }
          if (data.error === 'authorization_pending') { pollLogin(config, device); return; }
          if (data.error === 'slow_down') { view.interval += 5000; pollLogin(config, device); return; }
          if (data.error === 'expired_token') throw new Error('登录代码已过期，请重新开始。');
          if (data.error === 'access_denied') throw new Error('你取消了 GitHub 授权。');
          throw new Error(data.error_description || data.error || '登录失败');
        })
        .catch(function (err) {
          view.state = 'idle';
          view.error = '登录失败：' + (err && err.message ? err.message : '未知错误');
          renderLoggedOut();
          if (loginPending) { var failResolver = loginPending; loginPending = null; failResolver(''); }
        });
    }, view.interval || 5000);
  }

  function openAndWait() {
    return new Promise(function (resolve) {
      loginPending = resolve;
      open();
    });
  }
  function ensureLogin() {
    var token = getToken();
    if (!token) return openAndWait();
    if (getUser()) return Promise.resolve(token);
    return fetchGitHubUser(token).then(function (user) {
      if (user) {
        setUser(user);
        notify();
        return token;
      }
      setToken('');
      setUser(null);
      notify();
      return openAndWait();
    });
  }
  function open() {
    view.error = '';
    view.state = 'idle';
    ensureDialog();
    if (getToken() && getUser()) renderLoggedIn();
    else renderLoggedOut();
  }
  function logout() {
    cancelLogin();
    setToken('');
    setUser(null);
    notify();
    toast('已退出 GitHub 登录');
    if (activeDialog && activeDialog.open) renderLoggedOut();
  }

  document.addEventListener('click', function (event) {
    var target = event.target instanceof Element ? event.target.closest('[data-auth-action]') : null;
    if (!target) return;
    var action = target.getAttribute('data-auth-action');
    if (action === 'close') { closeDialog(); return; }
    if (action === 'login') { startLogin(); return; }
    if (action === 'save-config') { saveConfigFromUI(); return; }
    if (action === 'logout') { logout(); return; }
    if (action === 'copy-code') {
      var code = view.device && view.device.user_code ? view.device.user_code : '';
      if (!code) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(function () { toast('代码已复制'); }).catch(function () { toast('复制失败，请手动选中'); });
      } else {
        toast('代码：' + code);
      }
    }
  });

  window.WinkAuth = {
    getToken: getToken,
    getUser: getUser,
    isLoggedIn: function () { return Boolean(getToken()); },
    ensureLogin: ensureLogin,
    open: open,
    logout: logout,
    onChange: onChange,
    refreshUser: refreshUser,
    getConfig: readConfig
  };

  if (getToken()) refreshUser();
})();
