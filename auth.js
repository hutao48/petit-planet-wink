/* GitHub 账号登录（OAuth 授权码跳转流）+ 同步面板状态
   说明：GitHub 的 OAuth 接口不返回 CORS 头，浏览器不能直接请求换 token；
   因此站点通过一个可选的中继服务（oauth-relay/worker.js）完成「授权码换 token」。
   用户只需：点「登录 GitHub」→ 在 GitHub 点授权 → 自动回到站点，已经登录。
   中继地址与 Client ID 已内置默认值，通常不需要配置；可在「高级设置」里覆盖。
*/
(function () {
  'use strict';

  var LS_CONFIG = 'wink:oauth-config';
  var LS_TOKEN = 'wink:github-token';
  var LS_USER = 'wink:github-user';
  var SS_STATE = 'wink:oauth-state';
  var SS_RETURN = 'wink:oauth-return';
  var SS_JUST = 'wink:auth-just-logged-in';
  var DEFAULTS = {
    clientId: 'Ov23liSaT04y8x1ScaCj',
    relayUrl: 'https://wink-relay.takanashiseiu.fun',
    scope: 'public_repo',
    redirectUri: 'https://hutao48.github.io/petit-planet-wink/'
  };
  var activeDialog = null;
  var view = { error: '' };
  var onChangeHandlers = [];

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
          if (saved.redirectUri) config.redirectUri = String(saved.redirectUri);
        }
      }
    } catch (err) { /* ignore */ }
    return config;
  }
  function saveConfig(config) {
    try {
      localStorage.setItem(LS_CONFIG, JSON.stringify({
        clientId: config.clientId,
        relayUrl: config.relayUrl,
        scope: config.scope || DEFAULTS.scope,
        redirectUri: config.redirectUri || DEFAULTS.redirectUri
      }));
    } catch (err) { /* ignore */ }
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

  /* ---------- 登录流程（GitHub OAuth 授权码跳转） ---------- */
  function randomState() {
    try {
      var bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    } catch (err) {
      return String(Date.now()) + '-' + Math.random().toString(16).slice(2);
    }
  }
  function currentPath() {
    return window.location.pathname + window.location.search + window.location.hash;
  }
  function cleanUrl() {
    return window.location.pathname + window.location.hash;
  }
  function startRedirectLogin() {
    var config = readConfig();
    if (!config.clientId || !config.relayUrl) {
      view.error = '登录配置不完整，请在「高级设置」里填写 Client ID 与中继地址。';
      renderLoggedOut();
      return;
    }
    var state = randomState();
    try {
      sessionStorage.setItem(SS_STATE, state);
      sessionStorage.setItem(SS_RETURN, currentPath());
    } catch (err) { /* ignore */ }
    var redirectUri = config.redirectUri || DEFAULTS.redirectUri;
    var url = 'https://github.com/login/oauth/authorize' +
      '?client_id=' + encodeURIComponent(config.clientId) +
      '&redirect_uri=' + encodeURIComponent(redirectUri) +
      '&scope=' + encodeURIComponent(config.scope || DEFAULTS.scope) +
      '&state=' + encodeURIComponent(state);
    window.location.href = url;
  }
  function handleCallback(params) {
    var config = readConfig();
    var code = params.get('code');
    var state = params.get('state');
    var savedState = '';
    var returnPath = '';
    try {
      savedState = sessionStorage.getItem(SS_STATE) || '';
      returnPath = sessionStorage.getItem(SS_RETURN) || '';
    } catch (err) { /* ignore */ }
    function finish(message) {
      if (message) sessionStorage.setItem(SS_JUST, message);
      try { sessionStorage.removeItem(SS_STATE); } catch (err) { /* ignore */ }
      window.location.replace(returnPath && returnPath !== currentPath() ? returnPath : cleanUrl());
    }
    if (params.get('error')) {
      finish('已取消 GitHub 授权');
      return;
    }
    if (!code || !state || state !== savedState) {
      finish('登录状态已失效，请重新点击登录');
      return;
    }
    var redirectUri = config.redirectUri || DEFAULTS.redirectUri;
    fetch(config.relayUrl.replace(/\/+$/, '') + '/oauth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_id: config.clientId, code: code, redirect_uri: redirectUri })
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok || !data || !data.access_token) {
          var message = data && (data.error_description || data.error);
          throw new Error(message ? String(message) : ('HTTP ' + response.status));
        }
        setToken(data.access_token);
        return fetchGitHubUser(data.access_token).then(function (user) {
          if (user) setUser(user);
          notify();
          finish('已登录 GitHub' + (user ? '：@' + user.login : ''));
        });
      });
    }).catch(function (err) {
      finish('登录失败：' + (err && err.message ? err.message : '未知错误'));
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
    dialog.addEventListener('cancel', function () { closeDialog(); });
    activeDialog = dialog;
    return dialog;
  }
  function closeDialog() {
    if (activeDialog && activeDialog.open) activeDialog.close();
  }
  function setBody(html) {
    var dialog = ensureDialog();
    var body = dialog.querySelector('#wink-auth-body');
    if (body) body.innerHTML = html;
    if (!dialog.open) dialog.showModal();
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
      '<details class="auth-config-details"><summary class="caption-2">高级设置（Client ID / 中继地址）</summary>' + configFields(config) + '</details>'
    );
  }
  function renderLoggedOut() {
    var config = readConfig();
    var configured = Boolean(config.clientId && config.relayUrl);
    if (!configured) {
      setBody(
        '<p class="body-6">用 GitHub 账号授权后即可发布，不需要手动输入 Token。</p>' +
        '<ol class="auth-steps body-6">' +
          '<li>在 GitHub 创建一个 OAuth App，回调地址填站点的线上地址。</li>' +
          '<li>按说明部署 <code>oauth-relay/worker.js</code>（Cloudflare Worker），并设置 Client Secret。</li>' +
          '<li>把 Client ID 和中继地址填到下面，保存后就可以登录了。</li>' +
        '</ol>' +
        configFields(config) +
        '<p class="caption-2 auth-error">' + (view.error ? escapeHtml(view.error) : '') + '</p>'
      );
      return;
    }
    setBody(
      '<p class="body-6">点下面的按钮登录 GitHub 账号；在 GitHub 页面点一次「授权」就会自动回到这里，不需要输入任何代码。</p>' +
      '<div class="auth-actions">' +
        '<button type="button" class="btn btn-primary btn-md" data-auth-action="login">登录 GitHub</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-auth-action="close">取消</button>' +
      '</div>' +
      '<details class="auth-config-details"><summary class="caption-2">高级设置（Client ID / 中继地址）</summary>' + configFields(config) + '</details>' +
      '<p class="caption-2 auth-error">' + (view.error ? escapeHtml(view.error) : '') + '</p>'
    );
  }
  function configFields(config) {
    return '<div class="form-grid auth-config">' +
      '<label class="field field--wide"><span class="caption-4">OAuth App Client ID</span>' +
        '<input class="text-input" id="wink-auth-client" type="text" autocomplete="off" spellcheck="false" placeholder="Iv1.xxxxxxxxxxxx" value="' + escapeHtml(config.clientId) + '" />' +
      '</label>' +
      '<label class="field field--wide"><span class="caption-4">中继服务地址</span>' +
        '<input class="text-input" id="wink-auth-relay" type="text" autocomplete="off" spellcheck="false" placeholder="https://wink-relay.example.com" value="' + escapeHtml(config.relayUrl) + '" />' +
      '</label>' +
      '<div class="field--wide auth-config-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" data-auth-action="save-config">保存登录配置</button>' +
        '<a class="link-btn" href="https://github.com/hutao48/petit-planet-wink/blob/main/oauth-relay/README.md" target="_blank" rel="noopener noreferrer">查看部署说明</a>' +
      '</div>' +
    '</div>';
  }
  function readConfigFields() {
    var clientEl = activeDialog ? activeDialog.querySelector('#wink-auth-client') : null;
    var relayEl = activeDialog ? activeDialog.querySelector('#wink-auth-relay') : null;
    return {
      clientId: clientEl ? clientEl.value.trim() : '',
      relayUrl: relayEl ? relayEl.value.trim().replace(/\/+$/, '') : '',
      scope: readConfig().scope,
      redirectUri: readConfig().redirectUri
    };
  }
  function saveConfigFromUI() {
    var config = readConfigFields();
    if (!/^[A-Za-z0-9._-]+$/.test(config.clientId)) { view.error = 'Client ID 看起来不正确。'; renderLoggedOut(); return; }
    if (!/^https?:\/\//i.test(config.relayUrl)) { view.error = '中继服务地址需要以 https:// 或 http:// 开头。'; renderLoggedOut(); return; }
    saveConfig(config);
    view.error = '';
    toast('登录配置已保存');
    renderLoggedOut();
  }
  function open() {
    view.error = '';
    ensureDialog();
    if (getToken() && getUser()) renderLoggedIn();
    else renderLoggedOut();
  }
  function ensureLogin() {
    var token = getToken();
    if (!token) {
      startRedirectLogin();
      return Promise.resolve('');
    }
    if (getUser()) return Promise.resolve(token);
    return refreshUser().then(function (user) {
      if (user) return getToken();
      startRedirectLogin();
      return '';
    });
  }
  function logout() {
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
    if (action === 'login') { startRedirectLogin(); return; }
    if (action === 'save-config') { saveConfigFromUI(); return; }
    if (action === 'logout') { logout(); return; }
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

  /* 启动：先处理 OAuth 回调，再按登录状态刷新 */
  (function boot() {
    var params = new URLSearchParams(window.location.search);
    if (params.get('code') || params.get('error')) {
      handleCallback(params);
      return;
    }
    var justLoggedIn = '';
    try {
      justLoggedIn = sessionStorage.getItem(SS_JUST) || '';
      if (justLoggedIn) sessionStorage.removeItem(SS_JUST);
    } catch (err) { /* ignore */ }
    if (getToken()) {
      refreshUser().then(function () {
        if (justLoggedIn) toast(justLoggedIn);
      });
    } else if (justLoggedIn) {
      toast(justLoggedIn);
    }
  })();
})();
