/* ==========================================================================
   Wink 站 · 星布谷地
   纯静态、可编辑：文字（contenteditable）+ 图片（本地压缩后存 IndexedDB）
   无后端，所有内容只保存在访客自己的浏览器里。
   ========================================================================== */
(() => {
  'use strict';

  const APP_SIGNATURE = 'wink-station';
  const APP_VERSION = 1;
  const DB_NAME = 'wink-station';
  const DB_VERSION = 1;
  const STORE_STATE = 'state';
  const STORE_IMAGES = 'images';
  const LS_BACKUP = 'wink:state-backup';
  const LS_TIP = 'wink:tip-shown';
  const LS_GITHUB = 'wink:github-settings';
  const LS_GITHUB_TOKEN = 'wink:github-token';
  const LS_GITHUB_LAST = 'wink:github-last';
  const PUBLISHED_URL = './data/site.json';
  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DEFAULT_DATA = {
    version: APP_VERSION,
    hero: {
      eyebrow: '非官方粉丝站 · 公测进行中',
      title: '种一颗露卡种子，\n把日子长成一颗星球',
      subtitle: 'Wink 站是《星布谷地》种星人的私人小站：记下今天的播种、钓鱼与遇见，上传你的星球风景，然后把这一页留给自己。',
      cta: '布置我的星球小站',
      trust: '内容只保存在你的浏览器里，不会上传到任何服务器。',
      imageId: null
    },
    tagline: ['露卡种子落下，', '星海就有了归处。', '今天也慢慢来。'],
    profile: {
      name: '种星人',
      planet: '第 1 天 · 我的小星球',
      bio: '在星布谷地，今天也慢慢来。浇水、钓鱼、和友邻打个招呼，剩下的交给时间。',
      tags: ['慢生活', '种星人', '露卡树', '星海漫游'],
      avatarId: null,
      weather: '星晴',
      plan: '浇水 · 钓鱼 · 赶海',
      mood: '被治愈'
    },
    gallery: {
      title: '星球相册',
      subtitle: '上传星球风景、家装截图，或者和友邻的合影。',
      items: []
    },
    notes: {
      title: '今日足迹',
      subtitle: '默认是三条示例，点「编辑」换成你自己的日常。',
      items: [
        { id: 'note-1', date: '2026.12.04', title: '开服第一天', body: '星布谷地公测开启。登船、落地、种下第一颗露卡种子，然后决定第一棵树种在哪里。' },
        { id: 'note-2', date: '今天', title: '今日待办', body: '浇水、钓鱼、捡贝壳、捕虫，晚上去星空街市逛一圈，看看今天会遇到谁。' },
        { id: 'note-3', date: '随手记', title: '留一盏灯给夜晚的星海', body: '把喜欢的家具摆好，等友邻来敲门。这一格留给你自己写。' }
      ]
    },
    facts: {
      title: '星海小抄',
      subtitle: '关于《星布谷地》的几条公开信息，更新以官方公告为准。',
      items: [
        { id: 'fact-1', title: '公测时间', body: '2026 年 12 月 4 日全球公测开启，PC、iOS、Android 三端同账号、数据互通。' },
        { id: 'fact-2', title: '慢生活玩法', body: '种植、钓鱼、赶海、捕虫、烹饪，也可以改造星球地貌、装修家园、和友邻相处。' },
        { id: 'fact-3', title: '友邻与付费', body: '友邻角色免费解锁；付费主要集中在外观，比如限定服装与主题家具，不卖数值。' },
        { id: 'fact-4', title: '下一步', body: '官方计划在 2027 年登陆 Nintendo Switch 2。' }
      ]
    },
    cta: { title: '把这一页，留给正在长成的星球。' },
    footer: {
      disclaimer: '本站是玩家自制的非官方页面，与米哈游及《星布谷地》官方无关。',
      copyright: '© 2026 Wink 站'
    }
  };

  /* ---------- 小工具 ---------- */
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.prototype.slice.call(root.querySelectorAll(selector));
  const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
  const uid = (prefix) => prefix + '-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 8));

  function getPath(object, path) {
    return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), object);
  }
  function setPath(object, path, value) {
    const keys = path.split('.');
    let cursor = object;
    for (let i = 0; i < keys.length - 1; i += 1) {
      const key = keys[i];
      if (typeof cursor[key] !== 'object' || cursor[key] === null) {
        cursor[key] = /^\d+$/.test(keys[i + 1]) ? [] : {};
      }
      cursor = cursor[key];
    }
    cursor[keys[keys.length - 1]] = value;
  }
  function deepMerge(base, over) {
    if (Array.isArray(base)) return Array.isArray(over) ? clone(over) : clone(base);
    if (base && typeof base === 'object') {
      const out = clone(base);
      if (over && typeof over === 'object' && !Array.isArray(over)) {
        Object.keys(over).forEach((key) => {
          if (Object.prototype.hasOwnProperty.call(out, key)) out[key] = deepMerge(out[key], over[key]);
          else out[key] = clone(over[key]);
        });
      }
      return out;
    }
    if (over === undefined || over === null) return base;
    return typeof over === typeof base ? over : base;
  }

  /* ---------- DOM ---------- */
  const els = {
    body: document.body,
    saveStatus: document.getElementById('save-status'),
    tagline: document.getElementById('tagline'),
    tagList: document.getElementById('tag-list'),
    galleryGrid: document.getElementById('gallery-grid'),
    notesList: document.getElementById('notes-list'),
    factsGrid: document.getElementById('facts-grid'),
    filePicker: document.getElementById('file-picker'),
    importPicker: document.getElementById('import-picker'),
    helpDialog: document.getElementById('dlg-help'),
    confirmDialog: document.getElementById('dlg-confirm'),
    confirmTitle: document.getElementById('confirm-title'),
    confirmText: document.getElementById('confirm-text'),
    lightbox: document.getElementById('lightbox'),
    lightboxImg: document.getElementById('lightbox-img'),
    lightboxCaption: document.getElementById('lightbox-caption'),
    toastRegion: document.getElementById('toast-region'),
    brand: document.getElementById('brand'),
    searchDialog: document.getElementById('dlg-search'),
    searchInput: document.getElementById('search-input'),
    searchResults: document.getElementById('search-results'),
    searchHint: document.getElementById('search-hint'),
    searchEmpty: document.getElementById('search-empty'),
    searchSuggestions: document.getElementById('search-suggestions'),
    syncDialog: document.getElementById('dlg-sync'),
    syncRepo: document.getElementById('sync-repo'),
    syncBranch: document.getElementById('sync-branch'),
    syncPath: document.getElementById('sync-path'),
    syncToken: document.getElementById('sync-token'),
    syncStatus: document.getElementById('sync-status'),
    syncError: document.getElementById('sync-error')
  };

  /* ---------- 运行时状态 ---------- */
  const state = { data: null };
  const images = new Map();
  let editing = false;
  let dirty = false;
  let saveTimer = 0;
  let confirmResolver = null;
  let pendingImageTarget = null;
  let lightboxIndex = 0;
  let hadSavedData = false;
  let tipShown = false;
  let searchResultsCache = [];
  let searchActiveIndex = -1;
  let searchTimer = 0;
  let syncBusy = false;

  /* ---------- IndexedDB ---------- */
  const storage = {
    db: null,
    ok: false,
    async open() {
      if (!('indexedDB' in window)) throw new Error('no-indexeddb');
      const opening = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_STATE)) db.createObjectStore(STORE_STATE);
          if (!db.objectStoreNames.contains(STORE_IMAGES)) db.createObjectStore(STORE_IMAGES);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('indexeddb-open-failed'));
        request.onblocked = () => reject(new Error('indexeddb-blocked'));
      });
      const timeout = new Promise((resolve, reject) => {
        window.setTimeout(() => reject(new Error('indexeddb-timeout')), 4000);
      });
      this.db = await Promise.race([opening, timeout]);
      this.ok = true;
    },
    store(name, mode) {
      return this.db.transaction(name, mode).objectStore(name);
    },
    get(name, key) {
      return new Promise((resolve, reject) => {
        const request = this.store(name, 'readonly').get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    },
    put(name, key, value) {
      return new Promise((resolve, reject) => {
        const request = this.store(name, 'readwrite').put(value, key);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    },
    del(name, key) {
      return new Promise((resolve, reject) => {
        const request = this.store(name, 'readwrite').delete(key);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    },
    clear(name) {
      return new Promise((resolve, reject) => {
        const request = this.store(name, 'readwrite').clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    },
    getAll(name) {
      return new Promise((resolve, reject) => {
        const request = this.store(name, 'readonly').getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    }
  };

  /* ---------- 保存 ---------- */
  function updateSaveStatus(text, kind) {
    if (!els.saveStatus) return;
    els.saveStatus.textContent = text;
    els.saveStatus.classList.toggle('is-saving', kind === 'saving');
    els.saveStatus.classList.toggle('is-error', kind === 'error');
  }
  function timeLabel() {
    const now = new Date();
    return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  }
  function queueSave() {
    dirty = true;
    updateSaveStatus('保存中…', 'saving');
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => { saveNow(); }, 450);
  }
  async function saveNow() {
    window.clearTimeout(saveTimer);
    if (!dirty) return;
    try {
      if (storage.ok) await storage.put(STORE_STATE, 'site', state.data);
      try { localStorage.setItem(LS_BACKUP, JSON.stringify(state.data)); } catch (err) { /* ignore quota */ }
      dirty = false;
      updateSaveStatus('已保存 ' + timeLabel());
    } catch (err) {
      console.warn('[wink] save failed', err);
      updateSaveStatus('保存失败', 'error');
      toast('保存失败：' + (err && err.message ? err.message : '浏览器拒绝了写入'));
    }
  }

  /* ---------- Toast ---------- */
  function toast(message, duration) {
    if (!els.toastRegion) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    els.toastRegion.appendChild(el);
    while (els.toastRegion.children.length > 2) {
      els.toastRegion.removeChild(els.toastRegion.firstElementChild);
    }
    window.setTimeout(() => {
      el.classList.add('is-leaving');
      window.setTimeout(() => el.remove(), 320);
    }, duration || 3600);
  }

  /* ---------- 渲染 ---------- */
  function tokenize(text) {
    const tokens = [];
    let buffer = '';
    const punctuation = /[，。、！？；：,.!?;:'"“”‘’（）()《》〈〉·…—－\-]/;
    Array.from(text || '').forEach((char) => {
      if (/[A-Za-z0-9@#$%&*+=/]/.test(char)) { buffer += char; return; }
      if (buffer) { tokens.push(buffer); buffer = ''; }
      if (char === ' ' || char === '\u3000') { tokens.push(char === ' ' ? '\u00A0' : char); return; }
      if (punctuation.test(char) && tokens.length) { tokens[tokens.length - 1] += char; return; }
      tokens.push(char);
    });
    if (buffer) tokens.push(buffer);
    return tokens;
  }

  const EDIT_LABELS = {
    'hero.eyebrow': '站点小标签',
    'hero.title': '首页主标题',
    'hero.subtitle': '首页介绍',
    'hero.cta': '按钮文字',
    'hero.trust': '保存说明',
    'profile.name': '昵称',
    'profile.planet': '星球名',
    'profile.bio': '个人简介',
    'profile.weather': '今日天气',
    'profile.plan': '今日计划',
    'profile.mood': '现在心情',
    'gallery.title': '相册标题',
    'gallery.subtitle': '相册说明',
    'notes.title': '足迹标题',
    'notes.subtitle': '足迹说明',
    'facts.title': '小抄标题',
    'facts.subtitle': '小抄说明',
    'cta.title': '结尾标题',
    'footer.disclaimer': '免责声明',
    'footer.copyright': '版权信息'
  };

  function editableLabel(el) {
    if (el.dataset.field && EDIT_LABELS[el.dataset.field]) return EDIT_LABELS[el.dataset.field];
    if (el.dataset.tagIndex != null) return '标签文字';
    if (el.dataset.galleryCaption != null) return '照片图注';
    if (el.dataset.noteField === 'title') return '足迹标题';
    if (el.dataset.noteField === 'date') return '足迹日期';
    if (el.dataset.noteField === 'body') return '足迹内容';
    if (el.dataset.factField === 'title') return '小抄标题';
    if (el.dataset.factField === 'body') return '小抄内容';
    return '可编辑文字';
  }

  function applyEditable(el) {
    if (!el) return;
    if (editing) {
      el.setAttribute('contenteditable', 'true');
      el.setAttribute('spellcheck', 'false');
      el.setAttribute('aria-label', editableLabel(el) + '（可直接编辑）');
    } else {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.removeAttribute('aria-label');
    }
  }

  function renderTagline() {
    if (!els.tagline) return;
    const lines = Array.isArray(state.data.tagline) ? state.data.tagline : [];
    els.tagline.textContent = '';
    lines.forEach((line, index) => {
      const p = document.createElement('p');
      p.className = 'tagline-line heading-3';
      p.dataset.field = 'tagline.' + index;
      p.dataset.max = '40';
      if (editing) {
        p.textContent = line;
        applyEditable(p);
      } else {
        tokenize(line).forEach((token, tokenIndex) => {
          const span = document.createElement('span');
          span.className = 'tagline-word';
          span.style.setProperty('--i', String(tokenIndex));
          span.textContent = token;
          p.appendChild(span);
        });
      }
      els.tagline.appendChild(p);
    });
    if (!editing) {
      const section = document.querySelector('.tagline-section');
      if (section && section.getBoundingClientRect().top < window.innerHeight * 0.6) {
        els.tagline.classList.add('is-in');
      }
    }
  }

  function renderTags() {
    if (!els.tagList) return;
    const tags = Array.isArray(state.data.profile.tags) ? state.data.profile.tags : [];
    els.tagList.textContent = '';
    tags.forEach((tag, index) => {
      const wrap = document.createElement('span');
      wrap.className = 'tag';
      const text = document.createElement('span');
      text.className = 'tag-text';
      text.dataset.tagIndex = String(index);
      text.dataset.max = '10';
      text.textContent = tag;
      if (editing) applyEditable(text);
      wrap.appendChild(text);
      if (editing) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'tag-del';
        del.dataset.action = 'delete-tag';
        del.dataset.tagIndex = String(index);
        del.setAttribute('aria-label', '删除标签：' + tag);
        del.textContent = '×';
        wrap.appendChild(del);
      }
      els.tagList.appendChild(wrap);
    });
    if (editing) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'tag-add';
      add.dataset.action = 'add-tag';
      add.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-plus"></use></svg>加标签';
      els.tagList.appendChild(add);
    }
  }

  function renderGallery() {
    if (!els.galleryGrid) return;
    const items = Array.isArray(state.data.gallery.items) ? state.data.gallery.items : [];
    els.galleryGrid.textContent = '';

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'gallery-empty';
      empty.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-image"></use></svg>' +
        '<p class="body-2 gallery-empty-title">还没有照片</p>' +
        '<p class="caption-2">把星球的风景、家装或者和友邻的合影放进来。</p>' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="add-photos">上传第一张照片</button>';
      els.galleryGrid.appendChild(empty);
    } else {
      items.forEach((item, index) => {
        const figure = document.createElement('figure');
        figure.className = 'gallery-item';
        figure.dataset.galleryId = item.id;

        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'gallery-open';
        open.dataset.galleryOpen = String(index);
        open.setAttribute('aria-label', '查看大图：' + (item.caption || '星球照片'));
        const record = item.imageId ? images.get(item.imageId) : null;
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = item.caption || '星球照片';
        if (record) img.src = record.url;
        open.appendChild(img);
        figure.appendChild(open);

        const caption = document.createElement('figcaption');
        caption.className = 'gallery-caption caption-2';
        caption.dataset.galleryCaption = String(index);
        caption.dataset.max = '40';
        caption.dataset.placeholder = '写一句图注…';
        caption.textContent = item.caption || '';
        if (!item.caption && !editing) caption.classList.add('is-empty');
        applyEditable(caption);
        if (!item.caption && editing) caption.classList.remove('is-empty');
        figure.appendChild(caption);

        if (editing) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'gallery-del';
          del.dataset.action = 'delete-gallery';
          del.dataset.galleryId = item.id;
          del.setAttribute('aria-label', '删除这张照片');
          del.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>';
          figure.appendChild(del);
        }

        els.galleryGrid.appendChild(figure);
      });
    }

    if (editing && items.length) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'gallery-add';
      add.dataset.action = 'add-photos';
      add.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-plus"></use></svg><span>添加照片</span>';
      els.galleryGrid.appendChild(add);
    }
  }

  function renderNotes() {
    if (!els.notesList) return;
    const items = Array.isArray(state.data.notes.items) ? state.data.notes.items : [];
    els.notesList.textContent = '';
    items.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'note-card';
      card.dataset.noteId = item.id;

      const top = document.createElement('div');
      top.className = 'note-top';
      const date = document.createElement('span');
      date.className = 'note-date caption-4';
      date.dataset.noteField = 'date';
      date.dataset.noteId = item.id;
      date.dataset.max = '16';
      date.textContent = item.date || '';
      applyEditable(date);
      top.appendChild(date);
      card.appendChild(top);

      const title = document.createElement('h3');
      title.className = 'note-title title-2';
      title.dataset.noteField = 'title';
      title.dataset.noteId = item.id;
      title.dataset.max = '24';
      title.textContent = item.title || '';
      applyEditable(title);

      const body = document.createElement('p');
      body.className = 'note-body body-3';
      body.dataset.noteField = 'body';
      body.dataset.noteId = item.id;
      body.dataset.max = '220';
      body.dataset.multiline = 'true';
      body.textContent = item.body || '';
      applyEditable(body);

      card.appendChild(title);
      card.appendChild(body);

      if (editing) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'note-del';
        del.dataset.action = 'delete-note';
        del.dataset.noteId = item.id;
        del.setAttribute('aria-label', '删除这条足迹');
        del.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>';
        card.appendChild(del);
      }

      els.notesList.appendChild(card);
    });
  }

  function renderFacts() {
    if (!els.factsGrid) return;
    const items = Array.isArray(state.data.facts.items) ? state.data.facts.items : [];
    els.factsGrid.textContent = '';
    items.forEach((item, index) => {
      const card = document.createElement('article');
      card.className = 'fact-card';
      card.dataset.factId = item.id;

      const indexEl = document.createElement('span');
      indexEl.className = 'fact-index caption-3';
      indexEl.textContent = String(index + 1).padStart(2, '0');
      card.appendChild(indexEl);

      const title = document.createElement('h3');
      title.className = 'fact-title title-2';
      title.dataset.factField = 'title';
      title.dataset.factId = item.id;
      title.dataset.max = '20';
      title.textContent = item.title || '';
      applyEditable(title);
      card.appendChild(title);

      const body = document.createElement('p');
      body.className = 'fact-body body-3';
      body.dataset.factField = 'body';
      body.dataset.factId = item.id;
      body.dataset.max = '140';
      body.dataset.multiline = 'true';
      body.textContent = item.body || '';
      applyEditable(body);
      card.appendChild(body);

      els.factsGrid.appendChild(card);
    });
  }

  function syncImageSlots() {
    $$('[data-image-slot]').forEach((slot) => {
      const path = slot.dataset.imageSlot;
      const id = getPath(state.data, path);
      const record = id ? images.get(id) : null;
      const hasImage = Boolean(record);
      const img = slot.querySelector('img');
      slot.classList.toggle('has-image', hasImage);
      if (img) {
        if (hasImage) {
          if (img.getAttribute('src') !== record.url) img.src = record.url;
          img.hidden = false;
        } else {
          img.removeAttribute('src');
          img.hidden = true;
        }
      }
      const removeBtn = slot.querySelector('[data-img-remove]');
      if (removeBtn) removeBtn.hidden = !hasImage;
      const uploadBtn = slot.querySelector('[data-img-upload]');
      if (uploadBtn) {
        const label = uploadBtn.querySelector('span');
        if (label) {
          const isAvatar = path.indexOf('avatar') !== -1;
          label.textContent = hasImage ? (isAvatar ? '换头像' : '更换主视觉') : (isAvatar ? '换头像' : '上传主视觉');
        }
      }
    });
  }

  function updateEditLabels() {
    $$('[data-edit-label]').forEach((el) => { el.textContent = editing ? '完成' : '编辑'; });
    $$('[data-edit-toggle]').forEach((btn) => btn.setAttribute('aria-pressed', String(editing)));
  }

  function applyState() {
    $$('[data-field]').forEach((el) => {
      const path = el.dataset.field;
      if (path.indexOf('tagline.') === 0) return;
      const value = getPath(state.data, path);
      if (typeof value === 'string' && el.textContent !== value) el.textContent = value;
    });
    renderTagline();
    renderTags();
    renderGallery();
    renderNotes();
    renderFacts();
    syncImageSlots();
    updateEditLabels();
  }

  function setEditing(next) {
    editing = Boolean(next);
    els.body.classList.toggle('is-editing', editing);
    $$('[data-field]').forEach((el) => {
      if (el.dataset.field.indexOf('tagline.') === 0) return;
      applyEditable(el);
    });
    renderTagline();
    renderTags();
    renderGallery();
    renderNotes();
    renderFacts();
    updateEditLabels();
    if (editing) {
      if (!tipShown) {
        tipShown = true;
        try { localStorage.setItem(LS_TIP, '1'); } catch (err) { /* ignore */ }
        toast('现在可以直接改文字；图片位置会出现「更换」按钮，也可以把图片拖进相册。', 6200);
      }
    } else {
      saveNow();
      toast('已退出编辑，改动会自动保存。', 2400);
    }
  }

  /* ---------- 图片 ---------- */
  function registerImage(record) {
    if (!record || !record.blob) return;
    images.set(record.id, Object.assign({}, record, { url: URL.createObjectURL(record.blob) }));
  }

  function disposeImageRecord(id) {
    const record = images.get(id);
    if (!record) return;
    URL.revokeObjectURL(record.url);
    images.delete(id);
    if (storage.ok) storage.del(STORE_IMAGES, id).catch(() => {});
  }

  async function prepareImage(file, maxSize) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (err) {
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(err); };
        img.src = url;
      });
    }
    const width0 = bitmap.width || bitmap.naturalWidth;
    const height0 = bitmap.height || bitmap.naturalHeight;
    const scale = Math.min(1, maxSize / Math.max(width0, height0));
    const width = Math.max(1, Math.round(width0 * scale));
    const height = Math.max(1, Math.round(height0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas-unavailable');
    context.drawImage(bitmap, 0, 0, width, height);
    if (bitmap.close) bitmap.close();
    let mime = 'image/webp';
    let blob = await new Promise((resolve) => canvas.toBlob((result) => resolve(result), mime, 0.85));
    if (!blob) {
      mime = 'image/jpeg';
      blob = await new Promise((resolve) => canvas.toBlob((result) => resolve(result), mime, 0.86));
    }
    if (!blob) throw new Error('encode-failed');
    return { blob: blob, mime: mime, width: width, height: height };
  }

  function imageFilesFromEvent(event) {
    if (!event.dataTransfer) return [];
    return Array.prototype.slice.call(event.dataTransfer.files || []).filter((file) => file && /^image\//.test(file.type));
  }
  function hasImageFiles(event) {
    if (!event.dataTransfer) return false;
    return Array.prototype.indexOf.call(event.dataTransfer.types || [], 'Files') !== -1;
  }
  function imageFilesFromClipboard(event) {
    const files = [];
    const items = event.clipboardData && event.clipboardData.items;
    if (!items) return files;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file' && /^image\//.test(item.type)) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    return files;
  }

  async function addImages(files, target) {
    const list = Array.prototype.slice.call(files || []).filter((file) => file && /^image\//.test(file.type));
    if (!list.length) { toast('请选择图片文件'); return; }
    const isAvatar = target.type === 'slot' && target.path.indexOf('avatar') !== -1;
    const maxSize = isAvatar ? 720 : 1600;
    const accepted = [];
    for (let i = 0; i < list.length; i += 1) {
      try {
        const prepared = await prepareImage(list[i], maxSize);
        const id = uid('img');
        const record = {
          id: id,
          blob: prepared.blob,
          mime: prepared.mime,
          width: prepared.width,
          height: prepared.height,
          name: list[i].name || 'image',
          createdAt: Date.now()
        };
        if (storage.ok) await storage.put(STORE_IMAGES, id, record);
        registerImage(record);
        accepted.push(id);
      } catch (err) {
        console.warn('[wink] image failed', err);
        toast('这张图片没能读取：' + (list[i].name || '未知文件'));
      }
    }
    if (!accepted.length) return;

    if (target.type === 'slot') {
      const previous = getPath(state.data, target.path);
      if (previous) disposeImageRecord(previous);
      setPath(state.data, target.path, accepted[accepted.length - 1]);
      if (accepted.length > 1) {
        accepted.slice(0, -1).reverse().forEach((id) => {
          state.data.gallery.items.unshift({ id: uid('photo'), imageId: id, caption: '' });
        });
      }
      syncImageSlots();
      renderGallery();
      queueSave();
      toast('图片已更新');
    } else {
      accepted.reverse().forEach((id) => {
        state.data.gallery.items.unshift({ id: uid('photo'), imageId: id, caption: '' });
      });
      renderGallery();
      queueSave();
      toast(accepted.length > 1 ? '已添加 ' + accepted.length + ' 张照片' : '照片已加入相册');
    }
  }

  function removeSlotImage(path) {
    const previous = getPath(state.data, path);
    if (previous) disposeImageRecord(previous);
    setPath(state.data, path, null);
    syncImageSlots();
    queueSave();
    toast('图片已移除');
  }

  /* ---------- 编辑值写回 ---------- */
  function writeValue(el, raw) {
    const text = String(raw == null ? '' : raw).replace(/\r/g, '');
    if (el.dataset.field) {
      setPath(state.data, el.dataset.field, text);
      $$('[data-field="' + el.dataset.field + '"]').forEach((other) => {
        if (other !== el && other.textContent !== text) other.textContent = text;
      });
    } else if (el.dataset.tagIndex != null) {
      const index = Number(el.dataset.tagIndex);
      state.data.profile.tags[index] = text.replace(/\s+/g, ' ').slice(0, 10);
    } else if (el.dataset.galleryCaption != null) {
      const index = Number(el.dataset.galleryCaption);
      const item = state.data.gallery.items[index];
      if (item) item.caption = text.slice(0, 40);
    } else if (el.dataset.noteField) {
      const item = state.data.notes.items.filter((entry) => entry.id === el.dataset.noteId)[0];
      if (item) item[el.dataset.noteField] = text;
    } else if (el.dataset.factField) {
      const item = state.data.facts.items.filter((entry) => entry.id === el.dataset.factId)[0];
      if (item) item[el.dataset.factField] = text;
    } else {
      return false;
    }
    queueSave();
    return true;
  }

  function normalizeEditable(el) {
    if (!el) return;
    let text = (el.innerText || '').replace(/\r/g, '');
    if (el.dataset.multiline === 'true') text = text.replace(/\n{3,}/g, '\n\n').replace(/\s+$/g, '');
    else text = text.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!text) {
      if (el.dataset.tagIndex != null) text = '标签';
      else if (el.dataset.noteField === 'title') text = '未命名足迹';
      else if (el.dataset.noteField === 'date') text = '今天';
      else if (el.dataset.factField === 'title') text = '小抄';
    }
    if (el.textContent !== text) el.textContent = text;
    writeValue(el, text);
  }

  /* ---------- 焦点 ---------- */
  function focusEditable(el) {
    if (!el) return;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  function startEditing() {
    if (!editing) setEditing(true);
    const section = document.getElementById('planet');
    if (section) section.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'start' });
    window.setTimeout(() => {
      const first = document.querySelector('[data-field="profile.name"]');
      if (first && editing) focusEditable(first);
    }, REDUCED_MOTION ? 0 : 420);
  }

  /* ---------- 动作 ---------- */
  function addNote() {
    if (!editing) setEditing(true);
    const note = { id: uid('note'), date: '今天', title: '新的足迹', body: '写下今天在星球上做的事。' };
    state.data.notes.items.unshift(note);
    renderNotes();
    queueSave();
    window.setTimeout(() => {
      const title = els.notesList.querySelector('[data-note-id="' + note.id + '"] [data-note-field="title"]');
      if (title) focusEditable(title);
    }, 80);
    toast('已经加了一条，直接改文字就行');
  }

  function deleteNote(id) {
    state.data.notes.items = state.data.notes.items.filter((item) => item.id !== id);
    renderNotes();
    queueSave();
  }

  function addTag() {
    if (!editing) setEditing(true);
    state.data.profile.tags.push('新标签');
    renderTags();
    queueSave();
    const tags = $$('[data-tag-index]');
    if (tags.length) focusEditable(tags[tags.length - 1]);
  }

  function deleteTag(index) {
    state.data.profile.tags.splice(index, 1);
    renderTags();
    queueSave();
  }

  function deleteGalleryItem(id) {
    const items = state.data.gallery.items;
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return;
    const item = items[index];
    items.splice(index, 1);
    if (item.imageId) disposeImageRecord(item.imageId);
    renderGallery();
    queueSave();
  }

  function openLightbox(index) {
    const items = state.data.gallery.items;
    if (!items.length) return;
    lightboxIndex = ((index % items.length) + items.length) % items.length;
    const item = items[lightboxIndex];
    const record = item.imageId ? images.get(item.imageId) : null;
    if (!record) { toast('这张照片的图片文件找不到了'); return; }
    els.lightboxImg.src = record.url;
    els.lightboxImg.alt = item.caption || '星球照片';
    els.lightboxCaption.textContent = item.caption || (lightboxIndex + 1) + ' / ' + items.length;
    if (!els.lightbox.open) els.lightbox.showModal();
  }

  function moveLightbox(delta) {
    const items = state.data.gallery.items;
    if (!items.length) return;
    lightboxIndex = (lightboxIndex + delta + items.length) % items.length;
    const item = items[lightboxIndex];
    const record = item.imageId ? images.get(item.imageId) : null;
    if (!record) return;
    els.lightboxImg.src = record.url;
    els.lightboxImg.alt = item.caption || '星球照片';
    els.lightboxCaption.textContent = item.caption || (lightboxIndex + 1) + ' / ' + items.length;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(',');
    const match = /data:([^;]+)/.exec(parts[0] || '');
    const mime = match ? match[1] : 'image/png';
    const binary = atob(parts[1] || '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function exportBackup() {
    try {
      const payload = {
        app: APP_SIGNATURE,
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        state: state.data,
        images: {}
      };
      const entries = Array.from(images.entries());
      for (let i = 0; i < entries.length; i += 1) {
        const id = entries[i][0];
        const record = entries[i][1];
        payload.images[id] = {
          mime: record.mime,
          width: record.width,
          height: record.height,
          name: record.name,
          dataUrl: await blobToDataUrl(record.blob)
        };
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      anchor.href = url;
      anchor.download = 'wink-star-backup-' + stamp + '.json';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast('备份已下载。换设备时用「导入」恢复整页内容。');
    } catch (err) {
      console.warn('[wink] export failed', err);
      toast('导出失败：' + (err && err.message ? err.message : '未知错误'));
    }
  }

  async function importBackup(file) {
    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch (err) {
      toast('这个文件不是有效的 JSON，无法导入');
      return;
    }
    if (!payload || payload.app !== APP_SIGNATURE || !payload.state || typeof payload.state !== 'object') {
      toast('这不是 Wink 站的备份文件');
      return;
    }
    const confirmed = await confirmDialog({
      title: '导入备份',
      text: '导入会覆盖当前页面上的全部文字和图片，确定继续吗？',
      okText: '导入并覆盖',
      cancelText: '取消'
    });
    if (!confirmed) return;

    await replaceWithPayload(payload);
    toast('备份已导入，整页内容已经恢复');
  }

  async function resetSite() {
    const confirmed = await confirmDialog({
      title: '恢复默认内容',
      text: '会清空你改过的文字和上传的图片，恢复成初始示例。这个操作不能撤销，建议先导出一份备份。',
      okText: '恢复默认',
      cancelText: '取消'
    });
    if (!confirmed) return;
    Array.from(images.values()).forEach((record) => URL.revokeObjectURL(record.url));
    images.clear();
    if (storage.ok) {
      try { await storage.clear(STORE_IMAGES); } catch (err) { /* ignore */ }
      try { await storage.del(STORE_STATE, 'site'); } catch (err) { /* ignore */ }
    }
    try { localStorage.removeItem(LS_BACKUP); } catch (err) { /* ignore */ }
    setEditing(false);
    state.data = clone(DEFAULT_DATA);
    dirty = true;
    applyState();
    await saveNow();
    toast('已经恢复成默认的样子');
  }

  function confirmDialog(options) {
    return new Promise((resolve) => {
      if (!els.confirmDialog) { resolve(false); return; }
      const opts = options || {};
      if (els.confirmTitle) els.confirmTitle.textContent = opts.title || '确认操作';
      if (els.confirmText) els.confirmText.textContent = opts.text || '';
      const okButton = els.confirmDialog.querySelector('[data-confirm="ok"]');
      const cancelButton = els.confirmDialog.querySelector('[data-confirm="cancel"]');
      if (okButton && opts.okText) okButton.textContent = opts.okText;
      if (cancelButton && opts.cancelText) cancelButton.textContent = opts.cancelText;
      if (els.confirmDialog.open) els.confirmDialog.close();
      confirmResolver = resolve;
      els.confirmDialog.showModal();
    });
  }

  function handleAction(action, element) {
    switch (action) {
      case 'toggle-edit':
        setEditing(!editing);
        break;
      case 'edit-start':
        startEditing();
        break;
      case 'export':
        exportBackup();
        break;
      case 'import':
        if (els.importPicker) { els.importPicker.value = ''; els.importPicker.click(); }
        break;
      case 'reset':
        resetSite();
        break;
      case 'help':
        if (els.helpDialog && !els.helpDialog.open) els.helpDialog.showModal();
        break;
      case 'open-search':
        openSearch();
        break;
      case 'sync':
        openSyncDialog();
        break;
      case 'sync-publish':
        publishToRepo();
        break;
      case 'sync-pull':
        pullPublished();
        break;
      case 'add-note':
        addNote();
        break;
      case 'delete-note':
        deleteNote(element.dataset.noteId);
        break;
      case 'add-tag':
        addTag();
        break;
      case 'delete-tag':
        deleteTag(Number(element.dataset.tagIndex));
        break;
      case 'delete-gallery':
        deleteGalleryItem(element.dataset.galleryId);
        break;
      case 'add-photos':
        if (!editing) setEditing(true);
        pendingImageTarget = { type: 'gallery' };
        if (els.filePicker) {
          els.filePicker.multiple = true;
          els.filePicker.value = '';
          els.filePicker.click();
        }
        break;
      default:
        break;
    }
  }

  /* ---------- 站内搜索 ---------- */
  const PAGE_SEARCH_ENTRIES = [
    {
      id: 'page-home', kind: '本页', category: '首页',
      title: '首页主视觉', summary: '站点小标签、主标题、介绍、按钮文字与主视觉图片',
      tags: ['首页', '标题', '主视觉'], text: '种一颗露卡种子，把日子长成一颗星球 Wink 站 星布谷地',
      target: { type: 'anchor', href: '#top' }
    },
    {
      id: 'page-planet', kind: '本页', category: '星球名片',
      title: '我的星球 · 星球名片', summary: '头像、昵称、星球名、简介、标签、今日天气与心情',
      tags: ['名片', '头像', '昵称', '标签'], text: '在星布谷地，今天也慢慢来。浇水、钓鱼、和友邻打个招呼。',
      target: { type: 'anchor', href: '#planet' }
    },
    {
      id: 'page-gallery', kind: '本页', category: '星球相册',
      title: '星球相册', summary: '上传星球风景、家装截图或合影，支持图注与大图预览',
      tags: ['相册', '照片', '上传', '图片'], text: '上传第一张照片 灯箱 图注 删除照片',
      target: { type: 'anchor', href: '#gallery' }
    },
    {
      id: 'page-notes', kind: '本页', category: '今日足迹',
      title: '今日足迹', summary: '记下今天的播种、钓鱼与遇见，可增删卡片',
      tags: ['足迹', '日常', '记录'], text: '开服第一天 今日待办 随手记',
      target: { type: 'anchor', href: '#notes' }
    },
    {
      id: 'page-facts', kind: '本页', category: '星海小抄',
      title: '星海小抄', summary: '公测时间、平台、玩法与付费方式的公开信息',
      tags: ['星讯', '公测', '平台'], text: '2026 年 12 月 4 日 公测 PC iOS Android 三端互通 Switch 2',
      target: { type: 'anchor', href: '#facts' }
    },
    {
      id: 'page-cta', kind: '本页', category: '留一页给自己',
      title: '留一页给自己', summary: '结尾的行动按钮与导出入口',
      tags: ['结尾', '按钮', '导出'], text: '布置我的星球小站 导出一份备份',
      target: { type: 'anchor', href: '#join' }
    },
    {
      id: 'action-edit', kind: '操作', category: '编辑',
      title: '进入编辑模式', summary: '直接改文字、换图片、上传相册（Ctrl / Cmd + E）',
      tags: ['编辑', '文字', '图片', '上传'], text: '编辑模式 更换主视觉 换头像 图片压缩 自动保存',
      target: { type: 'action', name: 'edit' }
    },
    {
      id: 'action-export', kind: '操作', category: '数据',
      title: '导出备份', summary: '下载包含文字与图片的 JSON 备份',
      tags: ['导出', '备份', 'json'], text: '备份 迁移 换设备 换浏览器',
      target: { type: 'action', name: 'export' }
    },
    {
      id: 'action-import', kind: '操作', category: '数据',
      title: '导入备份', summary: '用 JSON 备份覆盖当前内容',
      tags: ['导入', '恢复', 'json'], text: '导入备份 覆盖 迁移',
      target: { type: 'action', name: 'import' }
    },
    {
      id: 'action-sync', kind: '操作', category: '同步',
      title: '同步到 GitHub 仓库', summary: '把当前内容发布到仓库，或载入已发布版本',
      tags: ['同步', '发布', 'github', '仓库', 'token'], text: 'GitHub API 发布 data/site.json Pages 自动部署',
      target: { type: 'action', name: 'sync' }
    },
    {
      id: 'action-help', kind: '操作', category: '帮助',
      title: '编辑与数据说明', summary: '编辑方式、数据保存在哪、字体与授权说明',
      tags: ['帮助', '说明', '隐私', '字体'], text: '数据保存在浏览器 IndexedDB 字体授权 非官方',
      target: { type: 'action', name: 'help' }
    },
    {
      id: 'action-reset', kind: '操作', category: '数据',
      title: '恢复默认内容', summary: '清空本地修改，恢复初始示例',
      tags: ['重置', '恢复默认'], text: '重置 清空 恢复默认',
      target: { type: 'action', name: 'reset' }
    }
  ];

  function buildSearchIndex() {
    const items = PAGE_SEARCH_ENTRIES.slice();
    const guides = Array.isArray(window.WINK_GUIDES) ? window.WINK_GUIDES : [];
    guides.forEach((article) => {
      const text = (article.blocks || []).map((entry) => (
        entry.type === 'ul' ? (entry.items || []).join(' ') : (entry.text || '')
      )).join(' ');
      items.push({
        id: 'guide-' + article.id,
        kind: '攻略',
        category: article.category,
        title: article.title,
        summary: article.summary,
        tags: article.tags || [],
        text: text,
        target: { type: 'guide', href: 'guide.html#g-' + article.id }
      });
    });
    return items;
  }

  function fillSearchSuggestions() {
    if (!els.searchSuggestions || els.searchSuggestions.childElementCount) return;
    ['露卡树', '钓鱼', '装修', '友邻', 'Switch 2', '编辑', '同步', '星球'].forEach((word) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = word;
      chip.addEventListener('click', () => {
        if (els.searchInput) {
          els.searchInput.value = word;
          els.searchInput.focus();
        }
        renderSearchResults(word);
      });
      els.searchSuggestions.appendChild(chip);
    });
  }

  function openSearch() {
    if (!els.searchDialog) return;
    if (!els.searchDialog.open) els.searchDialog.showModal();
    if (els.searchInput) {
      els.searchInput.value = '';
      els.searchInput.focus();
    }
    renderSearchResults('');
  }

  function closeSearch() {
    if (els.searchDialog && els.searchDialog.open) els.searchDialog.close();
  }

  function setSearchActive(index) {
    if (!els.searchResults) return;
    const nodes = Array.from(els.searchResults.children);
    if (!nodes.length) return;
    searchActiveIndex = Math.max(0, Math.min(index, nodes.length - 1));
    nodes.forEach((node, i) => {
      node.classList.toggle('is-active', i === searchActiveIndex);
      node.setAttribute('aria-selected', String(i === searchActiveIndex));
    });
    if (nodes[searchActiveIndex] && nodes[searchActiveIndex].scrollIntoView) {
      nodes[searchActiveIndex].scrollIntoView({ block: 'nearest' });
    }
  }

  function renderSearchResults(query) {
    if (!els.searchResults) return;
    const q = String(query || '').trim();
    const hint = els.searchHint;
    const empty = els.searchEmpty;
    searchResultsCache = [];
    searchActiveIndex = -1;
    els.searchResults.textContent = '';
    if (!q) {
      if (hint) hint.hidden = false;
      if (empty) empty.hidden = true;
      fillSearchSuggestions();
      return;
    }
    if (hint) hint.hidden = true;
    if (!window.WinkSearch) {
      if (empty) empty.hidden = false;
      return;
    }
    const found = window.WinkSearch.search(buildSearchIndex(), q).slice(0, 10);
    searchResultsCache = found.map((entry) => entry.item);
    if (!found.length) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    found.forEach((entry, index) => {
      const item = entry.item;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.dataset.searchIndex = String(index);
      button.setAttribute('role', 'option');

      const kind = document.createElement('span');
      kind.className = 'search-result-kind caption-3';
      kind.textContent = item.kind;

      const body = document.createElement('span');
      body.className = 'search-result-body';
      const title = document.createElement('span');
      title.className = 'search-result-title title-3';
      title.innerHTML = window.WinkSearch.highlight(item.title, q);
      const desc = document.createElement('span');
      desc.className = 'search-result-desc caption-2';
      const source = item.summary && item.summary.length ? item.summary : item.text;
      desc.innerHTML = window.WinkSearch.highlight(window.WinkSearch.snippet(source, q, 66), q);
      body.appendChild(title);
      body.appendChild(desc);

      const meta = document.createElement('span');
      meta.className = 'search-result-meta caption-3';
      meta.textContent = item.category || '';

      button.appendChild(kind);
      button.appendChild(body);
      button.appendChild(meta);
      button.addEventListener('click', () => activateSearchResult(index));
      els.searchResults.appendChild(button);
    });
    setSearchActive(0);
  }

  function activateSearchResult(index) {
    const item = searchResultsCache[index];
    if (!item) return;
    closeSearch();
    const target = item.target || {};
    if (target.type === 'guide') {
      window.location.href = target.href;
      return;
    }
    if (target.type === 'anchor') {
      const section = document.querySelector(target.href);
      if (!section) return;
      section.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'start' });
      section.classList.add('is-flash');
      window.setTimeout(() => section.classList.remove('is-flash'), 1700);
      return;
    }
    if (target.type === 'action') runSearchAction(target.name);
  }

  function runSearchAction(name) {
    if (name === 'edit') {
      setEditing(true);
      toast('已进入编辑模式，点文字就能改。');
    } else if (name === 'export') {
      exportBackup();
    } else if (name === 'import') {
      if (els.importPicker) { els.importPicker.value = ''; els.importPicker.click(); }
    } else if (name === 'sync') {
      openSyncDialog();
    } else if (name === 'help') {
      if (els.helpDialog && !els.helpDialog.open) els.helpDialog.showModal();
    } else if (name === 'reset') {
      resetSite();
    }
  }

  /* ---------- 同步到 GitHub 仓库 ---------- */
  function loadGithubSettings() {
    const settings = { repo: 'hutao48/petit-planet-wink', branch: 'main', path: 'data/site.json', token: '' };
    try {
      const raw = localStorage.getItem(LS_GITHUB);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          if (saved.repo) settings.repo = String(saved.repo);
          if (saved.branch) settings.branch = String(saved.branch);
          if (saved.path) settings.path = String(saved.path);
        }
      }
    } catch (err) { /* ignore */ }
    try {
      const token = localStorage.getItem(LS_GITHUB_TOKEN);
      if (token) settings.token = token;
    } catch (err) { /* ignore */ }
    return settings;
  }

  function saveGithubSettings(settings) {
    try {
      localStorage.setItem(LS_GITHUB, JSON.stringify({ repo: settings.repo, branch: settings.branch, path: settings.path }));
      if (settings.token) localStorage.setItem(LS_GITHUB_TOKEN, settings.token);
    } catch (err) { /* ignore */ }
  }

  function syncError(message) {
    if (!els.syncError) return;
    els.syncError.textContent = message || '';
    els.syncError.hidden = !message;
  }

  function setSyncBusy(value) {
    syncBusy = Boolean(value);
    [els.syncRepo, els.syncBranch, els.syncPath, els.syncToken].forEach((field) => {
      if (field) field.disabled = syncBusy;
    });
    if (els.syncDialog) {
      Array.from(els.syncDialog.querySelectorAll('[data-action="sync-publish"], [data-action="sync-pull"]')).forEach((button) => {
        button.disabled = syncBusy;
      });
      const publishButton = els.syncDialog.querySelector('[data-action="sync-publish"]');
      if (publishButton) publishButton.textContent = syncBusy ? '处理中…' : '发布到仓库';
    }
  }

  function readSyncForm() {
    return {
      repo: (els.syncRepo ? els.syncRepo.value.trim() : '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, ''),
      branch: (els.syncBranch ? els.syncBranch.value.trim() : '') || 'main',
      path: (els.syncPath ? els.syncPath.value.trim() : 'data/site.json').replace(/^\/+/, ''),
      token: (els.syncToken ? els.syncToken.value.trim() : '') || (window.WinkAuth ? window.WinkAuth.getToken() : '')
    };
  }

  function updateSyncAuthPanel() {
    if (!els.syncDialog) return;
    const label = document.getElementById('sync-auth-label');
    const hint = document.getElementById('sync-auth-hint');
    const dot = document.getElementById('sync-auth-dot');
    if (!label) return;
    const auth = window.WinkAuth;
    const token = auth ? auth.getToken() : '';
    const user = auth ? auth.getUser() : null;
    if (token && user && user.login) {
      label.textContent = '已登录 GitHub：@' + user.login;
      hint.textContent = '发布时会使用账号授权，不需要手动填 Token。';
    } else if (token) {
      label.textContent = '已登录 GitHub';
      hint.textContent = '发布时会使用账号授权。';
    } else {
      label.textContent = '未登录 GitHub';
      hint.textContent = '登录 GitHub 账号后即可发布，不需要手动填 Token。';
    }
    if (dot) dot.classList.toggle('is-online', Boolean(token));
    const login = els.syncDialog.querySelector('[data-auth-action="login"]');
    const logout = els.syncDialog.querySelector('[data-auth-action="logout"]');
    if (login) login.hidden = Boolean(token);
    if (logout) logout.hidden = !token;
  }

  function updateSyncStatus() {
    if (!els.syncStatus) return;
    let last = null;
    try { last = JSON.parse(localStorage.getItem(LS_GITHUB_LAST) || 'null'); } catch (err) { last = null; }
    els.syncStatus.textContent = '';
    const line = document.createElement('p');
    line.className = 'body-6';
    if (last && last.doneAt) {
      line.textContent = '上次发布：' + new Date(last.doneAt).toLocaleString('zh-CN') + (last.sha ? ' · 提交 ' + String(last.sha).slice(0, 7) : '');
    } else {
      line.textContent = '还没有从这个浏览器发布过。首次发布会创建数据文件。';
    }
    els.syncStatus.appendChild(line);
    const settings = loadGithubSettings();
    const repoPath = settings.path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
    const link = document.createElement('a');
    link.className = 'link-btn';
    link.href = 'https://github.com/' + settings.repo + '/blob/' + encodeURIComponent(settings.branch) + '/' + repoPath;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '在 GitHub 查看数据文件';
    els.syncStatus.appendChild(link);
  }

  function openSyncDialog() {
    if (!els.syncDialog) return;
    const settings = loadGithubSettings();
    if (els.syncRepo) els.syncRepo.value = settings.repo;
    if (els.syncBranch) els.syncBranch.value = settings.branch;
    if (els.syncPath) els.syncPath.value = settings.path;
    if (els.syncToken) els.syncToken.value = '';
    syncError('');
    setSyncBusy(false);
    updateSyncStatus();
    updateSyncAuthPanel();
    if (window.WinkAuth) {
      window.WinkAuth.refreshUser().then(updateSyncAuthPanel).catch(() => {});
    }
    if (!els.syncDialog.open) els.syncDialog.showModal();
  }

  function encodeBase64Utf8(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  async function buildPayload() {
    const payload = { app: APP_SIGNATURE, version: APP_VERSION, state: state.data, images: {} };
    const entries = Array.from(images.entries());
    for (let i = 0; i < entries.length; i += 1) {
      const id = entries[i][0];
      const record = entries[i][1];
      payload.images[id] = {
        mime: record.mime,
        width: record.width,
        height: record.height,
        name: record.name,
        dataUrl: await blobToDataUrl(record.blob)
      };
    }
    return payload;
  }

  async function replaceWithPayload(payload) {
    Array.from(images.values()).forEach((record) => URL.revokeObjectURL(record.url));
    images.clear();
    if (storage.ok) {
      try { await storage.clear(STORE_IMAGES); } catch (err) { /* ignore */ }
      try { await storage.del(STORE_STATE, 'site'); } catch (err) { /* ignore */ }
    }
    const imageEntries = Object.entries(payload.images || {});
    for (let i = 0; i < imageEntries.length; i += 1) {
      const id = imageEntries[i][0];
      const source = imageEntries[i][1];
      if (!source || typeof source.dataUrl !== 'string') continue;
      try {
        const blob = dataUrlToBlob(source.dataUrl);
        const record = {
          id: id,
          blob: blob,
          mime: source.mime || blob.type,
          width: source.width || 0,
          height: source.height || 0,
          name: source.name || 'image',
          createdAt: Date.now()
        };
        if (storage.ok) await storage.put(STORE_IMAGES, id, record);
        registerImage(record);
      } catch (err) {
        console.warn('[wink] restore image failed', id, err);
      }
    }
    setEditing(false);
    state.data = deepMerge(clone(DEFAULT_DATA), payload.state && typeof payload.state === 'object' ? payload.state : {});
    dirty = true;
    applyState();
    await saveNow();
  }

  async function fetchPublishedGuides() {
    try {
      const response = await fetch('./data/guides.json?t=' + Date.now(), { cache: 'no-store' });
      if (!response.ok) return null;
      const payload = await response.json();
      if (!payload || payload.app !== 'wink-guides' || !Array.isArray(payload.guides)) return null;
      return payload.guides;
    } catch (err) {
      return null;
    }
  }

  async function fetchPublishedPayload() {
    try {
      const response = await fetch(PUBLISHED_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!response.ok) return null;
      const payload = await response.json();
      if (!payload || payload.app !== APP_SIGNATURE || !payload.state || typeof payload.state !== 'object') return null;
      return payload;
    } catch (err) {
      return null;
    }
  }

  async function hydratePublishedPayload(payload) {
    const imageEntries = Object.entries(payload.images || {});
    for (let i = 0; i < imageEntries.length; i += 1) {
      const id = imageEntries[i][0];
      const source = imageEntries[i][1];
      if (!source || typeof source.dataUrl !== 'string') continue;
      try {
        const blob = dataUrlToBlob(source.dataUrl);
        const record = {
          id: id,
          blob: blob,
          mime: source.mime || blob.type,
          width: source.width || 0,
          height: source.height || 0,
          name: source.name || 'image',
          createdAt: Date.now()
        };
        if (storage.ok) await storage.put(STORE_IMAGES, id, record);
        registerImage(record);
      } catch (err) {
        console.warn('[wink] published image failed', id, err);
      }
    }
    state.data = deepMerge(clone(DEFAULT_DATA), payload.state && typeof payload.state === 'object' ? payload.state : {});
  }

  async function publishToRepo() {
    if (syncBusy) return;
    const settings = readSyncForm();
    if (!/^[\w.-]+\/[\w.-]+$/.test(settings.repo)) {
      syncError('仓库格式应形如 owner/repo，例如 hutao48/petit-planet-wink。');
      return;
    }
    if (!settings.token) {
      if (window.WinkAuth) {
        const token = await window.WinkAuth.ensureLogin();
        if (!token) {
          syncError('请先登录 GitHub 再发布。');
          return;
        }
        settings.token = token;
        updateSyncAuthPanel();
      } else {
        syncError('请先填写 GitHub Token 或登录 GitHub。');
        return;
      }
    }
    saveGithubSettings(settings);
    setSyncBusy(true);
    syncError('');
    try {
      const payload = await buildPayload();
      payload.publishedAt = new Date().toISOString();
      const json = JSON.stringify(payload);
      if (json.length > 12 * 1024 * 1024) throw new Error('内容超过 12MB，先删掉一些图片再发布。');
      const encodedPath = settings.path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
      const apiBase = 'https://api.github.com/repos/' + settings.repo + '/contents/' + encodedPath;
      const headers = {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + settings.token,
        'X-GitHub-Api-Version': '2022-11-28'
      };
      let sha = null;
      let current;
      try {
        current = await fetch(apiBase + '?ref=' + encodeURIComponent(settings.branch), { headers: headers, cache: 'no-store' });
      } catch (err) {
        throw new Error('无法连接 GitHub API，请检查网络或代理设置。');
      }
      if (current.status === 200) {
        const info = await current.json();
        sha = info.sha || null;
      } else if (current.status === 401 || current.status === 403) {
        throw new Error('Token 无效，或没有该仓库的 Contents 读写权限（HTTP ' + current.status + '）。');
      } else if (current.status === 404) {
        sha = null;
      } else if (current.status >= 500) {
        throw new Error('GitHub 暂时不可用（HTTP ' + current.status + '），稍后再试。');
      }
      const body = {
        message: 'chore(data): 更新 Wink 站内容 · ' + new Date().toISOString().slice(0, 16).replace('T', ' '),
        content: encodeBase64Utf8(json),
        branch: settings.branch
      };
      if (sha) body.sha = sha;
      const put = await fetch(apiBase, {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
        body: JSON.stringify(body)
      });
      let result = {};
      try { result = await put.json(); } catch (err) { result = {}; }
      if (!put.ok) {
        const detail = result && result.message ? '：' + result.message : '';
        throw new Error('发布失败（HTTP ' + put.status + '）' + detail);
      }
      const commitSha = result.commit && result.commit.sha ? result.commit.sha : '';
      try {
        localStorage.setItem(LS_GITHUB_LAST, JSON.stringify({
          doneAt: Date.now(),
          sha: commitSha,
          repo: settings.repo,
          branch: settings.branch,
          path: settings.path
        }));
      } catch (err) { /* ignore */ }
      updateSyncStatus();
      toast('已发布到仓库。GitHub Pages 大约 1 分钟后自动更新。', 6200);
    } catch (err) {
      console.warn('[wink] publish failed', err);
      syncError(err && err.message ? err.message : '发布失败，请稍后重试。');
    } finally {
      setSyncBusy(false);
    }
  }

  async function pullPublished() {
    if (syncBusy) return;
    const confirmed = await confirmDialog({
      title: '载入已发布版本',
      text: '会用仓库里的 data/site.json 覆盖当前浏览器里的全部文字和图片，确定继续吗？',
      okText: '载入并覆盖',
      cancelText: '取消'
    });
    if (!confirmed) return;
    setSyncBusy(true);
    syncError('');
    try {
      const payload = await fetchPublishedPayload();
      if (!payload) throw new Error('没有找到可用的发布版本（data/site.json）。先在「发布到仓库」里发布一次吧。');
      await replaceWithPayload(payload);
      updateSyncStatus();
      toast('已载入仓库里的发布版本。');
    } catch (err) {
      console.warn('[wink] pull failed', err);
      syncError(err && err.message ? err.message : '载入失败，请稍后重试。');
    } finally {
      setSyncBusy(false);
    }
  }

  /* ---------- 事件绑定 ---------- */
  function onDocumentClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const confirmButton = target.closest('[data-confirm]');
    if (confirmButton) {
      const value = confirmButton.dataset.confirm;
      if (confirmResolver) {
        const resolve = confirmResolver;
        confirmResolver = null;
        els.confirmDialog.close();
        resolve(value === 'ok');
      }
      return;
    }
    const closeButton = target.closest('[data-close-dialog]');
    if (closeButton) {
      const dialog = closeButton.closest('dialog');
      if (dialog) dialog.close();
      return;
    }
    if (target.closest('[data-close-lightbox]')) {
      els.lightbox.close();
      return;
    }
    const navButton = target.closest('[data-lightbox-nav]');
    if (navButton) {
      moveLightbox(Number(navButton.dataset.lightboxNav));
      return;
    }

    if (editing && target.closest('[contenteditable="true"]')) return;

    const upload = target.closest('[data-img-upload]');
    if (upload) {
      pendingImageTarget = { type: 'slot', path: upload.dataset.imgUpload };
      if (els.filePicker) {
        els.filePicker.multiple = upload.dataset.imgUpload.indexOf('avatar') !== -1;
        els.filePicker.value = '';
        els.filePicker.click();
      }
      return;
    }
    const remove = target.closest('[data-img-remove]');
    if (remove) { removeSlotImage(remove.dataset.imgRemove); return; }

    const galleryOpen = target.closest('[data-gallery-open]');
    if (galleryOpen) { openLightbox(Number(galleryOpen.dataset.galleryOpen)); return; }

    const action = target.closest('[data-action]');
    if (action) { handleAction(action.dataset.action, action); return; }
  }

  function onInput(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const editable = target.closest('[contenteditable="true"]');
    if (!editable) return;
    writeValue(editable, editable.innerText);
  }

  function onFocusOut(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const editable = target.closest('[contenteditable="true"]');
    if (editable) normalizeEditable(editable);
  }

  function onKeyDown(event) {
    const target = event.target instanceof Element ? event.target : null;
    const editable = target ? target.closest('[contenteditable="true"]') : null;

    if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k') {
      event.preventDefault();
      openSearch();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'e') {
      event.preventDefault();
      setEditing(!editing);
      return;
    }
    if (!editable) return;
    if (event.key === 'Enter' && editable.dataset.multiline !== 'true') {
      event.preventDefault();
    }
    if (event.key === 'Escape' && editing) {
      editable.blur();
    }
  }

  function onBeforeInput(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const editable = target.closest('[contenteditable="true"][data-max]');
    if (!editable) return;
    const max = Number(editable.dataset.max) || 0;
    if (!max) return;
    const inputType = event.inputType || '';
    if (inputType.indexOf('insert') !== 0) return;
    const selection = window.getSelection();
    const hasSelection = selection && !selection.isCollapsed && editable.contains(selection.anchorNode);
    const incoming = event.data ? String(event.data).length : 1;
    const current = (editable.innerText || '').length;
    if (!hasSelection && current + incoming > max) {
      event.preventDefault();
      toast('这里最多写 ' + max + ' 个字');
    }
  }

  function insertPlainText(text) {
    if (!text) return;
    if (document.execCommand) {
      try {
        if (document.execCommand('insertText', false, text)) return;
      } catch (err) { /* fall through */ }
    }
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    selection.deleteFromDocument();
    selection.getRangeAt(0).insertNode(document.createTextNode(text));
    selection.collapseToEnd();
  }

  function onPaste(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const editable = target.closest('[contenteditable="true"]');
    if (editable) {
      event.preventDefault();
      let text = event.clipboardData ? event.clipboardData.getData('text/plain') : '';
      const max = Number(editable.dataset.max) || 0;
      if (max) {
        const room = Math.max(0, max - (editable.innerText || '').length);
        text = String(text).slice(0, room);
      }
      insertPlainText(text);
      return;
    }
    if (editing) {
      const files = imageFilesFromClipboard(event);
      if (files.length) {
        event.preventDefault();
        addImages(files, { type: 'gallery' });
      }
    }
  }

  function onDragStart(event) { /* reserved */ }

  function bindDragAndDrop() {
    const setDragging = (value) => els.body.classList.toggle('is-dragover', value);
    document.addEventListener('dragenter', (event) => {
      if (!editing || !hasImageFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    });
    document.addEventListener('dragover', (event) => {
      if (!editing || !hasImageFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    });
    document.addEventListener('dragleave', (event) => {
      if (event.relatedTarget === null) setDragging(false);
    });
    document.addEventListener('drop', (event) => {
      if (!hasImageFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      if (!editing) { toast('先点「编辑」，再把图片拖进来。'); return; }
      const target = event.target instanceof Element ? event.target : null;
      const slot = target ? target.closest('[data-image-slot]') : null;
      if (slot) {
        addImages(imageFilesFromEvent(event), { type: 'slot', path: slot.dataset.imageSlot });
      } else {
        addImages(imageFilesFromEvent(event), { type: 'gallery' });
      }
    });
  }

  function bindEvents() {
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('input', onInput);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('beforeinput', onBeforeInput);
    document.addEventListener('paste', onPaste);
    bindDragAndDrop();

    if (els.filePicker) {
      els.filePicker.addEventListener('change', () => {
        const files = Array.prototype.slice.call(els.filePicker.files || []);
        const target = pendingImageTarget;
        pendingImageTarget = null;
        els.filePicker.value = '';
        if (!files.length || !target) return;
        addImages(files, target);
      });
    }
    if (els.importPicker) {
      els.importPicker.addEventListener('change', () => {
        const file = els.importPicker.files && els.importPicker.files[0];
        els.importPicker.value = '';
        if (file) importBackup(file);
      });
    }

    [els.helpDialog, els.confirmDialog].forEach((dialog) => {
      if (!dialog) return;
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
    });
    if (els.confirmDialog) {
      els.confirmDialog.addEventListener('close', () => {
        if (confirmResolver) {
          const resolve = confirmResolver;
          confirmResolver = null;
          resolve(false);
        }
      });
    }
    if (els.lightbox) {
      els.lightbox.addEventListener('click', (event) => {
        if (event.target === els.lightbox) els.lightbox.close();
      });
      els.lightbox.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); moveLightbox(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); moveLightbox(1); }
      });
    }

    if (els.searchDialog) {
      els.searchDialog.addEventListener('click', (event) => {
        if (event.target === els.searchDialog) closeSearch();
      });
    }
    if (els.searchInput) {
      els.searchInput.addEventListener('input', () => {
        window.clearTimeout(searchTimer);
        const value = els.searchInput.value;
        searchTimer = window.setTimeout(() => renderSearchResults(value), 120);
      });
      els.searchInput.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setSearchActive(searchActiveIndex + 1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          setSearchActive(searchActiveIndex - 1);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          if (searchResultsCache.length) activateSearchResult(Math.max(0, searchActiveIndex));
        }
      });
    }

    if (window.WinkAuth) {
      window.WinkAuth.onChange(updateSyncAuthPanel);
    }
    if (els.syncDialog) {
      els.syncDialog.addEventListener('click', (event) => {
        if (event.target === els.syncDialog) els.syncDialog.close();
      });
      [els.syncRepo, els.syncBranch, els.syncPath, els.syncToken].forEach((field) => {
        if (!field) return;
        field.addEventListener('change', () => saveGithubSettings(readSyncForm()));
      });
    }

    if (els.brand) {
      els.brand.addEventListener('click', () => {
        els.brand.classList.add('is-winking');
        window.setTimeout(() => els.brand.classList.remove('is-winking'), 700);
      });
    }

    window.addEventListener('pagehide', () => {
      if (!dirty) return;
      if (storage.ok) storage.put(STORE_STATE, 'site', state.data).catch(() => {});
      try { localStorage.setItem(LS_BACKUP, JSON.stringify(state.data)); } catch (err) { /* ignore */ }
    });
  }

  /* ---------- 动效 ---------- */
  function setupReveal() {
    const items = $$('.reveal');
    if (!items.length) return;
    if (REDUCED_MOTION || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    items.forEach((el) => observer.observe(el));
  }

  function setupTaglineReveal() {
    const section = document.querySelector('.tagline-section');
    if (!section || !els.tagline) return;
    if (REDUCED_MOTION || !('IntersectionObserver' in window)) {
      els.tagline.classList.add('is-in');
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        els.tagline.classList.add('is-in');
        observer.disconnect();
      }
    }, { threshold: 0.35 });
    observer.observe(section);
  }

  function setupNavSpy() {
    const links = $$('[data-nav]');
    const ids = ['planet', 'gallery', 'notes', 'facts'];
    const sections = ids
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    if (!sections.length || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const link = links.filter((item) => item.dataset.nav === entry.target.id)[0];
        if (!link) return;
        if (entry.isIntersecting) {
          links.forEach((item) => item.removeAttribute('aria-current'));
          link.setAttribute('aria-current', 'true');
        } else {
          link.removeAttribute('aria-current');
        }
      });
    }, { rootMargin: '-42% 0px -52% 0px' });
    sections.forEach((section) => observer.observe(section));
  }

  function setupHeroParallax() {
    const frame = document.querySelector('.hero-art-frame');
    if (!frame || REDUCED_MOTION) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    let frameRequest = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frameRequest = 0;
      frame.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
    };
    window.addEventListener('pointermove', (event) => {
      x = (event.clientX / window.innerWidth - 0.5) * 14;
      y = (event.clientY / window.innerHeight - 0.5) * 14;
      if (!frameRequest) frameRequest = window.requestAnimationFrame(apply);
    }, { passive: true });
  }

  function setupStarfield() {
    const canvas = document.getElementById('starfield');
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    let width = 0;
    let height = 0;
    let stars = [];
    let raf = 0;
    let running = false;

    const createStars = () => {
      const count = Math.round(Math.min(190, Math.max(70, (width * height) / 14000)));
      stars = [];
      for (let i = 0; i < count; i += 1) {
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          radius: Math.random() * 1.25 + 0.3,
          phase: Math.random() * Math.PI * 2,
          speed: 0.25 + Math.random() * 0.5,
          warm: Math.random() > 0.78
        });
      }
    };

    const draw = (time) => {
      context.clearRect(0, 0, width, height);
      for (let i = 0; i < stars.length; i += 1) {
        const star = stars[i];
        const pulse = REDUCED_MOTION ? 0.7 : 0.5 + 0.5 * Math.sin((time / 1000) * star.speed + star.phase);
        const alpha = 0.16 + pulse * 0.62;
        context.beginPath();
        context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        context.fillStyle = star.warm
          ? 'rgba(232,184,109,' + alpha.toFixed(3) + ')'
          : 'rgba(245,241,230,' + alpha.toFixed(3) + ')';
        context.fill();
      }
    };

    const loop = (time) => {
      draw(time);
      raf = window.requestAnimationFrame(loop);
    };
    const start = () => {
      if (running) return;
      running = true;
      if (REDUCED_MOTION) { draw(0); return; }
      raf = window.requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      window.cancelAnimationFrame(raf);
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      createStars();
      draw(0);
    };

    resize();
    start();
    window.addEventListener('resize', () => {
      resize();
      if (REDUCED_MOTION) draw(0);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
      else start();
    });
  }

  function maybeShowTip() {
    if (editing || hadSavedData || tipShown) return;
    window.setTimeout(() => {
      if (editing || tipShown) return;
      try {
        if (localStorage.getItem(LS_TIP)) return;
      } catch (err) { /* ignore */ }
      tipShown = true;
      try { localStorage.setItem(LS_TIP, '1'); } catch (err) { /* ignore */ }
      toast('想改点什么？点底部的「编辑」就能改文字、换图片。', 5600);
    }, 2200);
  }

  /* ---------- 启动 ---------- */
  async function init() {
    try {
      await storage.open();
    } catch (err) {
      console.warn('[wink] IndexedDB unavailable', err);
      storage.ok = false;
    }

    let saved = null;
    try {
      if (storage.ok) {
        try {
          const records = await storage.getAll(STORE_IMAGES);
          records.forEach(registerImage);
        } catch (err) {
          console.warn('[wink] load images failed', err);
        }
        try { saved = await storage.get(STORE_STATE, 'site'); } catch (err) { /* ignore */ }
      }
      if (!saved) {
        try {
          const raw = localStorage.getItem(LS_BACKUP);
          if (raw) saved = JSON.parse(raw);
        } catch (err) { /* ignore */ }
      }
    } catch (err) {
      console.warn('[wink] load state failed', err);
    }
    if (saved && typeof saved === 'object') hadSavedData = true;
    if (!saved) {
      const published = await fetchPublishedPayload();
      if (published) {
        try {
          await hydratePublishedPayload(published);
        } catch (err) {
          console.warn('[wink] load published failed', err);
        }
      }
    }
    if (!state.data) state.data = deepMerge(clone(DEFAULT_DATA), saved && typeof saved === 'object' ? saved : {});
    const publishedGuides = await fetchPublishedGuides();
    if (publishedGuides) window.WINK_GUIDES = publishedGuides;

    try {
      applyState();
    } catch (err) {
      console.warn('[wink] render failed', err);
    }
    try {
      bindEvents();
    } catch (err) {
      console.warn('[wink] bind events failed', err);
    }
    try {
      setupReveal();
      setupTaglineReveal();
      setupNavSpy();
      setupStarfield();
      setupHeroParallax();
    } catch (err) {
      console.warn('[wink] motion setup failed', err);
    }
    updateEditLabels();
    updateSaveStatus('已保存');
    maybeShowTip();
    if (!storage.ok) toast('当前浏览器禁用了本地存储，编辑内容不会保存；可以先用「导出」备份。', 7000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
