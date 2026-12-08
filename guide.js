/* 攻略页：卡片列表 + 单篇详情 + 单篇编辑（文字/图片）+ 备份 + 发布到仓库 */
(function () {
  'use strict';

  var DB_NAME = 'wink-guides';
  var DB_VERSION = 1;
  var STORE_STATE = 'state';
  var STORE_IMAGES = 'images';
  var LS_BACKUP = 'wink:guides-backup';
  var LS_SETTINGS = 'wink:guides-github';
  var LS_TOKEN = 'wink:github-token';
  var LS_LAST = 'wink:guides-github-last';
  var PUBLISHED_URL = './data/guides.json';
  var SEED_KEY = 'wink:guides-seed';
  var SEED_VERSION = '2026-12-08-topics';
  var LS_PUBLISHED_AT = 'wink:guides-published-at';
  var APP_SIGNATURE = 'wink-guides';
  var APP_VERSION = 1;
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var search = window.WinkSearch;
  var guides = [];
  var images = new Map();
  var dirty = false;
  var saveTimer = 0;
  var searchTimer = 0;
  var pendingUpload = null;
  var confirmResolver = null;
  var syncBusy = false;
  var state = { view: 'list', activeId: null, editing: false, query: '', category: '全部' };
  var touched = {};
  var addedGuideIds = {};
  var publishedVersion = null;
  var latestPublished = null;
  var localClean = true;
  var dismissedVersion = '';
  var autoTimer = 0;
  var presenceKey = '';
  var presenceTimer = 0;
  var presencePoll = 0;
  var editors = [];
  var deletedGuides = {};
  var gallery = [];
  var lightboxIndex = 0;
  var publishedEtag = '';

  var els = {
    hero: document.getElementById('guide-hero'),
    catalog: document.getElementById('guide-catalog'),
    detailSection: document.getElementById('guide-detail-section'),
    list: document.getElementById('guide-list'),
    detail: document.getElementById('guide-detail'),
    empty: document.getElementById('guide-empty'),
    info: document.getElementById('search-info'),
    input: document.getElementById('guide-search'),
    clear: document.getElementById('guide-search-clear'),
    chips: document.getElementById('guide-chips'),
    reset: document.getElementById('guide-reset'),
    form: document.getElementById('guide-search-form'),
    addArticle: document.getElementById('guide-add-article'),
    saveStatus: document.getElementById('g-save-status'),
    helpDialog: document.getElementById('g-help'),
    confirmDialog: document.getElementById('g-confirm'),
    confirmTitle: document.getElementById('g-confirm-title'),
    confirmText: document.getElementById('g-confirm-text'),
    syncDialog: document.getElementById('g-sync'),
    syncRepo: document.getElementById('g-sync-repo'),
    syncBranch: document.getElementById('g-sync-branch'),
    syncPath: document.getElementById('g-sync-path'),
    syncToken: document.getElementById('g-sync-token'),
    syncStatus: document.getElementById('g-sync-status'),
    syncError: document.getElementById('g-sync-error'),
    filePicker: document.getElementById('g-file-picker'),
    importPicker: document.getElementById('g-import-picker'),
    toastRegion: document.getElementById('g-toast-region'),
    presence: document.getElementById('guide-presence'),
    updateBanner: document.getElementById('guide-update-banner'),
    updateText: document.getElementById('guide-update-text'),
    updateApply: document.getElementById('guide-update-apply'),
    updateDismiss: document.getElementById('guide-update-dismiss'),
    lightbox: document.getElementById('g-lightbox'),
    lightboxImg: document.getElementById('g-lightbox-img'),
    lightboxCaption: document.getElementById('g-lightbox-caption'),
    lightboxCount: document.getElementById('g-lightbox-count'),
    lightboxPrev: document.getElementById('g-lightbox-prev'),
    lightboxNext: document.getElementById('g-lightbox-next')
  };

  /* ---------- 小工具 ---------- */
  function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function uid(prefix) {
    return prefix + '-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 8));
  }
  function escapeHtml(text) { return search && search.escapeHtml ? search.escapeHtml(text) : String(text == null ? '' : text); }
  function highlight(text, query) { return search && search.highlight ? search.highlight(text, query) : escapeHtml(text); }
  function blocksText(blocks) {
    return (blocks || []).map(function (block) {
      return block.type === 'ul' ? (block.items || []).join(' ') : (block.text || '');
    }).join(' ');
  }
  function normalizeBlocks(blocks) {
    return (Array.isArray(blocks) ? blocks : []).map(function (block) {
      if (block && block.type === 'ul') {
        return { type: 'ul', items: (Array.isArray(block.items) ? block.items : []).map(function (item) { return String(item == null ? '' : item); }) };
      }
      return { type: 'p', text: String(block && block.text != null ? block.text : '') };
    });
  }
  function normalizeGuide(guide, index) {
    var source = guide && typeof guide === 'object' ? guide : {};
    var item = {
      id: String(source.id || 'guide-' + index),
      category: String(source.category || '攻略'),
      title: String(source.title || '未命名攻略'),
      summary: String(source.summary || ''),
      tags: Array.isArray(source.tags) ? source.tags.map(function (tag) { return String(tag); }) : [],
      coverId: source.coverId ? String(source.coverId) : null,
      images: (Array.isArray(source.images) ? source.images : []).map(function (image, imageIndex) {
        return {
          id: String(image && image.id ? image.id : 'media-' + index + '-' + imageIndex),
          imageId: image && image.imageId ? String(image.imageId) : '',
          caption: String(image && image.caption != null ? image.caption : '')
        };
      }),
      blocks: normalizeBlocks(source.blocks),
      updatedBy: source.updatedBy ? String(source.updatedBy) : '',
      updatedAt: source.updatedAt ? String(source.updatedAt) : '',
      ownerLogin: source.ownerLogin ? String(source.ownerLogin) : '',
      ownerName: source.ownerName ? String(source.ownerName) : '',
      ownerAvatar: source.ownerAvatar ? String(source.ownerAvatar) : ''
    };
    if (!item.blocks.length) item.blocks.push({ type: 'p', text: '' });
    return item;
  }
  function normalizeGuides(list) { return (Array.isArray(list) ? list : []).map(normalizeGuide); }
  function formatEditorTime(iso) {
    if (!iso) return '';
    var date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    function pad(value) { return (value < 10 ? '0' : '') + value; }
    return (date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }
  function markTouched(id) {
    if (!id) return;
    touched[id] = true;
    localClean = false;
    var guide = findGuide(id);
    var user = currentUser();
    if (guide && !guide.ownerLogin && user) stampGuideOwner(guide, user);
  }
  function currentUser() {
    var user = window.WinkAuth && window.WinkAuth.getUser ? window.WinkAuth.getUser() : null;
    if (!user || !user.login) return null;
    return { login: String(user.login), name: String(user.name || user.login), avatar: String(user.avatar || '') };
  }
  function canEditGuide(guide) {
    var user = currentUser();
    if (!guide || !user) return false;
    if (!guide.ownerLogin) return true;
    return guide.ownerLogin === user.login;
  }
  function stampGuideOwner(guide, user) {
    if (!guide || !user) return;
    guide.ownerLogin = user.login;
    guide.ownerName = user.name || user.login;
    if (user.avatar) guide.ownerAvatar = user.avatar;
  }
  function ownerAvatarHtml(guide, sizeClass) {
    var initials = guide && guide.ownerLogin ? guide.ownerLogin.slice(0, 1).toUpperCase() : '?';
    if (guide && guide.ownerAvatar) {
      return '<img class="guide-owner-avatar' + (sizeClass ? ' ' + sizeClass : '') + '" src="' + escapeHtml(guide.ownerAvatar) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'" />';
    }
    return '<span class="guide-owner-avatar is-fallback' + (sizeClass ? ' ' + sizeClass : '') + '" aria-hidden="true">' + escapeHtml(initials) + '</span>';
  }
  function ownerText(guide) {
    if (!guide || !guide.ownerLogin) return '作者未知';
    var text = '作者 @' + escapeHtml(guide.ownerLogin);
    if (guide.updatedBy && guide.updatedBy !== guide.ownerLogin) {
      text += ' · 最后编辑 @' + escapeHtml(guide.updatedBy);
    } else if (guide.updatedAt) {
      text += ' · ' + formatEditorTime(guide.updatedAt);
    }
    return text;
  }
  function guideLockNotice(guide) {
    if (!guide || !guide.ownerLogin) return '';
    if (canEditGuide(guide)) return '';
    var user = currentUser();
    if (!user) return '登录 GitHub 后，只有这篇攻略的发布者 @' + escapeHtml(guide.ownerLogin) + ' 可以编辑。';
    return '这篇攻略由 @' + escapeHtml(guide.ownerLogin) + ' 发布，只有发布者可以编辑。';
  }
  function defaultGuides() { return normalizeGuides(clone(Array.isArray(window.WINK_GUIDES) ? window.WINK_GUIDES : [])); }
  /* 本地草稿是旧版时，把新版本新增的专题攻略补进来（不覆盖用户改过的内容）。 */
  function mergeSeedGuides() {
    var flag = null;
    try { flag = localStorage.getItem(SEED_KEY); } catch (err) { flag = null; }
    if (flag === SEED_VERSION) return;
    var existing = {};
    guides.forEach(function (guide) { existing[guide.id] = true; });
    var added = 0;
    defaultGuides().forEach(function (guide) {
      if (!existing[guide.id]) { guides.push(guide); added += 1; }
    });
    try { localStorage.setItem(SEED_KEY, SEED_VERSION); } catch (err) { /* ignore */ }
    if (added) {
      queueSave();
      toast('已补充 ' + added + ' 篇新的专题攻略', 5200);
    }
  }
  function findGuide(id) {
    for (var i = 0; i < guides.length; i += 1) { if (guides[i].id === id) return guides[i]; }
    return null;
  }
  function indexOfGuide(id) {
    for (var i = 0; i < guides.length; i += 1) { if (guides[i].id === id) return i; }
    return -1;
  }

  /* ---------- IndexedDB ---------- */
  var storage = {
    db: null,
    ok: false,
    open: function () {
      var self = this;
      if (!('indexedDB' in window)) return Promise.reject(new Error('no-indexeddb'));
      return new Promise(function (resolve, reject) {
        var request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = function () {
          var db = request.result;
          if (!db.objectStoreNames.contains(STORE_STATE)) db.createObjectStore(STORE_STATE);
          if (!db.objectStoreNames.contains(STORE_IMAGES)) db.createObjectStore(STORE_IMAGES);
        };
        request.onsuccess = function () { self.db = request.result; self.ok = true; resolve(self.db); };
        request.onerror = function () { reject(request.error || new Error('indexeddb-open-failed')); };
        request.onblocked = function () { reject(new Error('indexeddb-blocked')); };
        window.setTimeout(function () { reject(new Error('indexeddb-timeout')); }, 4000);
      });
    },
    store: function (name, mode) { return this.db.transaction(name, mode).objectStore(name); },
    get: function (name, key) {
      var self = this;
      return new Promise(function (resolve, reject) {
        var request = self.store(name, 'readonly').get(key);
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
      });
    },
    put: function (name, key, value) {
      var self = this;
      return new Promise(function (resolve, reject) {
        var request = self.store(name, 'readwrite').put(value, key);
        request.onsuccess = function () { resolve(); };
        request.onerror = function () { reject(request.error); };
      });
    },
    del: function (name, key) {
      var self = this;
      return new Promise(function (resolve, reject) {
        var request = self.store(name, 'readwrite').delete(key);
        request.onsuccess = function () { resolve(); };
        request.onerror = function () { reject(request.error); };
      });
    },
    clear: function (name) {
      var self = this;
      return new Promise(function (resolve, reject) {
        var request = self.store(name, 'readwrite').clear();
        request.onsuccess = function () { resolve(); };
        request.onerror = function () { reject(request.error); };
      });
    },
    getAll: function (name) {
      var self = this;
      return new Promise(function (resolve, reject) {
        var request = self.store(name, 'readonly').getAll();
        request.onsuccess = function () { resolve(request.result || []); };
        request.onerror = function () { reject(request.error); };
      });
    }
  };

  /* ---------- 图片 ---------- */
  function registerImage(record) {
    if (!record || !record.blob) return;
    images.set(record.id, Object.assign({}, record, { url: URL.createObjectURL(record.blob) }));
  }
  function imageUrl(id) {
    var record = id ? images.get(id) : null;
    return record ? record.url : '';
  }
  function referencedImageIds() {
    var set = {};
    guides.forEach(function (guide) {
      if (guide.coverId) set[guide.coverId] = true;
      (guide.images || []).forEach(function (image) { if (image.imageId) set[image.imageId] = true; });
    });
    return set;
  }
  function disposeImage(id) {
    var record = images.get(id);
    if (!record) return;
    URL.revokeObjectURL(record.url);
    images.delete(id);
    if (storage.ok) storage.del(STORE_IMAGES, id).catch(function () {});
  }
  function removeImageIfUnused(id) {
    if (!id) return;
    if (referencedImageIds()[id]) return;
    disposeImage(id);
  }
  function loadImageElement(file) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      var url = URL.createObjectURL(file);
      image.onload = function () { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image-decode-failed')); };
      image.src = url;
    });
  }
  function prepareImage(file, maxSize) {
    var bitmapPromise = window.createImageBitmap
      ? createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return loadImageElement(file); })
      : loadImageElement(file);
    return bitmapPromise.then(function (bitmap) {
      var width0 = bitmap.width || bitmap.naturalWidth;
      var height0 = bitmap.height || bitmap.naturalHeight;
      var scale = Math.min(1, maxSize / Math.max(width0, height0));
      var width = Math.max(1, Math.round(width0 * scale));
      var height = Math.max(1, Math.round(height0 * scale));
      var canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var context = canvas.getContext('2d');
      if (!context) throw new Error('canvas-unavailable');
      context.drawImage(bitmap, 0, 0, width, height);
      if (bitmap.close) bitmap.close();
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (blob) { resolve({ blob: blob, mime: 'image/webp', width: width, height: height }); return; }
          canvas.toBlob(function (jpeg) {
            if (jpeg) resolve({ blob: jpeg, mime: 'image/jpeg', width: width, height: height });
            else reject(new Error('encode-failed'));
          }, 'image/jpeg', 0.86);
        }, 'image/webp', 0.85);
      });
    });
  }
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsDataURL(blob);
    });
  }
  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var match = /data:([^;]+)/.exec(parts[0] || '');
    var mime = match ? match[1] : 'image/png';
    var binary = atob(parts[1] || '');
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  /* ---------- 保存 ---------- */
  function setSaveStatus(text, kind) {
    if (!els.saveStatus) return;
    els.saveStatus.textContent = text;
    els.saveStatus.classList.toggle('is-saving', kind === 'saving');
    els.saveStatus.classList.toggle('is-error', kind === 'error');
  }
  function queueSave() {
    dirty = true;
    setSaveStatus('保存中…', 'saving');
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(function () { saveNow(); }, 450);
  }
  function saveNow() {
    window.clearTimeout(saveTimer);
    if (!dirty) return;
    try {
      if (storage.ok) storage.put(STORE_STATE, 'guides', guides).catch(function () {});
      try { localStorage.setItem(LS_BACKUP, JSON.stringify(guides)); } catch (err) { /* ignore */ }
      dirty = false;
      setSaveStatus('已保存 ' + new Date().toTimeString().slice(0, 5));
    } catch (err) {
      console.warn('[guide] save failed', err);
      setSaveStatus('保存失败', 'error');
      toast('保存失败：' + (err && err.message ? err.message : '浏览器拒绝了写入'));
    }
  }

  /* ---------- Toast / 对话框 ---------- */
  function toast(message, duration) {
    if (!els.toastRegion) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    els.toastRegion.appendChild(el);
    while (els.toastRegion.children.length > 2) els.toastRegion.removeChild(els.toastRegion.firstElementChild);
    window.setTimeout(function () {
      el.classList.add('is-leaving');
      window.setTimeout(function () { el.remove(); }, 320);
    }, duration || 3600);
  }
  function confirmAction(options) {
    return new Promise(function (resolve) {
      if (!els.confirmDialog) { resolve(false); return; }
      var opts = options || {};
      if (els.confirmTitle) els.confirmTitle.textContent = opts.title || '确认操作';
      if (els.confirmText) els.confirmText.textContent = opts.text || '';
      var ok = els.confirmDialog.querySelector('[data-gconfirm="ok"]');
      var cancel = els.confirmDialog.querySelector('[data-gconfirm="cancel"]');
      if (ok && opts.okText) ok.textContent = opts.okText;
      if (cancel && opts.cancelText) cancel.textContent = opts.cancelText;
      if (els.confirmDialog.open) els.confirmDialog.close();
      confirmResolver = resolve;
      els.confirmDialog.showModal();
    });
  }
  function closeDialog(dialog) { if (dialog && dialog.open) dialog.close(); }

  /* ---------- 路由 ---------- */
  function parseHash() {
    var hash = window.location.hash || '';
    if (hash.indexOf('#g-') === 0) {
      var rest = hash.slice(3);
      var edit = false;
      if (rest.slice(-5) === '/edit') { edit = true; rest = rest.slice(0, -5); }
      return { view: 'detail', id: decodeURIComponent(rest), edit: edit };
    }
    return { view: 'list', id: null, edit: false };
  }
  function applyRoute() {
    var route = parseHash();
    if (route.view === 'detail' && !findGuide(route.id)) {
      window.location.hash = '#list';
      return;
    }
    state.view = route.view;
    state.activeId = route.id;
    state.editing = route.view === 'detail' && route.edit;
    if (state.editing) {
      var routeGuide = findGuide(route.id);
      if (!routeGuide || !canEditGuide(routeGuide)) {
        state.editing = false;
        toast('只有这篇攻略的发布者可以编辑');
        window.location.hash = '#g-' + encodeURIComponent(route.id);
        return;
      }
    }
    document.body.classList.toggle('is-editing', state.editing);
    var isDetail = state.view === 'detail';
    if (els.hero) els.hero.hidden = isDetail;
    if (els.catalog) els.catalog.hidden = isDetail;
    if (els.detailSection) els.detailSection.hidden = !isDetail;
    if (isDetail) renderDetail();
    else renderCatalog();
    syncPresenceRoute();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ---------- 渲染：列表 ---------- */
  function buildSearchItems() {
    return guides.map(function (guide) {
      return {
        id: guide.id,
        category: guide.category,
        title: guide.title,
        summary: guide.summary,
        tags: guide.tags,
        text: blocksText(guide.blocks)
      };
    });
  }
  function catalogResults() {
    if (!state.query) {
      return guides
        .filter(function (guide) { return state.category === '全部' || guide.category === state.category; })
        .map(function (guide) { return { item: guide, score: 0 }; });
    }
    var found = search ? search.search(buildSearchItems(), state.query) : [];
    return found.filter(function (entry) {
      return state.category === '全部' || entry.item.category === state.category;
    }).map(function (entry) {
      return { item: findGuide(entry.item.id), score: entry.score };
    }).filter(function (entry) { return Boolean(entry.item); });
  }
  function renderChips() {
    if (!els.chips) return;
    var names = ['全部'];
    guides.forEach(function (guide) {
      if (guide.category && names.indexOf(guide.category) === -1) names.push(guide.category);
    });
    if (names.indexOf(state.category) === -1) state.category = '全部';
    els.chips.textContent = '';
    names.forEach(function (name) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (state.category === name ? ' is-active' : '');
      chip.textContent = name;
      chip.setAttribute('aria-pressed', state.category === name ? 'true' : 'false');
      chip.addEventListener('click', function () {
        state.category = name;
        renderCatalog();
      });
      els.chips.appendChild(chip);
    });
  }
  function cardHtml(guide) {
    var cover = imageUrl(guide.coverId);
    var coverInner = cover
      ? '<img src="' + cover + '" alt="' + escapeHtml(guide.title) + ' 封面" loading="lazy" />'
      : '<span class="guide-card-placeholder" aria-hidden="true">✦</span>';
    var coverClass = 'guide-card-cover' + (cover ? '' : ' is-empty');
    var tags = (guide.tags || []).slice(0, 3).map(function (tag) {
      return '<span class="guide-tag">' + escapeHtml(tag) + '</span>';
    }).join('');
    return '<article class="guide-card" data-guide-id="' + escapeHtml(guide.id) + '">' +
      '<a class="' + coverClass + '" href="#g-' + escapeHtml(guide.id) + '" tabindex="-1" aria-hidden="true">' + coverInner + '</a>' +
      '<div class="guide-card-body">' +
        '<span class="guide-category caption-3">' + escapeHtml(guide.category) + '</span>' +
        '<h2 class="heading-5 guide-card-title"><a href="#g-' + escapeHtml(guide.id) + '">' + escapeHtml(guide.title) + '</a></h2>' +
        '<p class="body-6 guide-card-summary">' + escapeHtml(guide.summary) + '</p>' +
        '<div class="guide-tags">' + tags + '</div>' +
        '<p class="caption-3 guide-card-owner">' + ownerAvatarHtml(guide) + '<span>' + ownerText(guide) + '</span></p>' +
        '<div class="guide-card-actions">' +
          '<a class="btn btn-ghost btn-sm" href="#g-' + escapeHtml(guide.id) + '">阅读</a>' +
          (canEditGuide(guide)
            ? '<a class="btn btn-outline btn-sm" href="#g-' + escapeHtml(guide.id) + '/edit">编辑</a>'
            : (guide.ownerLogin ? '<span class="caption-3 guide-card-lock">仅作者可编辑</span>' : '')) +
        '</div>' +
      '</div>' +
    '</article>';
  }
  function renderCatalog() {
    if (!els.list) return;
    var results = catalogResults();
    els.list.innerHTML = results.map(function (entry) { return cardHtml(entry.item); }).join('');
    if (els.empty) els.empty.hidden = results.length !== 0;
    if (els.info) {
      if (state.query) {
        els.info.textContent = '找到 ' + results.length + ' 篇攻略 · 关键词「' + state.query + '」' + (state.category === '全部' ? '' : ' · 分类：' + state.category);
      } else {
        els.info.textContent = '共 ' + results.length + ' 篇攻略' + (state.category === '全部' ? '' : ' · 分类：' + state.category) + '，按 Ctrl / Cmd + K 快速搜索。';
      }
    }
    if (els.clear) els.clear.hidden = !state.query;
    renderChips();
  }

  /* ---------- 渲染：详情 ---------- */
  function coverHtml(guide) {
    var url = imageUrl(guide.coverId);
    if (url) {
      var coverViewable = !state.editing;
      return '<figure class="guide-cover' + (coverViewable ? ' is-viewable' : '') + '"' + (coverViewable ? ' data-gview="cover" role="button" tabindex="0" aria-label="打开封面大图"' : '') + '>' +
        '<img src="' + url + '" alt="' + escapeHtml(guide.title) + ' 封面" loading="lazy" />' +
        (state.editing ? '<div class="guide-media-actions"><button type="button" class="chip-btn chip-btn--sm" data-gedit="upload-cover">更换封面</button><button type="button" class="chip-btn chip-btn--sm chip-btn--quiet" data-gedit="remove-cover">移除封面</button></div>' : '') +
        '</figure>';
    }
    if (!state.editing) return '';
    return '<button type="button" class="guide-upload" data-gedit="upload-cover">' +
      '<svg class="icon" aria-hidden="true"><use href="#i-image"></use></svg>上传封面</button>';
  }
  function mediaHtml(guide) {
    var list = guide.images || [];
    var html = '';
    if (list.length) {
      html += '<div class="guide-images">' + list.map(function (image) {
        var url = imageUrl(image.imageId);
        var viewable = Boolean(url) && !state.editing;
        return '<figure class="guide-figure' + (viewable ? ' is-viewable' : '') + '" data-media-id="' + escapeHtml(image.id) + '"' + (viewable ? ' data-gview="' + escapeHtml(image.id) + '" role="button" tabindex="0" aria-label="打开配图大图"' : '') + '>' +
          (url ? '<img src="' + url + '" alt="' + escapeHtml(image.caption || guide.title) + '" loading="lazy" />' : '<span class="guide-image-missing caption-2">图片缺失</span>') +
          '<figcaption class="caption-2 guide-caption" data-media="' + escapeHtml(image.id) + '"' + (state.editing ? ' contenteditable="true" spellcheck="false"' : '') + '>' + escapeHtml(image.caption) + '</figcaption>' +
          (state.editing ? '<button type="button" class="guide-image-del" data-gedit="delete-image" data-media="' + escapeHtml(image.id) + '" aria-label="删除这张配图"><svg class="icon" aria-hidden="true"><use href="#i-x"></use></svg></button>' : '') +
          '</figure>';
      }).join('') + '</div>';
    }
    if (state.editing) {
      html += '<button type="button" class="guide-upload' + (list.length ? ' guide-upload--tile' : '') + '" data-gedit="upload-images">' +
        '<svg class="icon" aria-hidden="true"><use href="#i-plus"></use></svg>添加图片</button>';
    }
    return html;
  }
  function blockHtml(guide, block, blockIndex) {
    if (block.type === 'ul') {
      var items = (block.items || []).map(function (item, itemIndex) {
        return '<li class="guide-li">' +
          '<span class="body-3" data-block="' + blockIndex + '" data-item="' + itemIndex + '"' + (state.editing ? ' contenteditable="true" spellcheck="false"' : '') + '>' + escapeHtml(item) + '</span>' +
          (state.editing ? '<button type="button" class="guide-item-del" data-gedit="delete-item" data-block="' + blockIndex + '" data-item="' + itemIndex + '" aria-label="删除这一条"><svg class="icon" aria-hidden="true"><use href="#i-x"></use></svg></button>' : '') +
          '</li>';
      }).join('');
      return '<div class="guide-block">' +
        '<ul class="guide-ul">' + items + '</ul>' +
        (state.editing ? '<div class="guide-block-actions"><button type="button" class="chip-btn chip-btn--sm" data-gedit="add-item" data-block="' + blockIndex + '">加一条</button><button type="button" class="chip-btn chip-btn--sm chip-btn--quiet" data-gedit="delete-block" data-block="' + blockIndex + '">删除这段</button></div>' : '') +
        '</div>';
    }
    return '<div class="guide-block">' +
      '<p class="body-3 guide-p"' + (state.editing ? ' contenteditable="true" spellcheck="false" data-block="' + blockIndex + '"' : '') + '>' + escapeHtml(block.text) + '</p>' +
      (state.editing ? '<div class="guide-block-actions"><button type="button" class="chip-btn chip-btn--sm chip-btn--quiet" data-gedit="delete-block" data-block="' + blockIndex + '">删除这段</button></div>' : '') +
      '</div>';
  }
  function detailHtml(guide) {
    var editing = state.editing;
    var tags = editing
      ? '<div class="guide-tags"><span class="guide-tag-edit caption-4" contenteditable="true" spellcheck="false" data-gfield="tags">' + escapeHtml((guide.tags || []).join('、')) + '</span><span class="caption-2 guide-tags-hint">用「、」或逗号分隔</span></div>'
      : '<div class="guide-tags">' + (guide.tags || []).map(function (tag) {
          return '<span class="guide-tag">' + escapeHtml(tag) + '</span>';
        }).join('') + '</div>';
    var toolbar = '<div class="guide-detail-toolbar">' +
      '<span class="caption-2 guide-edit-hint">' + (editing ? '正在编辑，改动会自动保存' : '阅读模式') + '</span>' +
      '<div class="guide-detail-actions">' +
        (editing
          ? '<button type="button" class="btn btn-primary btn-sm" data-daction="toggle-edit">完成编辑</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-daction="delete-guide">删除这篇</button>'
          : (canEditGuide(guide)
              ? '<button type="button" class="btn btn-primary btn-sm" data-daction="toggle-edit"><svg class="icon" aria-hidden="true"><use href="#i-edit"></use></svg>编辑本篇</button>'
              : '<span class="caption-3 guide-lock-hint">仅作者可编辑</span>')) +
      '</div>' +
    '</div>';
    return toolbar +
      '<article class="guide-article' + (editing ? ' is-editing' : '') + '" id="g-' + escapeHtml(guide.id) + '">' +
        '<header class="guide-article-head">' +
          '<div class="guide-meta">' +
            '<span class="guide-category caption-3"' + (editing ? ' contenteditable="true" spellcheck="false" data-gfield="category"' : '') + '>' + escapeHtml(guide.category) + '</span>' +
            '<span class="caption-3 guide-anchor">#' + escapeHtml(guide.id) + '</span>' +
          '</div>' +
          '<h1 class="heading-4"' + (editing ? ' contenteditable="true" spellcheck="false" data-gfield="title"' : '') + '>' + escapeHtml(guide.title) + '</h1>' +
          '<p class="body-3 guide-summary"' + (editing ? ' contenteditable="true" spellcheck="false" data-gfield="summary"' : '') + '>' + escapeHtml(guide.summary) + '</p>' +
          tags +
          '<div class="guide-owner">' +
            ownerAvatarHtml(guide, 'guide-owner-avatar--lg') +
            '<div class="guide-owner-info">' +
              '<p class="caption-3 guide-owner-name">' + ownerText(guide) + '</p>' +
              (!canEditGuide(guide) ? '<p class="caption-3 guide-owner-lock">' + guideLockNotice(guide) + '</p>' : '') +
            '</div>' +
          '</div>' +
          (editing ? '<div class="guide-article-actions"><button type="button" class="chip-btn chip-btn--sm" data-gedit="add-block">加一段文字</button></div>' : '') +
        '</header>' +
        coverHtml(guide) +
        mediaHtml(guide) +
        '<div class="guide-body">' + (guide.blocks || []).map(function (block, blockIndex) { return blockHtml(guide, block, blockIndex); }).join('') + '</div>' +
      '</article>';
  }
  function renderDetail() {
    var guide = findGuide(state.activeId);
    if (!guide || !els.detail) return;
    els.detail.innerHTML = detailHtml(guide);
    gallery = [];
    if (state.editing) return;
    var coverUrl = guide.coverId ? imageUrl(guide.coverId) : '';
    if (coverUrl) gallery.push({ key: 'cover', url: coverUrl, caption: guide.title + ' 封面' });
    (guide.images || []).forEach(function (image) {
      var url = image.imageId ? imageUrl(image.imageId) : '';
      if (url) gallery.push({ key: image.id, url: url, caption: image.caption || guide.title });
    });
  }

  /* ---------- 攻略图片查看 ---------- */
  function renderLightbox() {
    if (!els.lightbox || !els.lightboxImg) return;
    var item = gallery[lightboxIndex];
    if (!item) return;
    els.lightboxImg.src = item.url;
    els.lightboxImg.alt = item.caption || '攻略图片';
    if (els.lightboxCaption) els.lightboxCaption.textContent = item.caption || '';
    if (els.lightboxCount) els.lightboxCount.textContent = gallery.length > 1 ? ((lightboxIndex + 1) + ' / ' + gallery.length) : '';
    var multi = gallery.length > 1;
    if (els.lightboxPrev) els.lightboxPrev.hidden = !multi;
    if (els.lightboxNext) els.lightboxNext.hidden = !multi;
  }
  function openLightbox(key) {
    if (!gallery.length) return;
    var index = 0;
    for (var i = 0; i < gallery.length; i += 1) { if (gallery[i].key === key) { index = i; break; } }
    lightboxIndex = index;
    renderLightbox();
    if (els.lightbox && !els.lightbox.open) els.lightbox.showModal();
  }
  function moveLightbox(delta) {
    if (!gallery.length) return;
    lightboxIndex = (lightboxIndex + delta + gallery.length) % gallery.length;
    renderLightbox();
  }
  function closeLightbox() {
    if (els.lightbox && els.lightbox.open) els.lightbox.close();
  }

  /* ---------- 编辑回调 ---------- */
  function writeField(el) {
    var guide = findGuide(state.activeId);
    if (!guide) return;
    markTouched(guide.id);
    var field = el.getAttribute('data-gfield');
    if (field === 'tags') {
      guide.tags = el.innerText.split(/[、,，\n]+/).map(function (tag) { return tag.trim(); }).filter(Boolean).slice(0, 8);
      queueSave();
      return;
    }
    if (field) {
      guide[field] = el.innerText.replace(/\r/g, '');
      queueSave();
      return;
    }
    var mediaId = el.getAttribute('data-media');
    if (mediaId) {
      (guide.images || []).forEach(function (image) {
        if (image.id === mediaId) image.caption = el.innerText.replace(/\r|\n/g, ' ').slice(0, 60);
      });
      queueSave();
      return;
    }
    var blockIndex = el.getAttribute('data-block');
    if (blockIndex == null) return;
    var block = (guide.blocks || [])[Number(blockIndex)];
    if (!block) return;
    var itemIndex = el.getAttribute('data-item');
    if (itemIndex == null) {
      if (block.type === 'p') block.text = el.innerText.replace(/\r/g, '');
    } else if (block.type === 'ul') {
      block.items[Number(itemIndex)] = el.innerText.replace(/\r/g, '');
    }
    queueSave();
  }
  function normalizeField(el) {
    var text = (el.innerText || '').replace(/\r/g, '');
    if (el.getAttribute('data-gfield') === 'tags') {
      writeField(el);
      return;
    }
    text = text.replace(/\s+$/g, '');
    if (el.getAttribute('data-item') == null) text = text.replace(/\n{3,}/g, '\n\n');
    else text = text.replace(/\s*\n\s*/g, ' ');
    if (el.textContent !== text) el.textContent = text;
    writeField(el);
  }

  /* ---------- 图片上传 ---------- */
  function openImagePicker(target) {
    pendingUpload = target;
    if (!els.filePicker) return;
    els.filePicker.multiple = target.kind === 'images';
    els.filePicker.value = '';
    els.filePicker.click();
  }
  function addGuideImages(files, target) {
    var list = Array.prototype.slice.call(files || []).filter(function (file) { return file && /^image\//.test(file.type); });
    if (!list.length) { toast('请选择图片文件'); return; }
    var guide = findGuide(target.gid);
    if (!guide) return;
    var maxSize = target.kind === 'cover' ? 1800 : 1400;
    var accepted = [];
    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        return prepareImage(file, maxSize).then(function (prepared) {
          var id = uid('gimg');
          var record = { id: id, blob: prepared.blob, mime: prepared.mime, width: prepared.width, height: prepared.height, name: file.name || 'image', createdAt: Date.now() };
          if (storage.ok) {
            return storage.put(STORE_IMAGES, id, record).then(function () { registerImage(record); accepted.push(id); });
          }
          registerImage(record);
          accepted.push(id);
          return null;
        }).catch(function (err) {
          console.warn('[guide] image failed', err);
          toast('这张图片没能读取：' + (file.name || '未知文件'));
        });
      });
    });
    chain.then(function () {
      if (!accepted.length) return;
      markTouched(guide.id);
      if (target.kind === 'cover') {
        var previous = guide.coverId;
        guide.coverId = accepted[accepted.length - 1];
        if (previous) removeImageIfUnused(previous);
      } else {
        accepted.forEach(function (imageId) {
          guide.images.push({ id: uid('gmedia'), imageId: imageId, caption: '' });
        });
      }
      renderDetail();
      queueSave();
      toast(target.kind === 'cover' ? '封面已更新' : '已添加 ' + accepted.length + ' 张图片');
    });
  }

  /* ---------- 编辑结构 ---------- */
  function createGuide() {
    var user = currentUser();
    if (!user) {
      toast('请先登录 GitHub 账号，发布者 ID 和头像会自动从账号获取。');
      if (window.WinkAuth) window.WinkAuth.open();
      return;
    }
    var id = uid('guide');
    var guide = normalizeGuide({
      id: id,
      category: '攻略',
      title: '新的攻略',
      summary: '写一句简介，让读者知道这篇讲什么。',
      tags: [],
      blocks: [{ type: 'p', text: '从这里开始写。' }]
    }, guides.length);
    stampGuideOwner(guide, user);
    guides.unshift(guide);
    markTouched(guide.id);
    addedGuideIds[guide.id] = true;
    queueSave();
    window.location.hash = '#g-' + encodeURIComponent(id) + '/edit';
    window.setTimeout(function () {
      var el = els.detail ? els.detail.querySelector('[data-gfield="title"]') : null;
      if (el) focusEditable(el);
    }, 120);
    toast('已新增一篇攻略，直接改标题就行');
  }
  function deleteGuide() {
    var guide = findGuide(state.activeId);
    if (!guide) return;
    confirmAction({
      title: '删除攻略',
      text: '确定删除《' + guide.title + '》吗？这篇的文字和配图会一起移除。',
      okText: '删除'
    }).then(function (confirmed) {
      if (!confirmed) return;
      var removedImages = [guide.coverId].concat((guide.images || []).map(function (image) { return image.imageId; })).filter(Boolean);
      var index = indexOfGuide(guide.id);
      if (index !== -1) guides.splice(index, 1);
      deletedGuides[guide.id] = true;
      localClean = false;
      removedImages.forEach(removeImageIfUnused);
      saveNow();
      window.location.hash = '#list';
      toast('攻略已删除');
    });
  }
  function handleEditAction(name, el) {
    var guide = findGuide(state.activeId);
    if (!guide) return;
    markTouched(guide.id);
    var blockIndex = el.getAttribute('data-block') == null ? -1 : Number(el.getAttribute('data-block'));
    var itemIndex = el.getAttribute('data-item') == null ? -1 : Number(el.getAttribute('data-item'));
    var mediaId = el.getAttribute('data-media');
    if (name === 'add-block') {
      guide.blocks.push({ type: 'p', text: '新的一段，写点什么。' });
      renderDetail();
      queueSave();
      return;
    }
    if (name === 'delete-block') {
      guide.blocks.splice(blockIndex, 1);
      if (!guide.blocks.length) guide.blocks.push({ type: 'p', text: '' });
      renderDetail();
      queueSave();
      return;
    }
    if (name === 'add-item') {
      var block = guide.blocks[blockIndex];
      if (block && block.type === 'ul') {
        block.items.push('新的一条');
        renderDetail();
        queueSave();
      }
      return;
    }
    if (name === 'delete-item') {
      var block2 = guide.blocks[blockIndex];
      if (block2 && block2.type === 'ul') {
        block2.items.splice(itemIndex, 1);
        if (!block2.items.length) block2.items.push('新的一条');
        renderDetail();
        queueSave();
      }
      return;
    }
    if (name === 'upload-cover') { openImagePicker({ kind: 'cover', gid: guide.id }); return; }
    if (name === 'remove-cover') {
      var cover = guide.coverId;
      guide.coverId = null;
      removeImageIfUnused(cover);
      renderDetail();
      queueSave();
      toast('封面已移除');
      return;
    }
    if (name === 'upload-images') { openImagePicker({ kind: 'images', gid: guide.id }); return; }
    if (name === 'delete-image') {
      var mediaIndex = -1;
      (guide.images || []).forEach(function (image, index) { if (image.id === mediaId) mediaIndex = index; });
      if (mediaIndex !== -1) {
        var removed = guide.images.splice(mediaIndex, 1)[0];
        removeImageIfUnused(removed.imageId);
        renderDetail();
        queueSave();
      }
    }
  }
  function focusEditable(el) {
    if (!el) return;
    el.focus();
    var range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    var selection = window.getSelection();
    if (selection) { selection.removeAllRanges(); selection.addRange(range); }
  }

  /* ---------- 数据加载 ---------- */
  function readLocalBackup() {
    try {
      var raw = localStorage.getItem(LS_BACKUP);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length ? parsed : null;
    } catch (err) { return null; }
  }
  function loadSavedGuides() {
    return new Promise(function (resolve) {
      if (storage.ok) {
        storage.get(STORE_STATE, 'guides').then(function (saved) {
          if (Array.isArray(saved) && saved.length) { resolve(saved); return; }
          resolve(readLocalBackup());
        }).catch(function () { resolve(readLocalBackup()); });
      } else {
        resolve(readLocalBackup());
      }
    });
  }
  function fetchPublished() {
    return fetch(PUBLISHED_URL + '?t=' + Date.now(), { cache: 'no-store' }).then(function (response) {
      if (!response.ok) return null;
      return response.json();
    }).then(function (payload) {
      if (!payload || payload.app !== APP_SIGNATURE || !Array.isArray(payload.guides)) return null;
      return payload;
    }).catch(function () { return null; });
  }
  function hydratePublishedImages(payload) {
    var entries = Object.entries(payload.images || {});
    var chain = Promise.resolve();
    entries.forEach(function (entry) {
      var id = entry[0];
      var source = entry[1];
      if (!source || typeof source.dataUrl !== 'string') return;
      chain = chain.then(function () {
        try {
          var blob = dataUrlToBlob(source.dataUrl);
          var record = { id: id, blob: blob, mime: source.mime || blob.type, width: source.width || 0, height: source.height || 0, name: source.name || 'image', createdAt: Date.now() };
          registerImage(record);
          if (storage.ok) return storage.put(STORE_IMAGES, id, record);
        } catch (err) {
          console.warn('[guide] published image failed', id, err);
        }
        return null;
      });
    });
    return chain;
  }

  /* ---------- 导出 / 导入 / 重置 ---------- */
  function publishAttribution(user) {
    if (!user) return;
    var now = new Date().toISOString();
    Object.keys(touched).forEach(function (id) {
      var guide = findGuide(id);
      if (!guide) return;
      if (guide.ownerLogin && guide.ownerLogin !== user.login) return;
      stampGuideOwner(guide, user);
      guide.updatedBy = user.login;
      guide.updatedAt = now;
    });
  }
  function buildPayload() {
    var payload = { app: APP_SIGNATURE, version: APP_VERSION, guides: guides, images: {} };
    var referenced = referencedImageIds();
    var entries = Object.keys(referenced).map(function (id) { return [id, images.get(id)]; }).filter(function (entry) { return entry[1]; });
    var chain = Promise.resolve();
    entries.forEach(function (entry) {
      chain = chain.then(function () {
        return blobToDataUrl(entry[1].blob).then(function (dataUrl) {
          payload.images[entry[0]] = { mime: entry[1].mime, width: entry[1].width, height: entry[1].height, name: entry[1].name, dataUrl: dataUrl };
        });
      });
    });
    return chain.then(function () { return payload; });
  }
  function exportGuides() {
    buildPayload().then(function (payload) {
      payload.exportedAt = new Date().toISOString();
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var anchor = document.createElement('a');
      var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      anchor.href = url;
      anchor.download = 'wink-guides-backup-' + stamp + '.json';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      toast('攻略备份已下载。');
    }).catch(function (err) {
      console.warn('[guide] export failed', err);
      toast('导出失败：' + (err && err.message ? err.message : '未知错误'));
    });
  }
  function clearImagesAndState() {
    Array.from(images.values()).forEach(function (record) { URL.revokeObjectURL(record.url); });
    images.clear();
    if (storage.ok) {
      storage.clear(STORE_IMAGES).catch(function () {});
      storage.del(STORE_STATE, 'guides').catch(function () {});
    }
  }
  function replaceWithPayload(payload) {
    clearImagesAndState();
    return hydratePublishedImages(payload).then(function () {
      guides = normalizeGuides(payload.guides);
      queueSave();
      return loadSavedGuides();
    }).then(function () {
      if (state.view === 'detail' && !findGuide(state.activeId)) window.location.hash = '#list';
      applyRoute();
    });
  }
  function importBackup(file) {
    file.text().then(function (text) {
      var payload = JSON.parse(text);
      if (!payload || (payload.app !== APP_SIGNATURE && payload.app !== 'wink-station') || !Array.isArray(payload.guides)) {
        throw new Error('这不是攻略备份文件');
      }
      return confirmAction({ title: '导入攻略备份', text: '导入会覆盖当前浏览器里的全部攻略内容和图片，确定继续吗？', okText: '导入并覆盖' }).then(function (confirmed) {
        if (!confirmed) return null;
        return replaceWithPayload(payload).then(function () { toast('攻略备份已导入'); });
      });
    }).catch(function (err) {
      console.warn('[guide] import failed', err);
      toast('导入失败：' + (err && err.message ? err.message : '文件无法读取'));
    });
  }
  function resetGuides() {
    confirmAction({ title: '恢复默认攻略', text: '会清空你改过的攻略与上传的图片，恢复成初始示例。建议先导出备份。', okText: '恢复默认' }).then(function (confirmed) {
      if (!confirmed) return;
      clearImagesAndState();
      guides = defaultGuides();
      queueSave();
      window.location.hash = '#list';
      applyRoute();
      toast('已恢复默认攻略');
    });
  }

  /* ---------- 发布到仓库 ---------- */
  function loadSettings() {
    var settings = { repo: 'hutao48/petit-planet-wink', branch: 'main', path: 'data/guides.json', token: '' };
    try {
      var raw = localStorage.getItem(LS_SETTINGS);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && saved.repo) settings.repo = saved.repo;
        if (saved && saved.branch) settings.branch = saved.branch;
        if (saved && saved.path) settings.path = saved.path;
      }
    } catch (err) { /* ignore */ }
    try {
      var token = localStorage.getItem(LS_TOKEN);
      if (token) settings.token = token;
    } catch (err) { /* ignore */ }
    return settings;
  }
  function saveSettings(settings) {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify({ repo: settings.repo, branch: settings.branch, path: settings.path }));
      if (settings.token) localStorage.setItem(LS_TOKEN, settings.token);
    } catch (err) { /* ignore */ }
  }
  function readSyncForm() {
    return {
      repo: (els.syncRepo ? els.syncRepo.value.trim() : '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, ''),
      branch: (els.syncBranch ? els.syncBranch.value.trim() : '') || 'main',
      path: (els.syncPath ? els.syncPath.value.trim() : 'data/guides.json').replace(/^\/+/, ''),
      token: (els.syncToken ? els.syncToken.value.trim() : '') || (window.WinkAuth ? window.WinkAuth.getToken() : '')
    };
  }
  function updateSyncAuthPanel() {
    if (!els.syncDialog) return;
    var label = document.getElementById('g-sync-auth-label');
    var hint = document.getElementById('g-sync-auth-hint');
    var dot = document.getElementById('g-sync-auth-dot');
    if (!label) return;
    var auth = window.WinkAuth;
    var token = auth ? auth.getToken() : '';
    var user = auth ? auth.getUser() : null;
    if (token && user && user.login) {
      label.textContent = '已登录 GitHub：@' + user.login;
      hint.textContent = '发布攻略时会使用账号授权，不需要手动填 Token。';
    } else if (token) {
      label.textContent = '已登录 GitHub';
      hint.textContent = '发布攻略时会使用账号授权。';
    } else {
      label.textContent = '未登录 GitHub';
      hint.textContent = '登录 GitHub 账号后即可发布攻略，不需要手动填 Token。';
    }
    if (dot) dot.classList.toggle('is-online', Boolean(token));
    var login = els.syncDialog.querySelector('[data-auth-action="login"]');
    var logout = els.syncDialog.querySelector('[data-auth-action="logout"]');
    if (login) login.hidden = Boolean(token);
    if (logout) logout.hidden = !token;
  }
  function syncError(message) {
    if (!els.syncError) return;
    els.syncError.textContent = message || '';
    els.syncError.hidden = !message;
  }
  function setSyncBusy(value) {
    syncBusy = Boolean(value);
    [els.syncRepo, els.syncBranch, els.syncPath, els.syncToken].forEach(function (field) { if (field) field.disabled = syncBusy; });
    if (els.syncDialog) {
      Array.prototype.forEach.call(els.syncDialog.querySelectorAll('[data-action="sync-publish"], [data-action="sync-pull"]'), function (button) { button.disabled = syncBusy; });
      var publishButton = els.syncDialog.querySelector('[data-action="sync-publish"]');
      if (publishButton) publishButton.textContent = syncBusy ? '处理中…' : '发布到仓库';
    }
  }
  function updateSyncStatus() {
    if (!els.syncStatus) return;
    var last = null;
    try { last = JSON.parse(localStorage.getItem(LS_LAST) || 'null'); } catch (err) { last = null; }
    els.syncStatus.textContent = '';
    var line = document.createElement('p');
    line.className = 'body-6';
    if (last && last.doneAt) {
      line.textContent = '上次发布：' + new Date(last.doneAt).toLocaleString('zh-CN') + (last.sha ? ' · 提交 ' + String(last.sha).slice(0, 7) : '');
    } else {
      line.textContent = '还没有从这个浏览器发布过攻略。首次发布会创建攻略数据文件。';
    }
    els.syncStatus.appendChild(line);
    var settings = loadSettings();
    var link = document.createElement('a');
    link.className = 'link-btn';
    link.href = 'https://github.com/' + settings.repo + '/blob/' + encodeURIComponent(settings.branch) + '/' + settings.path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '在 GitHub 查看攻略数据文件';
    els.syncStatus.appendChild(link);
  }
  function openSyncDialog() {
    if (!els.syncDialog) return;
    var settings = loadSettings();
    if (els.syncRepo) els.syncRepo.value = settings.repo;
    if (els.syncBranch) els.syncBranch.value = settings.branch;
    if (els.syncPath) els.syncPath.value = settings.path;
    if (els.syncToken) els.syncToken.value = '';
    syncError('');
    setSyncBusy(false);
    updateSyncStatus();
    updateSyncAuthPanel();
    if (window.WinkAuth) {
      window.WinkAuth.refreshUser().then(updateSyncAuthPanel).catch(function () {});
    }
    if (!els.syncDialog.open) els.syncDialog.showModal();
  }
  function encodeBase64Utf8(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(binary);
  }
  function decodeBase64Utf8(b64) {
    var binary = atob(String(b64 || '').replace(/\s/g, ''));
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  async function readRepoPayload(repo, info, headers) {
    if (!info || !info.sha) return null;
    try {
      var text = '';
      if (info.content) {
        text = decodeBase64Utf8(info.content);
      } else {
        var blobRes = await fetch('https://api.github.com/repos/' + repo + '/git/blobs/' + info.sha, { headers: headers, cache: 'no-store' });
        if (!blobRes.ok) return null;
        var blob = await blobRes.json();
        if (!blob || !blob.content) return null;
        text = decodeBase64Utf8(blob.content);
      }
      return JSON.parse(text);
    } catch (err) {
      console.warn('[guide] read repo payload failed', err);
      return null;
    }
  }
  function mergeForPublish(repoPayload, built, editor) {
    var repoGuides = repoPayload && Array.isArray(repoPayload.guides) ? repoPayload.guides : [];
    var repoImages = repoPayload && repoPayload.images ? repoPayload.images : {};
    var localById = {};
    guides.forEach(function (guide) { localById[guide.id] = guide; });
    var repoById = {};
    repoGuides.forEach(function (guide) { repoById[guide.id] = guide; });
    var merged = [];
    var seen = {};
    function add(guide) {
      if (!guide || !guide.id || seen[guide.id]) return;
      seen[guide.id] = true;
      merged.push(guide);
    }
    repoGuides.forEach(function (repoGuide) {
      var localGuide = localById[repoGuide.id];
      var ownedByOther = repoGuide.ownerLogin && repoGuide.ownerLogin !== editor.login;
      if (deletedGuides[repoGuide.id] && !ownedByOther) return;
      if (ownedByOther) { add(repoGuide); return; }
      if (localGuide && (!localGuide.ownerLogin || localGuide.ownerLogin === editor.login)) {
        stampGuideOwner(localGuide, editor);
        add(localGuide);
      } else {
        add(repoGuide);
      }
    });
    guides.forEach(function (localGuide) {
      if (seen[localGuide.id] || repoById[localGuide.id]) return;
      if (localGuide.ownerLogin && localGuide.ownerLogin !== editor.login) return;
      stampGuideOwner(localGuide, editor);
      add(localGuide);
    });
    var needed = {};
    merged.forEach(function (guide) {
      if (guide.coverId) needed[guide.coverId] = true;
      (guide.images || []).forEach(function (image) { if (image.imageId) needed[image.imageId] = true; });
    });
    var images = {};
    Object.keys(needed).forEach(function (id) {
      if (built.images && built.images[id]) images[id] = built.images[id];
      else if (repoImages[id]) images[id] = repoImages[id];
    });
    return { guides: merged, images: images };
  }
  async function publishGuides() {
    if (syncBusy) return;
    var settings = readSyncForm();
    if (!/^[\w.-]+\/[\w.-]+$/.test(settings.repo)) { syncError('仓库格式应形如 owner/repo。'); return; }
    if (!settings.token) {
      if (window.WinkAuth) {
        syncError('正在跳转到 GitHub 登录，授权完成后回来再点一次「发布到仓库」。');
        var token = await window.WinkAuth.ensureLogin();
        if (!token) return;
        settings.token = token;
        updateSyncAuthPanel();
      } else {
        syncError('请先填写 GitHub Token 或登录 GitHub。');
        return;
      }
    }
    var editor = currentUser();
    if (!editor) {
      syncError('请先登录 GitHub 账号再发布：发布者 ID 和头像会自动从账号获取。');
      return;
    }
    saveSettings(settings);
    setSyncBusy(true);
    syncError('');
    try {
      publishAttribution(editor);
      var built = await buildPayload();
      var encodedPath = settings.path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
      var apiBase = 'https://api.github.com/repos/' + settings.repo + '/contents/' + encodedPath;
      var headers = {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + settings.token,
        'X-GitHub-Api-Version': '2022-11-28'
      };
      var current = await fetch(apiBase + '?ref=' + encodeURIComponent(settings.branch), { headers: headers, cache: 'no-store' });
      var sha = null;
      var repoPayload = null;
      if (current.status === 200) {
        var info = await current.json();
        sha = info.sha || null;
        repoPayload = await readRepoPayload(settings.repo, info, headers);
      } else if (current.status === 401 || current.status === 403) {
        throw new Error('Token 无效，或没有该仓库的 Contents 读写权限（HTTP ' + current.status + '）。');
      } else if (current.status >= 500) {
        throw new Error('GitHub 暂时不可用（HTTP ' + current.status + '），稍后再试。');
      }
      var merged = mergeForPublish(repoPayload, built, editor);
      var payload = {
        app: APP_SIGNATURE,
        version: APP_VERSION,
        guides: merged.guides,
        images: merged.images,
        publishedAt: new Date().toISOString(),
        publishedBy: editor.login,
        publishedByName: editor.name,
        publishedByAvatar: editor.avatar
      };
      var json = JSON.stringify(payload);
      if (json.length > 12 * 1024 * 1024) throw new Error('内容超过 12MB，先删掉一些图片再发布。');
      var body = {
        message: 'chore(guides): 更新 Wink 攻略 · ' + new Date().toISOString().slice(0, 16).replace('T', ' '),
        content: encodeBase64Utf8(json),
        branch: settings.branch
      };
      if (sha) body.sha = sha;
      var put = await fetch(apiBase, { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body) });
      var result = await put.json().catch(function () { return {}; });
      if (!put.ok) throw new Error('发布失败（HTTP ' + put.status + '）' + (result && result.message ? '：' + result.message : ''));
      var commitSha = result.commit && result.commit.sha ? result.commit.sha : '';
      try { localStorage.setItem(LS_LAST, JSON.stringify({ doneAt: Date.now(), sha: commitSha, repo: settings.repo, branch: settings.branch, path: settings.path })); } catch (err) { /* ignore */ }
      try { localStorage.setItem(LS_PUBLISHED_AT, payload.publishedAt); } catch (err) { /* ignore */ }
      publishedVersion = payload.publishedAt;
      latestPublished = payload;
      publishedEtag = '';
      localClean = true;
      touched = {};
      addedGuideIds = {};
      deletedGuides = {};
      hideUpdateBanner();
      updateSyncStatus();
      try { await replaceWithPayload(payload); } catch (err) { console.warn('[guide] hydrate after publish failed', err); }
      publishedVersion = payload.publishedAt;
      latestPublished = payload;
      localClean = true;
      touched = {};
      addedGuideIds = {};
      deletedGuides = {};
      renderPresence(editors);
      toast('攻略已发布：只更新了你的攻略，其他作者的攻略保持不变。其他访客约 30 秒内自动看到更新。', 6800);
    } catch (err) {
      console.warn('[guide] publish failed', err);
      syncError(err && err.message ? err.message : '发布失败，请稍后重试。');
    } finally {
      setSyncBusy(false);
    }
  }
  function pullPublished() {
    if (syncBusy) return;
    confirmAction({ title: '载入已发布攻略', text: '会用仓库里的 data/guides.json 覆盖当前浏览器里的攻略内容和图片，确定继续吗？', okText: '载入并覆盖' }).then(function (confirmed) {
      if (!confirmed) return;
      setSyncBusy(true);
      syncError('');
      fetchPublished().then(function (payload) {
        if (!payload) throw new Error('没有找到可用的攻略数据文件（data/guides.json）。');
        return replaceWithPayload(payload).then(function () { toast('已载入仓库里的攻略版本。'); });
      }).catch(function (err) {
        console.warn('[guide] pull failed', err);
        syncError(err && err.message ? err.message : '载入失败，请稍后重试。');
      }).then(function () { setSyncBusy(false); });
    });
  }

  /* ---------- 事件 ---------- */
  function handleAction(name) {
    if (name === 'export') { exportGuides(); return; }
    if (name === 'import') { if (els.importPicker) { els.importPicker.value = ''; els.importPicker.click(); } return; }
    if (name === 'sync') { openSyncDialog(); return; }
    if (name === 'help') { if (els.helpDialog && !els.helpDialog.open) els.helpDialog.showModal(); return; }
    if (name === 'sync-publish') { publishGuides(); return; }
    if (name === 'sync-pull') { pullPublished(); return; }
    if (name === 'reset') { resetGuides(); }
  }
  function handleDetailAction(name) {
    if (name === 'new-guide') { createGuide(); return; }
    var guide = findGuide(state.activeId);
    if (name === 'toggle-edit') {
      if (!guide) return;
      saveNow();
      window.location.hash = '#g-' + encodeURIComponent(guide.id) + (state.editing ? '' : '/edit');
      return;
    }
    if (name === 'delete-guide') { deleteGuide(); }
  }
  function bindEvents() {
    document.addEventListener('click', function (event) {
      var target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      var confirmButton = target.closest('[data-gconfirm]');
      if (confirmButton) {
        var value = confirmButton.getAttribute('data-gconfirm');
        if (confirmResolver) {
          var resolve = confirmResolver;
          confirmResolver = null;
          closeDialog(els.confirmDialog);
          resolve(value === 'ok');
        }
        return;
      }
      var closeButton = target.closest('[data-close-dialog]');
      if (closeButton) { closeDialog(closeButton.closest('dialog')); return; }

      var lightboxAction = target.closest('[data-glightbox]');
      if (lightboxAction) {
        var lbAction = lightboxAction.getAttribute('data-glightbox');
        if (lbAction === 'close') closeLightbox();
        else if (lbAction === 'prev') moveLightbox(-1);
        else if (lbAction === 'next') moveLightbox(1);
        return;
      }
      var viewTarget = target.closest('[data-gview]');
      if (viewTarget && !state.editing) {
        event.preventDefault();
        openLightbox(viewTarget.getAttribute('data-gview'));
        return;
      }

      if (state.editing && target.closest('[contenteditable="true"]')) return;

      var dAction = target.closest('[data-daction]');
      if (dAction) { handleDetailAction(dAction.getAttribute('data-daction')); return; }
      var editButton = target.closest('[data-gedit]');
      if (editButton) { if (state.editing) handleEditAction(editButton.getAttribute('data-gedit'), editButton); return; }
      var action = target.closest('[data-action]');
      if (action) { handleAction(action.getAttribute('data-action')); return; }
    });

    document.addEventListener('keydown', function (event) {
      if (els.lightbox && els.lightbox.open) {
        if (event.key === 'Escape') { event.preventDefault(); closeLightbox(); return; }
        if (event.key === 'ArrowLeft') { event.preventDefault(); moveLightbox(-1); return; }
        if (event.key === 'ArrowRight') { event.preventDefault(); moveLightbox(1); return; }
      }
      var viewEl = event.target instanceof Element ? event.target.closest('[data-gview]') : null;
      if (viewEl && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        openLightbox(viewEl.getAttribute('data-gview'));
      }
    });
    if (els.lightbox) {
      els.lightbox.addEventListener('click', function (event) { if (event.target === els.lightbox) closeLightbox(); });
      els.lightbox.addEventListener('cancel', function (event) { event.preventDefault(); closeLightbox(); });
    }

    document.addEventListener('input', function (event) {
      var target = event.target;
      if (!(target instanceof Element)) return;
      var editable = target.closest('[contenteditable="true"]');
      if (editable) writeField(editable);
    });
    document.addEventListener('focusout', function (event) {
      var target = event.target;
      if (!(target instanceof Element)) return;
      var editable = target.closest('[contenteditable="true"]');
      if (editable) normalizeField(editable);
    });

    if (els.input) {
      els.input.addEventListener('input', function () {
        window.clearTimeout(searchTimer);
        var value = els.input.value;
        searchTimer = window.setTimeout(function () {
          state.query = String(value || '').trim();
          if (state.view === 'list') renderCatalog();
        }, 140);
      });
      els.input.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { els.input.value = ''; state.query = ''; if (state.view === 'list') renderCatalog(); }
      });
    }
    if (els.form) {
      els.form.addEventListener('submit', function (event) { event.preventDefault(); state.query = els.input ? els.input.value.trim() : ''; if (state.view === 'list') renderCatalog(); });
    }
    if (els.clear) {
      els.clear.addEventListener('click', function () { if (els.input) { els.input.value = ''; els.input.focus(); } state.query = ''; if (state.view === 'list') renderCatalog(); });
    }
    if (els.reset) {
      els.reset.addEventListener('click', function () { state.category = '全部'; state.query = ''; if (els.input) els.input.value = ''; renderCatalog(); });
    }
    if (els.filePicker) {
      els.filePicker.addEventListener('change', function () {
        var files = Array.prototype.slice.call(els.filePicker.files || []);
        var target = pendingUpload;
        pendingUpload = null;
        els.filePicker.value = '';
        if (!files.length || !target) return;
        addGuideImages(files, target);
      });
    }
    if (els.importPicker) {
      els.importPicker.addEventListener('change', function () {
        var file = els.importPicker.files && els.importPicker.files[0];
        els.importPicker.value = '';
        if (file) importBackup(file);
      });
    }
    [els.helpDialog, els.confirmDialog, els.syncDialog].forEach(function (dialog) {
      if (!dialog) return;
      dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    });
    if (els.confirmDialog) {
      els.confirmDialog.addEventListener('close', function () {
        if (confirmResolver) {
          var resolve = confirmResolver;
          confirmResolver = null;
          resolve(false);
        }
      });
    }
    if (window.WinkAuth) {
      window.WinkAuth.onChange(updateSyncAuthPanel);
    }
    if (els.syncDialog) {
      [els.syncRepo, els.syncBranch, els.syncPath, els.syncToken].forEach(function (field) {
        if (!field) return;
        field.addEventListener('change', function () { saveSettings(readSyncForm()); });
      });
    }
    document.addEventListener('keydown', function (event) {
      var ctrlK = (event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k';
      if (ctrlK) {
        event.preventDefault();
        if (state.view !== 'list') window.location.hash = '#list';
        window.setTimeout(function () { if (els.input) { els.input.focus(); els.input.select(); } }, 120);
        return;
      }
      if (event.key === '/' && document.activeElement !== els.input) {
        if (event.target && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
        if (event.target && event.target.closest && event.target.closest('[contenteditable="true"]')) return;
        event.preventDefault();
        if (state.view !== 'list') window.location.hash = '#list';
        window.setTimeout(function () { if (els.input) els.input.focus(); }, 120);
      }
    });
    window.addEventListener('hashchange', applyRoute);
    window.addEventListener('pagehide', function () {
      leavePresence();
      if (!dirty) return;
      if (storage.ok) storage.put(STORE_STATE, 'guides', guides).catch(function () {});
      try { localStorage.setItem(LS_BACKUP, JSON.stringify(guides)); } catch (err) { /* ignore */ }
    });
  }


  /* ---------- 仓库自动更新 ---------- */
  function guidesSignature(list) {
    return JSON.stringify(normalizeGuides(list).map(function (guide) {
      return [guide.id, guide.category, guide.title, guide.summary, guide.tags, guide.blocks, guide.coverId,
        (guide.images || []).map(function (image) { return [image.id, image.imageId, image.caption]; })];
    }));
  }
  function syncOwnershipFrom(payload) {
    if (!payload || !Array.isArray(payload.guides)) return;
    var byId = {};
    payload.guides.forEach(function (guide) { byId[guide.id] = guide; });
    var changed = false;
    guides.forEach(function (guide) {
      var source = byId[guide.id];
      if (!source) return;
      if (!guide.ownerLogin && source.ownerLogin) {
        guide.ownerLogin = source.ownerLogin;
        guide.ownerName = source.ownerName || '';
        guide.ownerAvatar = source.ownerAvatar || '';
        changed = true;
      }
      if (!guide.updatedBy && source.updatedBy) {
        guide.updatedBy = source.updatedBy;
        guide.updatedAt = source.updatedAt || '';
        changed = true;
      }
    });
    if (changed) {
      queueSave();
      if (state.view === 'detail') renderDetail(); else renderCatalog();
    }
  }
  function hideUpdateBanner() {
    if (els.updateBanner) els.updateBanner.hidden = true;
  }
  function showUpdateBanner(payload) {
    if (!els.updateBanner || !payload) return;
    if (dismissedVersion && dismissedVersion === payload.publishedAt) return;
    if (els.updateText) {
      els.updateText.textContent = '仓库里的攻略有更新' +
        (payload.publishedBy ? '（@' + payload.publishedBy + ' 发布）' : '') +
        '，点击加载最新版本。';
    }
    els.updateBanner.hidden = false;
  }
  function applyPublishedPayload(payload, quiet) {
    return replaceWithPayload(payload).then(function () {
      publishedVersion = payload.publishedAt || '';
      latestPublished = payload;
      localClean = true;
      touched = {};
      addedGuideIds = {};
      deletedGuides = {};
      dismissedVersion = '';
      try { localStorage.setItem(LS_PUBLISHED_AT, publishedVersion); } catch (err) { /* ignore */ }
      hideUpdateBanner();
      if (state.view === 'detail') renderDetail(); else renderCatalog();
      if (!quiet) {
        toast('攻略已更新到最新版本' + (payload.publishedBy ? '（由 @' + payload.publishedBy + ' 发布）' : ''), 5200);
      }
    }).catch(function (err) {
      console.warn('[guide] apply published failed', err);
      toast('加载最新攻略失败，请稍后重试');
    });
  }
  function fetchPublishedMaybe(initial) {
    var url = PUBLISHED_URL + '?t=' + Date.now();
    return fetch(url, { method: 'HEAD', cache: 'no-store' }).then(function (response) {
      if (!response.ok) return fetchPublished();
      var etag = response.headers.get('etag') || '';
      if (!initial && publishedEtag && etag && etag === publishedEtag) return null;
      return fetchPublished().then(function (payload) {
        if (etag) publishedEtag = etag;
        return payload;
      });
    }).catch(function () {
      return fetchPublished();
    });
  }
  function checkPublishedUpdate(initial) {
    return fetchPublishedMaybe(initial).then(function (payload) {
      if (!payload || !payload.publishedAt) return;
      latestPublished = payload;
      syncOwnershipFrom(payload);
      if (!publishedVersion) {
        var stored = '';
        try { stored = localStorage.getItem(LS_PUBLISHED_AT) || ''; } catch (err) { stored = ''; }
        publishedVersion = payload.publishedAt;
        var equal = guidesSignature(guides) === guidesSignature(payload.guides);
        if (equal) {
          localClean = true;
          try { localStorage.setItem(LS_PUBLISHED_AT, publishedVersion); } catch (err) { /* ignore */ }
        } else {
          localClean = false;
          if (stored && stored !== payload.publishedAt) showUpdateBanner(payload);
        }
        return;
      }
      if (payload.publishedAt === publishedVersion) return;
      if (publishedVersion && payload.publishedAt < publishedVersion) return;
      publishedVersion = payload.publishedAt;
      try { localStorage.setItem(LS_PUBLISHED_AT, publishedVersion); } catch (err) { /* ignore */ }
      if (localClean && !dirty && !state.editing && Object.keys(touched).length === 0) {
        applyPublishedPayload(payload, initial ? true : false);
      } else {
        showUpdateBanner(payload);
      }
    }).catch(function (err) {
      console.warn('[guide] check published failed', err);
    });
  }
  function startAutoRefresh() {
    checkPublishedUpdate(true);
    autoTimer = window.setInterval(function () { checkPublishedUpdate(false); }, 25000);
  }
  function onApplyUpdate() {
    if (!latestPublished) return;
    var needsConfirm = dirty || Object.keys(touched).length > 0 || state.editing;
    var answer = needsConfirm
      ? confirmAction({ title: '加载仓库最新版本', text: '会覆盖当前浏览器里尚未发布的修改，确定继续吗？', okText: '加载并覆盖' })
      : Promise.resolve(true);
    answer.then(function (ok) { if (ok) applyPublishedPayload(latestPublished, false); });
  }

  /* ---------- 在线编辑状态（谁正在编辑） ---------- */
  function relayBase() {
    var config = window.WinkAuth && window.WinkAuth.getConfig ? window.WinkAuth.getConfig() : null;
    var url = config && config.relayUrl ? String(config.relayUrl) : '';
    return url.replace(/\/+$/, '');
  }
  function presenceIdentity() {
    var user = window.WinkAuth && window.WinkAuth.getUser ? window.WinkAuth.getUser() : null;
    return {
      login: user && user.login ? String(user.login) : '',
      name: user && (user.name || user.login) ? String(user.name || user.login) : ''
    };
  }
  function renderPresence(list) {
    editors = Array.isArray(list) ? list : [];
    if (!els.presence) return;
    var now = Date.now();
    var seen = {};
    var parts = [];
    var identity = presenceIdentity();
    editors.forEach(function (editor) {
      if (!editor || !editor.ts || now - editor.ts > 70000) return;
      var key = editor.key || '';
      if (!key || seen[key]) return;
      seen[key] = true;
      var who = editor.login ? '@' + editor.login : '一位访客';
      var what = editor.action === '新增攻略'
        ? '正在新增攻略'
        : (editor.title ? '正在编辑《' + editor.title + '》' : '正在编辑攻略');
      var isSelf = presenceKey && key === presenceKey && identity.login && editor.login === identity.login;
      parts.push(who + ' ' + what + (isSelf ? '（你）' : ''));
    });
    if (!parts.length) {
      els.presence.textContent = '';
      els.presence.hidden = true;
      return;
    }
    var shown = parts.slice(0, 3).join('；');
    if (parts.length > 3) shown += ' 等 ' + parts.length + ' 人';
    els.presence.textContent = '现在正在编辑：' + shown;
    els.presence.hidden = false;
  }
  function pollPresence() {
    var base = relayBase();
    if (!base) return;
    fetch(base + '/presence', { cache: 'no-store' })
      .then(function (response) { return response.json(); })
      .then(function (data) { if (data && data.ok) renderPresence(data.editors); })
      .catch(function () { /* ignore */ });
  }
  function heartbeatPresence(action) {
    var base = relayBase();
    if (!base || !presenceKey) return;
    var identity = presenceIdentity();
    var guide = findGuide(state.activeId);
    if (!guide) return;
    var body = {
      key: presenceKey,
      login: identity.login,
      name: identity.name,
      guideId: guide.id,
      title: guide.title,
      action: action || '编辑'
    };
    fetch(base + '/presence/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (response) { return response.json(); })
      .then(function (data) { if (data && data.ok) renderPresence(data.editors); })
      .catch(function () { /* ignore */ });
  }
  function leavePresence() {
    var base = relayBase();
    if (!base || !presenceKey) return;
    var leavingKey = presenceKey;
    var identity = presenceIdentity();
    presenceKey = '';
    editors = editors.filter(function (editor) { return editor.key !== leavingKey; });
    renderPresence(editors);
    var payload = JSON.stringify({ key: leavingKey, login: identity.login });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(base + '/presence/leave', new Blob([payload], { type: 'text/plain;charset=UTF-8' }));
      } else {
        fetch(base + '/presence/leave', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: payload, keepalive: true }).catch(function () {});
      }
    } catch (err) { /* ignore */ }
  }
  function syncPresenceRoute() {
    var route = parseHash();
    var editingNow = route.view === 'detail' && route.edit;
    if (editingNow) {
      var key = 'guide:' + route.id;
      if (presenceKey !== key) {
        leavePresence();
        presenceKey = key;
      }
      heartbeatPresence(addedGuideIds[route.id] ? '新增攻略' : '编辑');
      if (!presenceTimer) {
        presenceTimer = window.setInterval(function () {
          var current = parseHash();
          if (current.view === 'detail' && current.edit) {
            heartbeatPresence(addedGuideIds[current.id] ? '新增攻略' : '编辑');
          } else {
            leavePresence();
            window.clearInterval(presenceTimer);
            presenceTimer = 0;
          }
        }, 20000);
      }
    } else {
      if (presenceKey) leavePresence();
      if (presenceTimer) { window.clearInterval(presenceTimer); presenceTimer = 0; }
    }
  }
  function initLiveFeatures() {
    if (window.WinkAuth && window.WinkAuth.onChange) {
      window.WinkAuth.onChange(function () {
        if (state.view === 'detail') {
          var guide = findGuide(state.activeId);
          if (state.editing && !canEditGuide(guide)) {
            toast('只有这篇攻略的发布者可以编辑');
            window.location.hash = '#g-' + encodeURIComponent(state.activeId);
            return;
          }
          renderDetail();
        } else {
          renderCatalog();
        }
      });
    }
    if (els.updateApply) els.updateApply.addEventListener('click', onApplyUpdate);
    if (els.updateDismiss) {
      els.updateDismiss.addEventListener('click', function () {
        dismissedVersion = publishedVersion || '';
        hideUpdateBanner();
      });
    }
    startAutoRefresh();
    pollPresence();
    presencePoll = window.setInterval(pollPresence, 12000);
  }

  /* ---------- 启动 ---------- */
  function init() {
    storage.open().catch(function (err) { console.warn('[guide] IndexedDB unavailable', err); storage.ok = false; }).then(function () {
      if (storage.ok) {
        return storage.getAll(STORE_IMAGES).then(function (records) { records.forEach(registerImage); }).catch(function () {});
      }
      return null;
    }).then(function () { return loadSavedGuides(); }).then(function (saved) {
      if (saved) {
        guides = normalizeGuides(saved);
        mergeSeedGuides();
        return null;
      }
      return fetchPublished().then(function (published) {
        if (published) {
          guides = normalizeGuides(published.guides);
          return hydratePublishedImages(published);
        }
        guides = defaultGuides();
        return null;
      });
    }).catch(function (err) {
      console.warn('[guide] init failed', err);
      if (!guides.length) guides = defaultGuides();
      return null;
    }).then(function () {
      bindEvents();
      applyRoute();
      setSaveStatus('已保存');
      initLiveFeatures();
      if (window.initWinkStarfield) window.initWinkStarfield(document.getElementById('starfield'));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
