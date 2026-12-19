// Gemini のページの中（MAIN world）で動く。拡張機能の画面（content.js）からは、ページの通信の中身が見えないため。
// 画面に出ている画像（blob:）が、どの画像URL（lh3.googleusercontent.com/gg/…）から作られたかを記録し、
// 元の画像を取り直せるようにする。記録するのは画像関連のURLだけ。ページの動作は変えない。
// DOM には目印のID（data-cip-id）だけを付け、URLそのものは書かない。
(() => {
  if (window.__cipHook) return;
  window.__cipHook = true;
  const mark = () => { document.documentElement.dataset.cipHook = '1'; };
  if (document.documentElement) mark(); else document.addEventListener('DOMContentLoaded', mark, { once: true });

  const LH3 = /^https:\/\/lh3\.(?:google|googleusercontent)\.com\//;
  const GG = /^https:\/\/lh3\.googleusercontent\.com\/gg\//;
  const parent = new Map(); // 次の取得先のURL → それを教えてくれた取得元のURL（画像は何段階かの取得で届く）
  const blobRoot = new WeakMap(); // Blob → 大元のURL
  const urlRoot = new Map(); // blob:URL → 大元のURL
  const idRoot = new Map(); // 目印のID → 大元のURL
  const urlId = new Map();
  let seq = 0;
  function remember(map, key, value) {
    map.set(key, value);
    if (map.size > 4096) map.delete(map.keys().next().value);
  }
  const revoke = URL.revokeObjectURL;
  URL.revokeObjectURL = function (url) {
    const result = revoke.apply(this, arguments);
    urlRoot.delete(url);
    urlId.delete(url);
    // Keep the bounded idRoot lookup for images already collected.
    return result;
  };

  const rootOf = (u) => {
    let r = u;
    for (let i = 0; i < 8 && parent.has(r); i++) r = parent.get(r);
    return r;
  };
  const reqUrl = (a) => {
    try { const x = a[0]; return typeof x === 'string' ? x : x && x.url ? x.url : String(x); } catch { return ''; }
  };

  const of = window.fetch;
  if (of) {
    window.fetch = function (...a) {
      const u = reqUrl(a);
      const p = of.apply(this, a);
      if (LH3.test(u)) {
        p.then((r) => {
          try {
            if (LH3.test(r.url) && r.url !== u) remember(parent, r.url, u);
            if (/^text\//.test(r.headers.get('content-type') || '')) {
              const c = r.clone(); // ページが本文を読む前に複製しておく
              c.text().then((s) => { s = s.trim(); if (LH3.test(s) && s.length < 4000) remember(parent, s, u); }).catch(() => {});
            }
          } catch { /* 記録できなくても、ページの動作には影響させない */ }
        }, () => {});
      }
      return p;
    };
  }

  if (window.Response) {
    const ob = Response.prototype.blob;
    Response.prototype.blob = function () {
      const url = this.url;
      return ob.call(this).then((b) => {
        try { if (LH3.test(url)) { const r = rootOf(url); if (GG.test(r)) blobRoot.set(b, r); } } catch { /* 無視 */ }
        return b;
      });
    };
  }

  const co = URL.createObjectURL;
  URL.createObjectURL = function (o) {
    const u = co.apply(this, arguments);
    try { const r = blobRoot.get(o); if (r) remember(urlRoot, u, r); } catch { /* 無視 */ }
    return u;
  };

  const tag = (img) => {
    const s = img.getAttribute('src') || '';
    if (!s.startsWith('blob:')) { delete img.dataset.cipId; return; }
    const r = urlRoot.get(s);
    if (!r) { if (img.dataset.cipId) delete img.dataset.cipId; return; }
    let id = urlId.get(s);
    if (!id) { id = 'b' + ++seq; remember(urlId, s, id); remember(idRoot, id, r); }
    if (img.dataset.cipId !== id) img.dataset.cipId = id;
  };
  const sweep = (n) => {
    if (n.nodeType !== 1) return;
    if (n.tagName === 'IMG') tag(n); else if (n.querySelectorAll) n.querySelectorAll('img').forEach(tag);
  };
  new MutationObserver((ms) => {
    for (const m of ms) { if (m.type === 'attributes') tag(m.target); else m.addedNodes.forEach(sweep); }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

  // 拡張機能の画面からの問い合わせ（IDから大元のURLを返す）
  window.addEventListener('message', (e) => {
    const d = e.data;
    if ((e.source !== window && e.source) || !d || d.cip !== 'resolve') return;
    const roots = {};
    (Array.isArray(d.ids) ? d.ids : []).slice(0, 200).forEach((id) => { if (typeof id === 'string' && idRoot.has(id)) roots[id] = idRoot.get(id); });
    window.postMessage({ cip: 'resolved', req: d.req, roots }, '*');
  });
})();
