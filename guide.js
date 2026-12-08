/* 攻略页：渲染 + 站内搜索 + 分类筛选 */
(function () {
  'use strict';

  var guides = Array.isArray(window.WINK_GUIDES) ? window.WINK_GUIDES : [];
  var search = window.WinkSearch;
  var listEl = document.getElementById('guide-list');
  var emptyEl = document.getElementById('guide-empty');
  var infoEl = document.getElementById('search-info');
  var inputEl = document.getElementById('guide-search');
  var clearEl = document.getElementById('guide-search-clear');
  var chipsEl = document.getElementById('guide-chips');
  var resetEl = document.getElementById('guide-reset');
  var formEl = document.getElementById('guide-search-form');
  var state = { query: '', category: '全部' };
  var timer = 0;

  function blockText(blocks) {
    return (blocks || []).map(function (block) {
      if (block.type === 'ul') return (block.items || []).join(' ');
      return block.text || '';
    }).join(' ');
  }

  var index = guides.map(function (article) {
    return {
      id: article.id,
      category: article.category,
      title: article.title,
      summary: article.summary,
      tags: article.tags || [],
      text: blockText(article.blocks)
    };
  });

  function categories() {
    var seen = {};
    var out = [];
    guides.forEach(function (article) {
      if (!article.category || seen[article.category]) return;
      seen[article.category] = true;
      out.push(article.category);
    });
    return out;
  }

  function renderChips() {
    if (!chipsEl) return;
    chipsEl.textContent = '';
    ['全部'].concat(categories()).forEach(function (name) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (state.category === name ? ' is-active' : '');
      chip.dataset.category = name;
      chip.textContent = name;
      chip.setAttribute('aria-pressed', state.category === name ? 'true' : 'false');
      chip.addEventListener('click', function () {
        state.category = name;
        renderChips();
        render();
      });
      chipsEl.appendChild(chip);
    });
  }

  function articleHtml(item, query) {
    var tags = (item.tags || []).map(function (tag) {
      return '<span class="guide-tag">' + search.highlight(tag, query) + '</span>';
    }).join('');
    var body = (item.blocks || []).map(function (block) {
      if (block.type === 'ul') {
        var items = (block.items || []).map(function (entry) {
          return '<li class="body-3">' + search.highlight(entry, query) + '</li>';
        }).join('');
        return '<ul class="guide-ul">' + items + '</ul>';
      }
      return '<p class="body-3 guide-p">' + search.highlight(block.text, query) + '</p>';
    }).join('');
    return '<article class="guide-article reveal is-visible" id="g-' + item.id + '">' +
      '<header class="guide-article-head">' +
        '<div class="guide-meta">' +
          '<span class="guide-category caption-3">' + search.highlight(item.category, query) + '</span>' +
          '<a class="guide-anchor caption-3" href="#g-' + item.id + '" aria-label="这篇攻略的链接">#' + item.id + '</a>' +
        '</div>' +
        '<h2 class="heading-4">' + search.highlight(item.title, query) + '</h2>' +
        '<p class="body-3 guide-summary">' + search.highlight(item.summary, query) + '</p>' +
        '<div class="guide-tags">' + tags + '</div>' +
      '</header>' +
      '<div class="guide-body">' + body + '</div>' +
    '</article>';
  }

  function render() {
    if (!listEl) return;
    var results;
    var query = state.query;
    if (query) {
      results = search.search(index, query).filter(function (entry) {
        return state.category === '全部' || entry.item.category === state.category;
      });
    } else {
      results = index
        .filter(function (item) { return state.category === '全部' || item.category === state.category; })
        .map(function (item) { return { item: item, score: 0 }; });
    }

    listEl.innerHTML = results.map(function (entry) {
      return articleHtml(entry.item, query);
    }).join('');

    var total = results.length;
    if (emptyEl) emptyEl.hidden = total !== 0;
    if (infoEl) {
      if (query) {
        infoEl.textContent = '找到 ' + total + ' 篇攻略 · 关键词「' + query + '」' + (state.category === '全部' ? '' : ' · 分类：' + state.category);
      } else {
        infoEl.textContent = '共 ' + total + ' 篇攻略' + (state.category === '全部' ? '' : ' · 分类：' + state.category) + '，按 Ctrl / Cmd + K 快速搜索。';
      }
    }
    if (clearEl) clearEl.hidden = !query;
    if (!total) {
      listEl.innerHTML = '';
    }
  }

  function setQuery(value) {
    state.query = String(value || '').trim();
    render();
  }

  function debounceRender(value) {
    window.clearTimeout(timer);
    timer = window.setTimeout(function () { setQuery(value); }, 140);
  }

  function scrollToHash() {
    if (!window.location.hash) return;
    var target = document.getElementById(window.location.hash.slice(1));
    if (!target) return;
    window.setTimeout(function () {
      var top = target.getBoundingClientRect().top + window.scrollY - 120;
      window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
      target.classList.add('is-flash');
      window.setTimeout(function () { target.classList.remove('is-flash'); }, 1600);
    }, 120);
  }

  if (inputEl) {
    inputEl.addEventListener('input', function () {
      debounceRender(inputEl.value);
    });
    inputEl.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        inputEl.value = '';
        setQuery('');
      }
    });
  }
  if (formEl) {
    formEl.addEventListener('submit', function (event) {
      event.preventDefault();
      setQuery(inputEl ? inputEl.value : '');
    });
  }
  if (clearEl) {
    clearEl.addEventListener('click', function () {
      if (inputEl) inputEl.value = '';
      setQuery('');
      if (inputEl) inputEl.focus();
    });
  }
  if (resetEl) {
    resetEl.addEventListener('click', function () {
      state.category = '全部';
      if (inputEl) inputEl.value = '';
      setQuery('');
      renderChips();
    });
  }

  document.addEventListener('keydown', function (event) {
    var isShortcut = (event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k';
    if (isShortcut) {
      event.preventDefault();
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      }
    }
    if (event.key === '/' && document.activeElement !== inputEl && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.target && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
      event.preventDefault();
      if (inputEl) inputEl.focus();
    }
  });

  window.addEventListener('hashchange', scrollToHash);

  renderChips();
  render();
  scrollToHash();
  if (window.initWinkStarfield) window.initWinkStarfield(document.getElementById('starfield'));
})();
