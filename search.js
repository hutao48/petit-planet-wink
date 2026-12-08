(function () {
  'use strict';

  var ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function normalize(text) {
    return String(text == null ? '' : text).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function tokens(query) {
    var q = normalize(query);
    return q ? q.split(' ').filter(Boolean) : [];
  }
  function escapeHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (ch) { return ESCAPE_MAP[ch]; });
  }
  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  function fieldScore(haystack, token, weight) {
    return haystack.indexOf(token) === -1 ? 0 : weight;
  }

  /**
   * item: { title, summary, category, tags: [], text }
   * 返回 [{ item, score }]，按匹配度降序；要求每个关键词都至少命中一个字段。
   */
  function search(items, query) {
    var q = tokens(query);
    if (!q.length) return [];
    var results = [];
    (items || []).forEach(function (item) {
      var title = normalize(item.title);
      var summary = normalize(item.summary);
      var body = normalize(item.text);
      var tags = normalize(Array.isArray(item.tags) ? item.tags.join(' ') : item.tags);
      var category = normalize(item.category);
      var score = 0;
      var allMatched = true;
      q.forEach(function (token) {
        var s = fieldScore(title, token, 6) + fieldScore(tags, token, 4) + fieldScore(summary, token, 2) + fieldScore(category, token, 2) + fieldScore(body, token, 1);
        if (!s) allMatched = false;
        score += s;
      });
      if (!allMatched) return;
      results.push({ item: item, score: score });
    });
    results.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.item.title).localeCompare(String(b.item.title), 'zh-Hans-CN');
    });
    return results;
  }

  function highlight(text, query) {
    var raw = escapeHtml(text);
    var q = tokens(query);
    if (!q.length) return raw;
    var pattern = q.sort(function (a, b) { return b.length - a.length; }).map(escapeRegExp).join('|');
    try {
      return raw.replace(new RegExp('(' + pattern + ')', 'gi'), '<mark>$1</mark>');
    } catch (err) {
      return raw;
    }
  }

  function snippet(text, query, maxLength) {
    var plain = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    var limit = maxLength || 80;
    var q = tokens(query);
    var index = -1;
    q.forEach(function (token) {
      var found = plain.toLowerCase().indexOf(token);
      if (found !== -1 && (index === -1 || found < index)) index = found;
    });
    if (index === -1 || plain.length <= limit) return plain.slice(0, limit) + (plain.length > limit ? '…' : '');
    var start = Math.max(0, index - 18);
    var end = Math.min(plain.length, start + limit);
    return (start > 0 ? '…' : '') + plain.slice(start, end) + (end < plain.length ? '…' : '');
  }

  window.WinkSearch = {
    tokens: tokens,
    search: search,
    highlight: highlight,
    snippet: snippet,
    normalize: normalize,
    escapeHtml: escapeHtml
  };
})();
