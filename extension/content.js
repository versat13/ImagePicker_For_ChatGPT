(() => {
  'use strict';
  if (window.__cipLoaded) return;
  window.__cipLoaded = true;

  // ───────────────────────── 設定 ─────────────────────────
  // 動作するサイト。ChatGPT と Gemini で画面の構造や画像の置き場が違うので、サイトごとに分けて扱う
  const IS_GEMINI = /(^|\.)gemini\.google\.com$/.test(location.hostname);
  const SITE = IS_GEMINI ? 'gemini' : 'chatgpt';
  const ACC = IS_GEMINI ? '#1a73e8' : '#10a37f';
  const SEL = IS_GEMINI ? {
    // Gemini: 1往復 = .conversation-container（中に <user-query> と <model-response>）。会話データAPIは使えない
    turn: '.conversation-container',
    userUnit: 'user-query',
    msgIdAttrs: [],
    heading: 'h1, h2, h3, h4',
    favicon: '[data-d-component="favicon"], bard-avatar',
  } : {
    turn: '[data-turn-key]',
    // 新しい画面構造では data-message-author-role が無い場合があるため、複数の候補で探す
    userUnit: '[data-message-author-role="user"], [data-user-message-bubble="true"], [data-content-search-unit-key$=":user"], [data-chatgpt-search-unit-key$=":user"]',
    msgIdAttrs: ['data-message-id', 'data-chatgpt-selection-message-id', 'data-chatgpt-search-message-ids'],
    heading: '[data-d-component="title"], h1, h2, h3, h4',
    favicon: '[data-d-component="favicon"]',
  };

  // ターン（1往復）の要素と、それを見分けるキー
  const turnIds = new WeakMap();
  let turnSeq = 0;
  function turnKeyOf(e) {
    if (!IS_GEMINI) return e.getAttribute('data-turn-key');
    const a = e.id || e.getAttribute('data-turn-id') || e.getAttribute('data-message-id');
    if (a) return 'g:' + a;
    if (!turnIds.has(e)) turnIds.set(e, 'g#' + ++turnSeq);
    return turnIds.get(e);
  }
  // Gemini: ユーザー発言を1つだけ含む、いちばん大きい親要素をターンとみなす（.conversation-container が見つからないときの代替）
  function geminiTurnRoot(u) {
    let p = u;
    while (p.parentElement && p.parentElement !== document.body && !p.parentElement.matches('infinite-scroller, main, #chat-history')
      && p.parentElement.querySelectorAll(SEL.userUnit).length === 1) p = p.parentElement;
    return p;
  }
  function rawTurns() {
    if (!IS_GEMINI) return [...document.querySelectorAll(SEL.turn)];
    const a = [...document.querySelectorAll(SEL.turn)].filter((e) => e.querySelectorAll(SEL.userUnit).length === 1);
    if (a.length) return a;
    return [...new Set([...document.querySelectorAll(SEL.userUnit)].map(geminiTurnRoot))];
  }

  // 表示文言は _locales/<言語>/messages.json から取得（ブラウザの言語で自動切替）。{0} {1} … を差し込む
  const L = (key, ...subs) => {
    let m = '';
    try { m = chrome.i18n.getMessage(key); } catch { /* テスト環境 */ }
    if (!m) m = key;
    return subs.reduce((s, v, i) => s.split(`{${i}}`).join(String(v)), m);
  };

  // 画像の種類
  const KIND_COLORS = { gen: '#8e44ad', web: '#2c7be5', link: '#16a085', upload: '#e67e22' };
  const KINDS = Object.fromEntries(Object.entries(KIND_COLORS).map(([k, color]) =>
    [k, { label: L('kind_' + k), folder: L('folder_' + k), desc: L('kindDesc_' + k), color }]));
  const KIND_ORDER = ['gen', 'web', 'link', 'upload'];
  const GEN_ALT = /generated image|image generated|created image|生成された画像|生成画像|画像を生成|作成された画像|AI\s*生成/i;
  // ChatGPT自身のファイル置き場（生成画像・コード実行のグラフ・添付画像など）
  const FILE_HOST = /(oaiusercontent\.com|oaidalleapi|\/backend-api\/(estuary|files)|sdmntpr)/i;
  const OWN_HOST = /^https:\/\/([^/]*\.)?(chatgpt\.com|openai\.com|oaiusercontent\.com)\//i;
  // 外部サイトのリンクかどうかの判定に使う「そのサービス自身のホスト」
  const OWN_NAMES = IS_GEMINI ? /(^|\.)(google\.com|googleusercontent\.com|gstatic\.com)$/ : /(^|\.)(chatgpt\.com|openai\.com|oaiusercontent\.com)$/;
  // Gemini: 生成画像は lh3.googleusercontent.com/gg/…、プロフィール画像は /a/…
  const GEMINI_GEN_SRC = /googleusercontent\.com\/(gg|gg-dl)\//i;
  const GEMINI_GEN_BOX = 'generated-image, single-image, .generated-image-container, [data-test-id*="generated-image"]';
  const GEMINI_AVATAR = /googleusercontent\.com\/a(-)?\//i;
  // Gemini の画像URLは末尾の =w640-h640 などが表示サイズ。=d にすると元の大きさのファイルが取れる
  function geminiFull(src) {
    if (!/^https:\/\/[^/]*googleusercontent\.com\//i.test(src) || GEMINI_AVATAR.test(src)) return '';
    const m = src.match(/^(.+)=([^=/?#]*)$/);
    if (!m || !/^(?:[whs]\d+|d|k)(?:-[a-z0-9]+)*$/i.test(m[2]) || m[2] === 'd') return '';
    return `${m[1]}=d`;
  }
  const cleanAlt = (a) => (IS_GEMINI ? a.replace(/^\s*(AI[\s-]*generated image|AI\s*生成画像)\s*[:：]\s*/i, '') : a);
  // 質問文: Gemini は読み上げ用の「You said」などが先頭に入るので取り除く
  // （実機で確認: .query-text の中の隠し見出しに「あなたのプロンプト」＋本文が入っているため、textContent をそのまま使うと二重になる）
  function visibleText(root) {
    let out = '';
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) out += c.nodeValue;
        else if (c.nodeType === 1 && !c.matches('.cdk-visually-hidden, .sr-only, script, style')) {
          walk(c);
          if (/^(P|LI|DIV|BR|H[1-6])$/.test(c.tagName)) out += ' ';
        }
      }
    };
    walk(root);
    return out.replace(/\s+/g, ' ').trim();
  }
  function userLabelText(u) {
    if (!u) return '';
    if (!IS_GEMINI) return txt(u);
    return visibleText(u.querySelector('.query-text') || u).replace(/^(You said|あなたのプロンプト|あなたの発言)\s*[:：]?\s*/i, '');
  }

  // ───────────────────────── ユーティリティ ─────────────────────────
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const safe = (s, max = 60) =>
    String(s || '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/[\s　]+/g, '_')
      .replace(/^[._]+|[._]+$/g, '')
      .slice(0, max);
  // 同じ画像の別サイズ（=w640 と =s1024 など）は同じ画像として扱う
  const srcKey = (src) => {
    if (IS_GEMINI && /googleusercontent\.com\//.test(src)) src = src.replace(/=(?:[whs]\d+|d)(?:-[a-z0-9]+)*(?=\?|$)/i, '');
    return src;
  };
  const convId = () => (IS_GEMINI
    ? location.pathname.match(/\/(?:app|share)\/([\w-]{8,})/)?.[1] || location.pathname.match(/\/gem\/[\w-]+\/([\w-]{8,})/)?.[1] || ''
    : location.pathname.match(/\/c\/([\w-]+)/)?.[1] || '');
  const norm = (s) => String(s || '').replace(/\s+/g, '').slice(0, 40);

  function fmtTime(sec, full = false) {
    if (!sec) return '';
    const d = new Date(sec * 1000), now = new Date(), z = (n) => String(n).padStart(2, '0');
    const hm = `${d.getHours()}:${z(d.getMinutes())}`;
    if (full) return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hm}`;
    if (d.toDateString() === now.toDateString()) return hm;
    if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  }

  function sectionCode(title) {
    const m = title.match(/^([A-Za-z]{1,3}\d+(?:-[A-Za-z0-9]+)?)/);
    if (m) return m[1];
    const n = title.match(/^(\d+)[.．]/);
    if (n) return 'S' + n[1];
    return safe(title.replace(/[()（）]/g, ''), 20) || 'misc';
  }

  // 幅が分かっていて小さいものだけ除外（遅延読込で未ロードの画像は残す）
  function isIcon(img) {
    if (img.closest(SEL.favicon)) return true;
    const r = img.getBoundingClientRect();
    return r.width > 0 && (r.width < 64 || r.height < 48);
  }
  function tinyImg(img) {
    if (img.closest(SEL.favicon)) return true;
    const w = img.naturalWidth || img.getBoundingClientRect().width;
    return w > 0 && w < 32;
  }
  function tooSmall(img) {
    const w = img.naturalWidth || img.getBoundingClientRect().width;
    return w > 0 && w < 120;
  }

  // 表示中の画像が縮小版のこともあるので、srcset や <picture> の中で一番大きい候補を探す
  function bestSrc(img) {
    const cands = [];
    const parse = (ss) => (ss || '').split(/,\s+(?=\S)/).forEach((part) => {
      const [u, d = '1x'] = part.trim().split(/\s+/);
      if (!u) return;
      const v = parseFloat(d) || 1;
      cands.push({ u, w: /w$/.test(d) ? v : v * (img.naturalWidth || img.width || 1) });
    });
    parse(img.getAttribute('srcset'));
    img.closest('picture')?.querySelectorAll('source').forEach((x) => parse(x.getAttribute('srcset')));
    if (!cands.length) return '';
    cands.sort((a, b) => b.w - a.w);
    try { return new URL(cands[0].u, location.href).href; } catch { return ''; }
  }

  // 画面に表示されない読み上げ用の見出し（「あなたの発言:」「ChatGPT:」など）は本文の見出しとして使わない
  function hiddenHeading(n) {
    if (n.matches('.sr-only, .visually-hidden, [aria-hidden="true"]')) return true;
    const r = n.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) return true;
    return /^(あなたの発言|あなたのプロンプト|ChatGPT\s*の?(応答|発言)?\s*[:：]|Gemini\s*の?(回答|応答|発言)|You said|ChatGPT said|Gemini said)/i.test(txt(n));
  }

  function hasCarouselAncestor(img) {
    let el = img.parentElement;
    for (let d = 0; el && d < 8; d++, el = el.parentElement) {
      if (el.querySelector(':scope > [data-photo-carousel-arrow]')) return true;
    }
    return false;
  }
  function externalLink(img) {
    const a = img.closest('a[href^="http"]');
    if (!a) return null;
    try {
      const h = new URL(a.href).hostname;
      return OWN_NAMES.test(h) ? null : a;
    } catch { return null; }
  }
  function classify(img, src, { inUser, inContent }) {
    if (inUser) return 'upload';
    if (IS_GEMINI) {
      if (GEN_ALT.test(img.alt || '') || img.closest(GEMINI_GEN_BOX) || GEMINI_GEN_SRC.test(src)) return 'gen';
      if (externalLink(img)) return 'link';
      return /^(data|blob):/.test(src) ? 'gen' : 'web';
    }
    if (forceInclude.has(img) || GEN_ALT.test(img.alt || '') || img.closest('[class*="imagegen"], [data-testid*="image-gen"], [data-testid*="imagegen"]')) return 'gen';
    if (inContent || hasCarouselAncestor(img)) return 'web';
    if (externalLink(img)) return 'link';
    if (/^(data|blob):/.test(src) || FILE_HOST.test(src)) return 'gen';
    return 'web';
  }

  // ───────────────────────── 会話データ（全ターンと時刻） ─────────────────────────
  // ChatGPTのページ自身が読み込む会話データを、ログイン中のセッションで読む。
  // 画面に描画されていないターンも含めて、全ターンの順番と送信時刻が分かる。読めなければ画面上のターンだけで動く。
  const conv = { token: null, id: null, loading: null, lastSync: 0, ok: false };
  async function authHeaders(renew) {
    if (!conv.token || renew) {
      const r = await fetch('/api/auth/session', { signal: AbortSignal.timeout(30000), credentials: 'include' });
      if (!r.ok) throw new Error('session ' + r.status);
      conv.token = (await r.json())?.accessToken || null;
      if (!conv.token) throw new Error('no token');
    }
    const h = { Authorization: 'Bearer ' + conv.token };
    const acct = document.cookie.match(/(?:^|;\s*)_account=([^;]+)/)?.[1];
    if (acct && acct !== 'personal') h['ChatGPT-Account-Id'] = decodeURIComponent(acct);
    return h;
  }
  async function apiGet(path) {
    let res = await fetch(path, { signal: AbortSignal.timeout(30000), credentials: 'include', headers: await authHeaders() });
    if (res.status === 401 || res.status === 403) res = await fetch(path, { signal: AbortSignal.timeout(30000), credentials: 'include', headers: await authHeaders(true) });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return res.json();
  }
  function userTurns(messages) {
    const out = [];
    for (const m of messages) {
      if (!m || m.author?.role !== 'user' || m.metadata?.is_visually_hidden_from_conversation) continue;
      const parts = m.content?.parts || [];
      const text = parts.filter((p) => typeof p === 'string').join(' ').replace(/\s+/g, ' ').trim();
      const hasImg = parts.some((p) => p && typeof p === 'object' && (p.asset_pointer || /image/.test(p.content_type || '')));
      if (!text && !hasImg) continue;
      out.push({ id: m.id, label: text.slice(0, 240) || L('imageOnly'), time: m.create_time || null });
    }
    return out;
  }
  // 会話データの形式は時期やアカウントで異なることがあるので、旧形式→新形式の順に試す。
  // 新形式はページ単位なので、さかのぼれるだけさかのぼる（重複・失敗時は途中で打ち切り、complete=false を返す）
  async function fetchConversation(id) {
    let firstErr;
    try {
      const j = await apiGet(`/backend-api/conversation/${id}`);
      const map = j?.mapping;
      if (map && j.current_node) {
        const chain = [];
        for (let n = j.current_node, g = 0; n && map[n] && g < 100000; n = map[n].parent, g++) chain.push(map[n].message);
        return { list: userTurns(chain.reverse()), complete: true };
      }
    } catch (e) { firstErr = e; }
    const j = await apiGet(`/backend-api/conversations/${id}?num_turns=100&include_has_versions=true`);
    if (!Array.isArray(j?.messages)) throw firstErr || new Error('unknown conversation format');
    let msgs = j.messages.slice();
    let info = j.page_info;
    const seen = new Set(msgs.map((m) => m.id));
    for (let g = 0; info?.has_previous_page && info.start_cursor && g < 50; g++) {
      try {
        const p = await apiGet(`/backend-api/conversations/${id}/messages?before=${encodeURIComponent(info.start_cursor)}&num_turns=100`);
        const add = (p?.messages || []).filter((m) => !seen.has(m.id));
        if (!add.length) break;
        add.forEach((m) => seen.add(m.id));
        msgs = add.concat(msgs);
        info = p.page_info;
      } catch { break; }
    }
    return { list: userTurns(msgs), complete: !info?.has_previous_page };
  }

  // ───────────────────────── ターン一覧 ─────────────────────────
  const turns = new Map(); // id -> {id, label, time, state:'none'|'queued'|'loading'|'done'|'error', count}
  let turnOrder = [];
  let turnIndex = new Map();
  const elCache = new Map(); // id -> 要素
  const alias = new Map(); // 画面上のキー -> 会話データのID
  const reindexTurns = () => { turnIndex = new Map(turnOrder.map((id, i) => [id, i + 1])); };
  const turnNo = (id) => turnIndex.get(id) || 0;

  // 会話を切り替えた直後は、前の会話のターンがしばらく画面に残る。
  // 切り替えた時点で画面にあった要素に印を付け、同じ要素・同じキーのままなら無視する
  // （ChatGPTが要素を使い回して中身を入れ替えた場合に備え、キーと質問文の両方が同じときだけ前の会話のものとみなす）
  const staleEls = new WeakMap(); // 要素 -> 切り替え時の「キー|質問文」
  const staleSig = (e) => `${turnKeyOf(e)}|${norm(domLabel(e))}`;
  const isStale = (e) => staleEls.has(e) && staleEls.get(e) === staleSig(e);
  const liveTurns = () => rawTurns().filter((e) => !isStale(e));

  function domLabel(el) {
    const users = [...el.querySelectorAll(SEL.userUnit)];
    const t = userLabelText(users[0]).slice(0, 240);
    if (t) return t;
    return users.some((u) => u.querySelector('img')) ? L('imageOnly') : '';
  }
  // ユーザー発言のメッセージIDを、候補の属性から順に探す
  function userMsgId(el) {
    for (const u of el.querySelectorAll(SEL.userUnit)) {
      for (const a of SEL.msgIdAttrs) {
        const host = u.hasAttribute(a) ? u : u.querySelector(`[${a}]`) || u.closest(`[${a}]`);
        const v = host?.getAttribute(a)?.split(/[\s,]+/).find(Boolean);
        if (v) return v;
      }
    }
    return null;
  }
  function domTurnId(el) {
    const mid = userMsgId(el);
    if (mid && (turns.has(mid) || !conv.ok)) return mid;
    const key = turnKeyOf(el) || mid;
    if (alias.has(key)) return alias.get(key);
    if (mid) return mid;
    return key;
  }
  function turnEl(id) {
    const c = elCache.get(id);
    if (c?.isConnected && !isStale(c)) return c;
    if (c && isStale(c)) elCache.delete(id);
    for (const e of liveTurns()) if (domTurnId(e) === id) { elCache.set(id, e); return e; }
    return null;
  }

  function guessId(els, ids, i) {
    const lab = norm(domLabel(els[i]));
    const ok = (cand) => cand && !elCache.get(cand)?.isConnected && (!lab || norm(turns.get(cand)?.label) === lab);
    for (let j = i - 1; j >= 0; j--) {
      const p = turnIndex.get(ids[j]);
      if (p) { const c = turnOrder[p + (i - j) - 1]; return ok(c) ? c : null; }
    }
    for (let j = i + 1; j < ids.length; j++) {
      const p = turnIndex.get(ids[j]);
      if (p) { const c = turnOrder[p - (j - i) - 1]; return ok(c) ? c : null; }
    }
    if (!lab) return null;
    const hits = turnOrder.filter((t) => norm(turns.get(t)?.label) === lab);
    return hits.length === 1 && ok(hits[0]) ? hits[0] : null;
  }

  // 画面に描画されているターンを一覧へ反映（会話データにないものだけ、前後関係から位置を決めて追加）
  function refreshTurns() {
    if (checkNavigation()) return true;
    const els = liveTurns();
    let changed = false, unknown = false;
    const ids = els.map((e) => domTurnId(e));
    if (conv.ok) ids.forEach((id, i) => {
      if (turns.has(id) && !turns.get(id).local) return;
      const hit = guessId(els, ids, i);
      if (hit) { alias.set(turnKeyOf(els[i]) || id, hit); ids[i] = hit; } else unknown = true;
    });
    ids.forEach((id, i) => id && elCache.set(id, els[i]));
    els.forEach((e, i) => {
      const id = ids[i];
      if (!id) return;
      const t = turns.get(id);
      if (t) {
        if (!t.label) { const l = domLabel(e); if (l) { t.label = l; changed = true; } }
        return;
      }
      turns.set(id, { id, label: domLabel(e), time: null, state: 'none', count: 0, local: true });
      let pos = -1;
      for (let j = i + 1; j < ids.length && pos < 0; j++) { const p = turnOrder.indexOf(ids[j]); if (p >= 0) pos = p; }
      if (pos < 0) for (let j = i - 1; j >= 0; j--) { const p = turnOrder.indexOf(ids[j]); if (p >= 0) { pos = p + 1; break; } }
      if (pos < 0) pos = turnOrder.length;
      turnOrder.splice(pos, 0, id);
      changed = true;
    });
    if (changed) reindexTurns();
    if (unknown && Date.now() - conv.lastSync > 8000) syncConversation(); // 新しい発言が増えたら取り直す
    return changed;
  }

  async function syncConversation() {
    const id = convId();
    // Gemini には会話データを読む手段がないため、画面に読み込まれているターンだけで動く
    if (!id || IS_GEMINI) { conv.ok = false; return false; }
    if (conv.loading && conv.loadingId === id) return conv.loading;
    conv.lastSync = Date.now();
    conv.loadingId = id;
    const p = (async () => {
      try {
        const { list, complete } = await fetchConversation(id);
        if (convId() !== id || !list.length) return false;
        conv.complete = complete;
        const order = list.map((x) => x.id);
        list.forEach((x) => {
          const t = turns.get(x.id);
          if (t) { t.label = x.label || t.label; t.time = x.time; t.local = false; }
          else turns.set(x.id, { id: x.id, label: x.label, time: x.time, state: 'none', count: 0 });
        });
        // 画面から拾っていた仮のターンは、会話データのターンへ引き継ぐ（位置と質問文で照合）
        const known = new Set(order);
        const locals = [...turns.values()].filter((t) => t.local && !known.has(t.id));
        turnOrder = order;
        reindexTurns();
        const els = liveTurns();
        const ids = els.map((e) => domTurnId(e));
        locals.forEach((t) => {
          const i = els.indexOf(elCache.get(t.id));
          const hit = i >= 0 ? guessId(els, ids, i) : null;
          if (hit) {
            alias.set(turnKeyOf(els[i]) || t.id, hit);
            elCache.set(hit, els[i]);
            ids[i] = hit;
            const nt = turns.get(hit);
            if (t.state === 'done') {
              nt.state = 'done'; nt.count = t.count;
              items.forEach((it) => { if (it.turnId === t.id) it.turnId = hit; });
            }
            if (expanded.has(t.id)) expanded.add(hit);
          }
          turns.delete(t.id);
        });
        conv.ok = true;
        conv.id = id;
        refreshTurns();
        if (items.length) renumber();
        return true;
      } catch (e) {
        console.debug('[Image Picker] conversation data unavailable, using on-screen turns only:', e.message);
        return false;
      } finally {
        if (conv.loading === p) conv.loading = null;
      }
    })();
    conv.loading = p;
    return p;
  }

  // ───────────────────────── 1ターン分の画像の読み取り ─────────────────────────
  function scanTurn(turn, turnId) {
    const items = [];
    const userEls = [...turn.querySelectorAll(SEL.userUnit)];
    // 回答側はターン全体から自分の発言を除いた範囲。画像生成の結果は回答本文（assistant）とは別の要素に置かれることがあるため
    const scopes = [
      ...userEls.filter((u) => !userEls.some((o) => o !== u && o.contains(u))).map((r) => ({ root: r, user: true })),
      { root: turn, user: false },
    ];
    const seenEl = new Set();
    const seenSrc = new Set(); // 同じターン内の同一画像（生成画像のぼかし背景など）を1枚に
    scopes.forEach(({ root, user }) => {
      let heading = user ? L('secAttached') : '';
      root.querySelectorAll(`${SEL.heading}, img`).forEach((n) => {
        if (n.tagName !== 'IMG') {
          if (!user && !n.closest(SEL.userUnit) && !hiddenHeading(n) && !n.closest('[data-d-component="row"] [data-d-component="box"] p')) heading = txt(n);
          return;
        }
        if (seenEl.has(n)) return;
        const inUser = user || !!n.closest(SEL.userUnit);
        if (!user && inUser) return;
        const inContent = !!n.closest('[data-d-component="image"]');
        // Gemini の添付画像は小さなサムネイルで表示されるので、ふつうの小ささの基準では落としてしまう。本物のアイコンだけ除く
        const skipSmall = IS_GEMINI && inUser ? tinyImg(n) : (!inContent && tooSmall(n)) || isIcon(n);
        if (!forceInclude.has(n) && skipSmall) return;
        const src = n.currentSrc || n.src;
        if (!src || seenSrc.has(srcKey(src))) return;
        if (IS_GEMINI && GEMINI_AVATAR.test(src)) return; // プロフィール画像
        seenEl.add(n);
        seenSrc.add(srcKey(src));
        const kind = classify(n, src, { inUser, inContent });
        const section = heading || (kind === 'gen' ? L('secGenerated') : L('secNoHeading'));
        const noHead = user || !heading; // 見出しのない画像（生成画像・添付画像など）はファイル名に質問文を使う
        let row = n.closest('[data-d-component="row"]');
        if (row && row.querySelectorAll('[data-d-component="image"] img').length !== 1) row = null;
        const linkEl = row?.querySelector('a[href^="http"]') || externalLink(n);
        items.push({
          key: `${turnId}|${srcKey(src)}`,
          turnId, section, noHead, code: sectionCode(section), idx: 0, src, kind,
          originalId: IS_GEMINI && src.startsWith('blob:') ? n.dataset.cipId : '',
          previewW: n.naturalWidth, previewH: n.naturalHeight,
          imageId: n.getAttribute('data-image-id') || '',
          createdAt: n.getAttribute('data-created-at') || '',
          full: (IS_GEMINI ? geminiFull(src) : '') || ((b) => (b && b !== src ? b : ''))(bestSrc(n)),
          alt: cleanAlt(n.alt || ''),
          caption: row ? txt(row.querySelector('strong')) : '',
          note: txt(row ? row.querySelector('p[data-d-size="xs"]') : null),
          link: (linkEl?.href || '').replace(/[?&]utm_source=chatgpt\.com/, ''),
        });
      });
    });
    return items;
  }

  // スクロールやカルーセル送りで何度も読み取った結果を、ページ上の並び順を保って1つにまとめる
  function mergeOrdered(list, snap) {
    const pos = new Map(list.map((it, i) => [it.key, i]));
    snap.forEach((it, j) => {
      if (pos.has(it.key)) return;
      let at = -1;
      for (let k = j + 1; k < snap.length && at < 0; k++) if (pos.has(snap[k].key)) at = pos.get(snap[k].key);
      if (at < 0) for (let k = j - 1; k >= 0; k--) if (pos.has(snap[k].key)) { at = pos.get(snap[k].key) + 1; break; }
      if (at < 0) at = list.length;
      list.splice(at, 0, it);
      pos.clear(); list.forEach((x, i) => pos.set(x.key, i));
    });
    return list.length;
  }

  // ───────────────────────── スクロール・カルーセル ─────────────────────────
  function findScroller() {
    const first = rawTurns()[0] || document.querySelector('main');
    let el = first;
    while (el && el !== document.body) {
      const o = getComputedStyle(el).overflowY;
      if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight + 20) return el;
      el = el.parentElement;
    }
    return document.scrollingElement;
  }
  const viewBottom = (sc) => (sc === document.scrollingElement ? window.innerHeight : sc.getBoundingClientRect().bottom);

  // 画面に描画されていないターンは、前後どちらにあるかを見ながらスクロールして探す
  // 画面に描画されているターンのID
  const presentIds = () => new Set(liveTurns().map((e) => domTurnId(e)).filter(Boolean));

  // ChatGPTが古い発言を読み込むためのボタンがあれば押す（無ければ何もしない）
  function clickLoadOlder(sc) {
    const scope = sc === document.scrollingElement ? document.querySelector('main') || document.body : sc;
    const b = [...scope.querySelectorAll('button')].find((x) =>
      /load (more|older|earlier|previous)|show (more|older|earlier)|以前の|古い(メッセージ|発言)|さらに(読み込む|表示)/i.test(x.textContent || x.getAttribute('aria-label') || ''));
    b?.click();
    return !!b;
  }

  // ChatGPTが古い発言を読み込んでいる最中か（「過去のメッセージを読み込み中…」などの表示）
  function loadingOlder(sc) {
    const scope = sc === document.scrollingElement ? document.querySelector('main') || document.body : sc;
    return [...scope.querySelectorAll('[data-loading-indicator], [role="status"], mat-progress-spinner, .loading-history-spinner')].some((e) => {
      const r = e.getBoundingClientRect();
      return r.height > 0 && (e.matches('[data-loading-indicator], mat-progress-spinner, .loading-history-spinner') || /読み込み|loading/i.test(txt(e)));
    });
  }

  // 画面に描画されていないターンを、前後どちらにあるかを見ながらスクロールして探す。
  // ChatGPTは画面の近くの数ターンだけを描画し、古い部分は最上部に来たときに読み込むため、
  // 大きめの幅でスクロールし、行き過ぎたら幅を半分にして戻る。最上部では古い発言の読み込みを待つ。
  async function reveal(id, isCancelled = () => false, onSeek) {
    let el = turnEl(id);
    if (el) return el;
    const target = turnNo(id);
    if (!target) return null;
    const sc = findScroller();
    const deadline = Date.now() + 90000;
    let step = sc.clientHeight * 2, lastDir = 0;
    while (Date.now() < deadline && !isCancelled()) {
      refreshTurns();
      el = turnEl(id);
      if (el) return el;
      const nos = [...presentIds()].map(turnNo).filter(Boolean);
      if (!nos.length) { await sleep(300); continue; } // 描画の切り替え中
      const up = target < Math.min(...nos);
      const dir = up ? -1 : 1;
      if (lastDir && dir !== lastDir) step = Math.max(sc.clientHeight * 0.5, step / 2); // 行き過ぎた
      lastDir = dir;
      onSeek?.(up);
      const before = sc.scrollTop, h0 = sc.scrollHeight;
      sc.scrollTop += dir * step;
      await sleep(220);
      if (sc.scrollTop !== before) continue;
      if (!up) { await sleep(300); refreshTurns(); return turnEl(id); } // 最下部
      // 最上部: 古い発言が読み込まれるのを待つ（読み込み中の表示がある間は最大20秒、なければ6秒）
      clickLoadOlder(sc);
      let grew = false;
      for (const t0 = Date.now(); !isCancelled();) {
        await sleep(250);
        refreshTurns();
        if (turnEl(id)) return turnEl(id);
        if (sc.scrollHeight > h0 + 10 || sc.scrollTop > 0 || [...presentIds()].some((x) => !nos.includes(turnNo(x)))) { grew = true; break; }
        const waited = Date.now() - t0;
        if (waited > (loadingOlder(sc) ? 20000 : 6000)) break;
        if (waited > 2500 && waited < 2800) { sc.scrollTop = 200; await sleep(150); sc.scrollTop = 0; } // 読み込みのきっかけを作り直す
      }
      if (!grew) return null;
      step = sc.clientHeight * 2; lastDir = 0;
    }
    return null;
  }

  // ChatGPT側の表示位置を覚えておき、あとで戻す（上に古い発言が読み込まれて高さが変わっても、同じターンの同じ位置に戻す）
  function saveView() {
    const sc = findScroller();
    const top = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top;
    for (const e of liveTurns()) {
      const r = e.getBoundingClientRect();
      if (r.bottom > top + 1) return { id: domTurnId(e), off: r.top - top };
    }
    return null;
  }
  async function restoreView(v) {
    if (!v?.id) return;
    const e = await reveal(v.id);
    if (!e) return;
    const sc = findScroller();
    const top = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top;
    sc.scrollTop += e.getBoundingClientRect().top - top - v.off;
  }

  // Gemini: 会話の最上部へ戻って古いやり取りを読み込み、増えなくなるまで繰り返す（ChatGPTは会話データで全ターンが分かるので不要）
  async function loadAllHistory(isCancelled, onCount) {
    const sc = findScroller();
    let last = -1, stable = 0;
    for (let g = 0; g < 300 && stable < 3; g++) {
      if (isCancelled()) return false;
      sc.scrollTop = 120; await sleep(120);
      sc.scrollTop = 0;
      await sleep(700);
      refreshTurns();
      const n = rawTurns().length;
      onCount?.(n);
      if (n === last && !loadingOlder(sc)) stable++; else { stable = 0; last = n; }
    }
    return true;
  }

  async function expandCarousels(scope, onNew, isCancelled) {
    if (!scope || IS_GEMINI) return;
    const arrows = [...scope.querySelectorAll('[data-photo-carousel-arrow]')];
    const roots = new Set(arrows.map((a) => a.parentElement));
    const off = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true';
    const name = (b) => `${b.getAttribute('aria-label') || ''} ${b.getAttribute('data-photo-carousel-arrow') || ''}`;
    for (const root of roots) {
      const btns = [...root.querySelectorAll('[data-photo-carousel-arrow]')];
      const next = btns.find((b) => /next|right|次|→|›/i.test(name(b))) || btns[btns.length - 1];
      const prev = btns.find((b) => b !== next && /prev|left|前|←|‹/i.test(name(b))) || btns.find((b) => b !== next) || null;
      const sig = () => [...root.querySelectorAll('img')].map((i) => i.currentSrc || i.src).join('\n');
      // 先頭まで戻してから1枚ずつ送る。端でボタンが無効になるか、一度見た表示に戻ったら（ループ型）止める
      for (const btn of [prev, next]) {
        if (!btn) continue;
        const seen = new Set([sig()]);
        for (let i = 0; i < 120; i++) {
          if (isCancelled()) return;
          if (off(btn)) break;
          btn.click();
          await sleep(220);
          onNew();
          const s2 = sig();
          if (seen.has(s2)) break;
          seen.add(s2);
        }
      }
    }
  }

  // 生成画像のシリーズ: 大きい画像の横にサムネイルのボタンが並び、選んだ1枚だけが大きく表示される。
  // サムネイルを順に押して、それぞれを大きいサイズで読み取り、最後に元の1枚に戻す。
  // 押しても大きい画像が変わらない作りだった場合は、サムネイルそのものを候補に加える。
  const forceInclude = new WeakSet();
  function findSeries(scope) {
    const out = [], roots = new Set();
    for (const big of scope.querySelectorAll('img')) {
      if (big.closest(SEL.userUnit) || big.getBoundingClientRect().width < 200) continue;
      const src = big.currentSrc || big.src;
      if (!(GEN_ALT.test(big.alt || '') || FILE_HOST.test(src) || /^blob:/.test(src) || big.closest('[class*="imagegen"]'))) continue;
      let a = big.parentElement;
      for (let d = 0; a && a !== scope && !a.matches(SEL.turn) && d < 6; d++, a = a.parentElement) {
        // 大きい画像が1枚（ぼかし背景などの同じ画像は1枚と数える）の範囲に限る
        const bigs = new Set([...a.querySelectorAll('img')].filter((x) => x.getBoundingClientRect().width >= 200).map((x) => x.currentSrc || x.src));
        if (bigs.size > 1) break;
        const thumbs = [...a.querySelectorAll('img')].filter((x) => {
          if (x === big) return false;
          const w = x.getBoundingClientRect().width;
          return w >= 24 && w < 160 && !/^data:/.test(x.currentSrc || x.src);
        });
        const btns = [...new Set(thumbs.map((x) => x.closest('button, [role="button"], [tabindex]')))]
          .filter((b) => b && a.contains(b) && !b.contains(big));
        if (btns.length >= 2) {
          if (!roots.has(a)) { roots.add(a); out.push({ big, btns, thumbs }); }
          break;
        }
      }
    }
    return out;
  }
  async function expandSeries(scope, onNew, isCancelled) {
    if (!scope || IS_GEMINI) return;
    for (const { big, btns, thumbs } of findSeries(scope)) {
      const first = big.currentSrc || big.src;
      const shown = new Set([first]);
      const start = btns.find((b) => [...b.querySelectorAll('img')].some((x) => (x.currentSrc || x.src) === first)) || btns[0];
      const dialogs = document.querySelectorAll('[role="dialog"]').length;
      for (const b of btns) {
        if (isCancelled()) return;
        b.click();
        await sleep(350);
        // 押したら別の表示（拡大ビューなど）が開いた場合は閉じて中断
        if (document.querySelectorAll('[role="dialog"]').length > dialogs) {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await sleep(200);
          break;
        }
        onNew();
        shown.add(big.currentSrc || big.src);
      }
      if (shown.size < 2) { thumbs.forEach((x) => forceInclude.add(x)); onNew(); }
      if (start && (big.currentSrc || big.src) !== first) { start.click(); await sleep(250); }
    }
  }

  // コード実行などで作られた画像ファイル: 回答には「washi.png」のようなファイル名のカードだけが並び、
  // 押すと画面の横にプレビューが開く。カードを順に押し、プレビューの画像を読み取ってから閉じる
  const IMG_FILE = /^[^\s/\\]{1,120}\.(png|jpe?g|webp|gif|bmp|avif)$/i;
  const IMG_IN = /([^\s/\\"「」]{1,120}\.(?:png|jpe?g|webp|gif|bmp|avif))/i;
  // ファイルの一覧は「ほか6件」で折りたたまれていることがあるので、先に開く（終わったら元に戻す）
  async function expandFileLists(scope) {
    const opened = [];
    if (IS_GEMINI) return opened;
    for (const b of scope.querySelectorAll('button[aria-expanded="false"][aria-controls]')) {
      const list = document.getElementById(b.getAttribute('aria-controls'));
      if (!list || !list.querySelector('[class*="resource-row"], button[aria-label*="プレビュー"], button[aria-label*="preview" i]')) continue;
      b.click();
      opened.push(b);
    }
    if (opened.length) await sleep(350);
    return opened;
  }
  function findFileCards(scope) {
    const cards = [], names = new Set();
    if (IS_GEMINI) return cards;
    const add = (name, card) => {
      name = (name || '').trim();
      if (!IMG_FILE.test(name) || names.has(name) || !card || !scope.contains(card) || card.closest(SEL.userUnit)) return;
      names.add(name);
      cards.push({ name, card });
    };
    // 1) ファイルの一覧（カード全体に重ねたボタン「◯◯ のプレビューを開く」。ファイル名はボタンの外の title にある）
    for (const b of scope.querySelectorAll('button[aria-label]')) {
      const label = b.getAttribute('aria-label');
      if (/ダウンロード|download|コピー|copy/i.test(label)) continue;
      const row = b.closest('[class*="resource-row"]') || b.parentElement;
      const name = row?.querySelector('[title]')?.getAttribute('title') || label.match(IMG_IN)?.[1];
      if (/プレビュー|preview|開く|open/i.test(label) || row?.matches('[class*="resource-row"]')) add(name, b);
    }
    // 2) 本文や表の中のファイル名のリンク（aria-label="Open washi.png"）
    for (const e of scope.querySelectorAll('[role="link"][aria-label], [data-d-component="pressable"][aria-label]')) {
      if (e.closest('pre, code')) continue;
      const m = e.getAttribute('aria-label').match(/^(?:open|開く)\s+(.+)$/i);
      if (m) add(m[1], e);
    }
    // 3) それ以外: ファイル名だけが書かれた要素を囲むボタン
    for (const e of scope.querySelectorAll('span, div, button')) {
      if (e.children.length || e.closest('pre, code')) continue;
      add(txt(e), e.closest('button, [role="button"]'));
    }
    return cards;
  }
  // 開いているプレビュー: ターンの外にあり、ファイル名が書かれた要素と同じ枠の中にある、いちばん大きい画像
  function findPreview(name, turn) {
    let best = null;
    for (const h of document.querySelectorAll('span, div, h1, h2, h3, h4, p')) {
      if (h.children.length || txt(h) !== name || turn.contains(h) || host.contains(h)) continue;
      let box = h.parentElement;
      for (let d = 0; box && d < 8; d++, box = box.parentElement) {
        const imgs = [...box.querySelectorAll('img')].filter((x) => !turn.contains(x) && x.getBoundingClientRect().width >= 150);
        if (imgs.length) {
          const img = imgs.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
          if (!best || img.getBoundingClientRect().width > best.img.getBoundingClientRect().width) best = { img, box };
          break;
        }
      }
    }
    return best;
  }
  async function closePreview(name, turn) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    await sleep(300);
    const p = findPreview(name, turn);
    if (!p) return;
    // Esc で閉じない場合は、プレビューの枠の中（なければ画面全体）の「閉じる」ボタンを押す
    const isClose = (x) => /close|閉じる|^×$|^✕$/i.test(`${x.getAttribute('aria-label') || ''} ${txt(x)}`.trim()) && !host.contains(x) && !turn.contains(x);
    let btn = [...p.box.querySelectorAll('button')].find(isClose);
    for (let a = p.box.parentElement; !btn && a && a !== document.body; a = a.parentElement) btn = [...a.querySelectorAll(':scope > * button')].find(isClose);
    btn?.click();
    await sleep(300);
  }
  async function collectFiles(turn, turnId, isCancelled) {
    const out = [];
    if (!turn) return out;
    const opened = await expandFileLists(turn);
    for (const { name, card } of findFileCards(turn)) {
      if (isCancelled()) break;
      card.click();
      let p = null;
      for (let w = 0; w < 15 && !p; w++) {
        await sleep(200);
        const f = findPreview(name, turn);
        if (f && (f.img.currentSrc || f.img.src) && (f.img.complete || w > 8)) p = f;
      }
      if (p) {
        const src = p.img.currentSrc || p.img.src;
        out.push({
          key: `${turnId}|file:${name}`, turnId, section: L('secFiles'), noHead: false, code: 'file', idx: 0,
          src, full: '', kind: 'gen', fname: name, alt: name, caption: name, note: '', link: '',
        });
      }
      await closePreview(name, turn);
    }
    opened.forEach((b) => b.isConnected && b.getAttribute('aria-expanded') === 'true' && b.click());
    return out;
  }

  // 1ターン分: そのターンの先頭へ移動し、ターンの末尾まで少しずつスクロールしながら読み取る
  async function collectTurn(id, isCancelled, progress, onSeek) {
    const sc = findScroller();
    const wasOff = !turnEl(id);
    const view = wasOff ? saveView() : null;
    let el = await reveal(id, isCancelled, onSeek);
    if (!el) { if (view) await restoreView(view); return null; }
    const found = [];
    const collect = () => { const e = turnEl(id); if (e) mergeOrdered(found, scanTurn(e, id)); return found.length; };
    el.scrollIntoView({ block: 'start' });
    await sleep(350);
    for (let g = 0; g < 120; g++) {
      if (isCancelled()) return null;
      collect();
      await expandCarousels(turnEl(id), collect, isCancelled);
      await expandSeries(turnEl(id), collect, isCancelled);
      progress?.(found.length);
      el = turnEl(id);
      if (!el || el.getBoundingClientRect().bottom <= viewBottom(sc) + 4) break;
      const before = sc.scrollTop;
      sc.scrollTop += Math.max(200, sc.clientHeight * 0.7);
      await sleep(300);
      if (sc.scrollTop === before) break;
    }
    collect();
    if (!isCancelled()) mergeOrdered(found, await collectFiles(turnEl(id), id, isCancelled));
    if (view) await restoreView(view);
    else turnEl(id)?.scrollIntoView({ block: 'start' });
    return found;
  }

  // 全ターン: 会話の最上部から最下部まで少しずつスクロールし、描画された全ターンを読み取る
  async function collectAll(isCancelled, progress, onHistory) {
    if (IS_GEMINI && !(await loadAllHistory(isCancelled, onHistory))) return null;
    const sc = findScroller();
    const orig = sc.scrollTop;
    const view = IS_GEMINI ? saveView() : null; // 上に古い発言が読み込まれて高さが変わるので、元の位置はターンで覚える
    const per = new Map();
    const filesDone = new Set();
    const collect = () => {
      refreshTurns();
      liveTurns().forEach((e) => {
        const id = domTurnId(e);
        if (!id) return;
        if (!per.has(id)) per.set(id, []);
        mergeOrdered(per.get(id), scanTurn(e, id));
      });
      let n = 0; per.forEach((a) => (n += a.length));
      return n;
    };
    sc.scrollTop = 0;
    await sleep(400);
    try {
      for (let g = 0; g < 800; g++) {
        if (isCancelled()) return null;
        const n = collect();
        await expandCarousels(document, collect, isCancelled);
        await expandSeries(document, collect, isCancelled);
        for (const e of liveTurns()) {
          const id = domTurnId(e);
          if (!id || filesDone.has(id) || !(findFileCards(e).length || e.querySelector('button[aria-expanded="false"][aria-controls]'))) continue;
          filesDone.add(id);
          const top = sc.scrollTop;
          mergeOrdered(per.get(id) || per.set(id, []).get(id), await collectFiles(e, id, isCancelled));
          sc.scrollTop = top;
        }
        progress?.(n, (sc.scrollTop + sc.clientHeight) / sc.scrollHeight);
        if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) break;
        sc.scrollTop += Math.max(200, sc.clientHeight * 0.7);
        await sleep(350);
      }
      if (isCancelled()) return null;
      collect();
    } finally {
      if (IS_GEMINI) { if (view) await restoreView(view); } else sc.scrollTop = orig;
    }
    return per;
  }

  // ───────────────────────── 取得 ─────────────────────────
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/bmp': 'bmp' };

  let downloadController;
  const lastErrors = new Map();
  function responseName(header) {
    if (!header) return '';
    const ext = header.match(/(?:^|;)\s*filename\*=utf-8'[^']*'([^;]+)/i);
    if (ext) try { return decodeURIComponent(ext[1].trim()); } catch {}
    const m = header.match(/(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;]+))/i);
    return (m?.[1] || m?.[2] || '').trim();
  }
  async function fetchDirect(url, credentials, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.throwIfAborted();
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 30000);
    try {
      const res = await fetch(url, { credentials, signal: controller.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return { bytes: new Uint8Array(await res.arrayBuffer()),
        type: (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(),
        original: responseName(res.headers.get('content-disposition')) };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  // 1) ページから直接 2) 拡張機能のバックグラウンド経由（外部サイトは許可が必要）
  // 表示中の <img> を描き直して PNG にする（blob: がすでに破棄されている場合の代替。画素は表示されているものと同じ）
  async function bytesFromImg(url) {
    const img = [...document.images].find((i) => (i.currentSrc || i.src) === url && i.naturalWidth > 0);
    if (!img) throw new Error('image element not found');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    if (!blob) throw new Error('canvas export failed');
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/png' };
  }
  async function fetchBytes(url, signal) {
    if (/^(data|blob):/.test(url)) {
      try { return await fetchDirect(url, 'omit', signal); } catch (e) { if (!/^blob:/.test(url)) throw e; return bytesFromImg(url); }
    }
    // Gemini の画像は Cookie なしで取れることが多い。取れなければ拡張機能側（Cookie付き）で取り直す
    try { return await fetchDirect(url, !IS_GEMINI && OWN_HOST.test(url) ? 'include' : 'omit', signal); } catch { /* 次へ */ }
    return bgFetch(url, signal);
  }
  // 拡張機能側（background）で取得する。CORS の制限を受けず、ChatGPT・Gemini関連のホストには Cookie も送る
  async function bgFetch(url, signal) {
    signal?.throwIfAborted();
    const id = crypto.randomUUID();
    const abort = () => chrome.runtime.sendMessage({ type: 'abort-image', id }).catch(() => {});
    signal?.addEventListener('abort', abort);
    let r;
    try { r = await chrome.runtime.sendMessage({ type: 'fetch-image', url, id }); }
    finally { signal?.removeEventListener('abort', abort); }
    signal?.throwIfAborted();
    if (!r?.ok) {
      const err = new Error(r?.error || 'background fetch failed');
      err.needPermission = !!r?.needPermission;
      throw err;
    }
    const bin = atob(r.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, original: responseName(r.disposition), type: r.type.split(';')[0].trim().toLowerCase() };
  }

  function sniffExt(bytes, type) {
    const h = String.fromCharCode(...bytes.subarray(0, 64));
    if (h.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
    if (h.startsWith('\xff\xd8\xff')) return 'jpg';
    if (/^GIF8[79]a/.test(h)) return 'gif';
    if (h.startsWith('RIFF') && h.slice(8,12) === 'WEBP') return 'webp';
    if (h.startsWith('BM')) return 'bmp';
    if (h.slice(4,8) === 'ftyp' && /avi[fs]/.test(h.slice(8))) return 'avif';
    if (type === 'image/svg+xml' && new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'image/svg+xml').documentElement.localName === 'svg') return 'svg';
    return '';
  }
  async function checked(r) {
    const ext = sniffExt(r.bytes, r.type);
    if (!ext) throw new Error(L('invalidImage'));
    r.type = Object.keys(EXT).find(k => EXT[k] === ext);
    const size = await imageSize(r.bytes, r.type);
    if (!size.w && ext !== 'svg') throw new Error(L('invalidImage'));
    return Object.assign(r, size);
  }

  const labelOfTurn = (id) => turns.get(id)?.label || L('turnN', turnNo(id));
  // 「生成画像1」「Generated image」など中身を表さない代替テキストはファイル名に使わない
  const GENERIC_ALT = /^(生成(された)?画像|生成画像|generated image|uploaded image|output image|image|画像|写真|photo|picture)\s*\d*$/i;
  // ───────────────────────── 名前のテンプレート ─────────────────────────
  // {変数} と {変数:数字} で組み立てる。数字は、数値の変数なら桁数、文字の変数なら最大文字数。
  // 値が空の変数は、その直後の区切り（_ - . 空白）ごと省く。拡張子は自動で付く。既定のテンプレートは従来と同じ名前になる
  const TPL_DEFAULT = { file: 't{turn}_{code}_{n}_{label}', zip: '{site}_images_{date}_{time}_{conv}', folder: '{kindfolder}' };
  const TPL_VARS = ['original','id','width','height','format','created','hash','turn', 'n', 'seq', 'label', 'code', 'section', 'question', 'alt', 'kind', 'kindfolder', 'title', 'conv', 'date', 'time', 'site', 'count'];
  const TPL_ZIP_VARS = ['site', 'date', 'time', 'conv', 'title', 'count'];
  const TPL_PAD = { n: 2, seq: 3 };
  const TPL_MAX = { label: 50, code: 24, section: 40, question: 30, alt: 50, title: 40, conv: 8, kindfolder: 40, kind: 20, site: 20, date: 8, time: 4 };
  function expandTpl(tpl, vars, max = {}) {
    let dropLead = false;
    return String(tpl).split(/(\{\w+(?::\d+)?\})/).map((part, i) => {
      if (i % 2 === 0) {
        const lit = dropLead ? part.replace(/^[_\-. \u3000]/, '') : part;
        dropLead = false;
        return lit;
      }
      const [, name, num] = part.match(/^\{(\w+)(?::(\d+))?\}$/);
      let v = TPL_VARS.includes(name) ? vars[name] : '';
      if (typeof v === 'function') v = v();
      let out = '';
      if (v !== null && v !== undefined && v !== '') {
        out = typeof v === 'number' ? String(v).padStart(num ? Math.min(120, +num) : TPL_PAD[name] || 0, '0') : safe(v, num ? Math.min(120, +num) : max[name] ?? TPL_MAX[name] ?? 60);
      }
      dropLead = out === '';
      return out;
    }).join('');
  }
  const cleanSeg = (x) => x.replace(/[\\:*?"<>|\u0000-\u001f]/g, ' ').replace(/[\s\u3000]+/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 120);
  // 「/」でフォルダ分け。空の階層や「..」は取り除く
  const renderPath = (tpl, vars, max) => expandTpl(tpl, vars, max).split('/').map(cleanSeg).filter(Boolean).join('/');

  // 保存する画像の通し番号（選択順）。選択が変わるたびに作り直す
  let seqMap = new Map();
  const seqOf = (it) => seqMap.get(it.key) ?? items.indexOf(it) + 1;
  const stampParts = () => {
    const d = new Date(), z = (x) => String(x).padStart(2, '0');
    return { date: `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}`, time: `${z(d.getHours())}${z(d.getMinutes())}` };
  };

  function nameVars(it) {
    const raw = (it.caption || it.alt || '').trim();
    const alt = GENERIC_ALT.test(raw) ? '' : raw;
    const q = turns.get(it.turnId)?.label;
    const hasQ = q && q !== L('imageOnly') && safe(q, 30);
    let label, max = 50;
    if (it.fname) { label = it.fname.replace(/\.[^.]+$/, '') || 'file'; max = 60; }
    else if (it.noHead) { label = hasQ ? q : safe(alt, 30) ? alt : 'image'; max = 30; }
    else label = alt;
    return {
      vars: {
        original: it.output?.original || label, id: it.imageId || '',
        width: it.output?.w, height: it.output?.h, format: it.output?.ext,
        created: /^\d{4}-\d{2}-\d{2}/.test(it.createdAt || '') ? it.createdAt : '',
        hash: it.output?.hash,
        turn: turnNo(it.turnId),
        n: it.fname ? '' : it.idx ?? '',
        seq: seqOf(it),
        label,
        code: it.fname || it.noHead ? '' : it.code || '',
        section: it.section || '',
        question: labelOfTurn(it.turnId) || 'turn',
        alt: raw,
        kind: it.kind,
        kindfolder: KINDS[it.kind]?.folder || '',
        title: () => convTitle(),
        conv: convId().slice(0, 8),
        site: SITE,
        ...stampParts(),
      },
      max: { label: max, original: 120 },
    };
  }
  // 既定: 見出しあり t5_E1-a01_01_説明 ／ 見出しなし（生成画像など）t5_01_質問の冒頭
  function fileBase(it) {
    const { vars, max } = nameVars(it);
    return renderPath((settings.nameTpl || '').trim() || TPL_DEFAULT.file, vars, max) || renderPath(TPL_DEFAULT.file, vars, max) || 'image';
  }
  function folderOf(it) {
    const tpl = settings.folder === 'kind' ? '{kindfolder}' : settings.folder === 'turn' ? 't{turn:2}_{question:30}' : settings.folder === 'custom' ? settings.folderTpl || '' : '';
    if (!tpl.trim()) return '';
    const { vars, max } = nameVars(it);
    const path = renderPath(tpl, vars, max);
    return path ? path + '/' : '';
  }
  // ZIP名は「/」を使えない。取得した枚数 count も使える
  function zipName(count, retry) {
    const vars = { site: SITE, ...stampParts(), conv: convId().slice(0, 8), title: () => convTitle(), count };
    const name = renderPath(((settings.zipTpl || '').trim() || TPL_DEFAULT.zip).replace(/\//g, '_'), vars) || `${SITE}_images`;
    return `${name}${retry ? '_retry' : ''}.zip`;
  }

  async function imageSize(bytes, type) {
    try {
      const bmp = await createImageBitmap(new Blob([bytes], { type: type || 'image/png' }));
      const r = { w: bmp.width, h: bmp.height };
      bmp.close();
      return r;
    } catch { return {}; }
  }
  async function sha256(bytes) {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Gemini の元画像: 画面の画像（blob:）の大元のURLを、ページ側の記録（gemini_hook.js）に尋ねる
  let reqSeq = 0;
  function resolveRoots(ids) {
    return new Promise((resolve) => {
      const req = `r${++reqSeq}_${Date.now()}`;
      let t = 0;
      const done = (roots) => { window.removeEventListener('message', on); clearTimeout(t); resolve(roots); };
      const on = (e) => { const d = e.data; if ((e.source === window || !e.source) && d && d.cip === 'resolved' && d.req === req) done(d.roots || {}); };
      t = setTimeout(() => done({}), 3000);
      window.addEventListener('message', on);
      window.postMessage({ cip: 'resolve', req, ids }, '*');
    });
  }
  // 末尾を =d-I（ダウンロード用）に替える。Gemini 自身の「ダウンロード」と同じ取り方
  function originalUrl(root) {
    const u = new URL(root);
    if (/=[^=/]*$/.test(u.pathname)) u.pathname = u.pathname.replace(/=[^=/]*$/, '=d-I'); else u.pathname += '=d-I';
    u.searchParams.set('alr', 'yes');
    return u.toString();
  }
  // 1回の取得。ページから（Cookieあり → なし）、だめなら拡張機能側から（Cookie付き）。経過は trace に残す（URLは残さない）
  async function getHop(url, trace, signal) {
    for (const cred of ['include', 'omit']) {
      try {
        return await fetchDirect(url, cred, signal);
      } catch (e) { trace?.push(`page(${cred}) ${e.name || 'error'}`); }
    }
    try { return await bgFetch(url, signal); } catch (e) { trace?.push(`background ${e.message}`); throw e; }
  }
  // 画像は何段階かの取得で届く（途中の応答は次のURLを書いた文章、最後が画像）
  async function fetchChain(url, trace, signal) {
    let dispositionName = '';
    for (let hop = 1; hop <= 5; hop++) {
      const r = await getHop(url, trace, signal);
      trace?.push(`step ${hop}: ${r.type || '?'} ${r.bytes.length} bytes`);
      dispositionName = r.original || dispositionName;
      if (sniffExt(r.bytes, r.type)) return { ...r, original: dispositionName };
      if (r.bytes.length > 4000) throw new Error(L('invalidImage'));
      const next = new TextDecoder().decode(r.bytes).trim();
      if (!/^https:\/\/lh3\.(?:google|googleusercontent)\.com\//.test(next) || next.length > 4000) throw new Error('unexpected response');
      url = next;
    }
    throw new Error('too many steps');
  }
  async function fetchOriginal(it, trace, signal) {
    let root = '';
    if (/^blob:/.test(it.src)) {
      signal?.throwIfAborted();
      const img = it.originalId ? null : [...document.images].find((i) => (i.currentSrc || i.src) === it.src);
      const id = img?.dataset.cipId || it.originalId;
      if (!id) throw new Error(L('needReload'));
      root = (await resolveRoots([id]))[id] || '';
    } else root = it.src;
    if (!/^https:\/\/lh3\.googleusercontent\.com\/gg\//.test(root)) throw new Error('no original url');
    return fetchChain(originalUrl(root), trace, signal);
  }

  // 保存形式の変換（canvas で描き直す）。JPEGは透明部分を白にする。アニメーションGIFは変換しない
  const FORMATS = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  async function convertImage(bytes, type, fmt, quality) {
    const target = FORMATS[fmt];
    if (!target || type === target || type === 'image/gif') return { bytes, type };
    const bmp = await createImageBitmap(new Blob([bytes], { type }));
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d');
    if (target === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(bmp, 0, 0);
    bmp.close?.();
    const blob = await new Promise((res) => c.toBlob(res, target, quality));
    if (!blob || blob.type !== target) throw new Error('encode failed');
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: target };
  }

  async function fetchAll(rows, concurrency, onProgress, isCancelled, signal, strict = false) {
    const { format, quality, preferOriginal } = settings;
    const results = new Array(rows.length);
    let next = 0, done = 0;
    const worker = async () => {
      while (next < rows.length) {
        if (isCancelled()) return;
        const n = next++;
        const { it } = rows[n];
        try {
          let r, reason = '';
          const wants = IS_GEMINI && preferOriginal && it.kind === 'gen';
          if (wants) {
            try {
              r = await checked(await fetchOriginal(it, [], signal));
              if (!r.w || !r.h || r.w < it.previewW || r.h < it.previewH) throw new Error(L('smaller'));
              r.orig = true; r.hi = true;
            } catch (e) {
              r = null; reason = e.message;
              if (strict && fallbackKeys.has(it.key)) throw e;
            }
          }
          signal?.throwIfAborted();
          if (!r && it.full) {
            try { r = await checked(await fetchBytes(it.full, signal)); r.hi = true; }
            catch { /* Try display source */ }
          }
          signal?.throwIfAborted();
          if (!r) r = await checked(await fetchBytes(it.src, signal));
          if (format && format !== 'keep' && r.type !== 'image/gif') {
            try { Object.assign(r, await convertImage(r.bytes, r.type, format, (quality || 92) / 100)); }
            catch { throw new Error(L('convertError') + ' ' + format); }
          }
          results[n] = { ok: true, ...r, reason };
        } catch (e) { results[n] = { ok: false, error: e.message, needPermission: e.needPermission }; }
        if (isCancelled()) return;
        onProgress(++done, rows.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));
    return results;
  }

  // ───────────────────────── ZIP (無圧縮) ─────────────────────────
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
  })();

  function makeZip(files) {
    const enc = new TextEncoder();
    if (files.length >= 65535 || files.reduce((n,f) => n + 76 + 2 * enc.encode(f.name).length + f.bytes.length, 22) >= 0xffffffff) throw new Error(L('zipLimit'));
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const crc = f.crc ?? CRC(f.bytes);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, f.bytes.length, true); lh.setUint32(22, f.bytes.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.bytes);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, f.bytes.length, true); ch.setUint32(24, f.bytes.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + f.bytes.length;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  // ───────────────────────── 対応表 (Markdown) ─────────────────────────
  function buildIndex(rows, title = '') {
    const out = [`# ${L('idxTitle')}`, ''];
    if (title) out.push(`${L('idxConv', title)}  `);
    const cnt = KIND_ORDER.map((k) => [k, rows.filter((r) => r.it.kind === k).length]).filter(([, n]) => n);
    out.push(L('idxKinds', cnt.map(([k, n]) => L('idxKindCount', KINDS[k].label, n)).join(' / ') || '-'), '');
    let lastTurn = null, lastSec = null;
    for (const { it, file, dupOf, w, h } of rows) {
      const size = w && h ? `${w}×${h}` : '';
      if (it.turnId !== lastTurn) {
        if (lastTurn !== null) out.push('');
        const tm = fmtTime(turns.get(it.turnId)?.time, true);
        out.push(`## ${L('idxTurn', turnNo(it.turnId), tm ? L('idxTime', tm) : '', labelOfTurn(it.turnId))}`, '');
        lastTurn = it.turnId; lastSec = null;
      }
      if (it.section !== lastSec) { if (lastSec !== null) out.push(''); out.push(`### ${it.section}`, ''); lastSec = it.section; }
      const extra = [
        it.caption && L('idxCaption', it.caption),
        it.note && L('idxTag', it.note),
        it.link && L('idxLink', it.link),
        size && L('idxSize', size),
        dupOf && L('idxDupOf', dupOf),
      ].filter(Boolean).join(' / ');
      out.push(`- [${KINDS[it.kind].label}] \`${dupOf ? L('idxDup') : file}\` — ${it.alt || L('idxNoAlt')}${extra ? `  \n  ${extra}` : ''}`);
    }
    return out.join('\n') + '\n';
  }

  // ───────────────────────── 設定の保存 ─────────────────────────
  const DEFAULTS = {
    cols: 3,
    folder: 'kind',
    nameTpl: TPL_DEFAULT.file,
    zipTpl: TPL_DEFAULT.zip,
    folderTpl: TPL_DEFAULT.folder,
    dedupe: true,
    preferOriginal: true,
    format: 'keep',
    quality: 92,
    saveMode: 'zip',
    hideFab: false,
    show: { gen: true, web: true, link: true, upload: true },
    autoSelect: { gen: true, web: true, link: true, upload: false },
  };
  let settings = structuredClone(DEFAULTS);
  const STORE_KEY = 'cipSettings';
  const store = () => globalThis.chrome?.storage?.local;
  async function loadSettings() {
    try {
      const v = store() ? (await store().get(STORE_KEY))[STORE_KEY] : JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (v) settings = { ...structuredClone(DEFAULTS), ...v, show: { ...DEFAULTS.show, ...v.show }, autoSelect: { ...DEFAULTS.autoSelect, ...v.autoSelect } };
    } catch { /* 既定値のまま */ }
  }
  function saveSettings() {
    try {
      if (store()) store().set({ [STORE_KEY]: settings });
      else localStorage.setItem(STORE_KEY, JSON.stringify(settings));
    } catch { /* 無視 */ }
  }

  // ───────────────────────── 状態 ─────────────────────────
  let items = [];
  const selected = new Set();
  const expanded = new Set();
  const collapsedSec = new Set();
  let query = '';
  let visible = [];
  let lastClicked = null;
  let headerUpdaters = [];
  let lastPresent = '';
  let opToken = 0;
  let queue = [];
  let running = null; // 'turn' | 'all' | 'zip' | null

  function renumber() {
    items.sort((a, b) => turnNo(a.turnId) - turnNo(b.turnId));
    const c = new Map();
    items.forEach((it) => { const g = it.noHead ? `${it.turnId}|#` : `${it.turnId}|${it.section}`; it.idx = (c.get(g) || 0) + 1; c.set(g, it.idx); });
    const first = new Set();
    items.forEach((i) => { const k = srcKey(i.src); i.dup = first.has(k); first.add(k); });
  }

  function applyTurnItems(id, list, merge = false) {
    const prevList = items.filter((i) => i.turnId === id);
    const old = new Set(prevList.map((i) => i.key));
    if (merge && prevList.length) { const m = prevList.slice(); mergeOrdered(m, list); list = m; }
    items = items.filter((i) => i.turnId !== id).concat(list);
    renumber();
    list.forEach((i) => { if (!old.has(i.key) && !i.dup && settings.autoSelect[i.kind]) selected.add(i.key); });
    old.forEach((k) => { if (!list.some((i) => i.key === k)) { selected.delete(k); failed.delete(k); lastErrors.delete(k); fallbackKeys.delete(k); } });
    const t = turns.get(id);
    if (t) { t.state = 'done'; t.count = list.length; }
  }

  // ───────────────────────── アイコン ─────────────────────────
  const ICONS = {
    settings: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    zoom: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    jump: '<path d="M7 17L17 7M9 7h8v8"/>',
    reload: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
    selAll: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
    selNone: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
    invert: '<path d="M7 8h12l-3-3M17 16H5l3 3"/>',
    expand: '<path d="M6 9l6 6 6-6"/>',
    collapse: '<path d="M9 6l6 6-6 6"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.01"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    prev: '<path d="M15 6l-6 6 6 6"/>',
    next: '<path d="M9 6l6 6-6 6"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  };
  function icon(name, size = 16) {
    const span = document.createElement('span');
    span.className = 'ico';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
    return span;
  }

  // ───────────────────────── UI ─────────────────────────
  let refreshTplPreview = () => {};
  let optEl = null;
  let host, shadow, listEl, statusEl, progEl, panelEl, fab, chipsEl, btnAll, btnZip, warnBar, warnText, btnRetry, btnGrant, lb;
  const fallbackKeys = new Set();
  const failed = new Set(); // 保存に失敗した画像
  let permOrigins = []; // 許可があれば取れる配信元

  function showFailures(origins) {
    permOrigins = origins;
    warnText.textContent = [failed.size ? L('failText', failed.size) : '', fallbackKeys.size ? L('fallback', fallbackKeys.size) : '', ...new Set(lastErrors.values())].filter(Boolean).slice(0,4).join(' / ');
    btnGrant.style.display = origins.length ? '' : 'none';
    warnBar.classList.toggle('show', failed.size + fallbackKeys.size > 0);
  }

  // 色は変数にまとめ、ChatGPT側のテーマ（html.dark）に合わせて切り替える
  const STYLE = `
    :host{all:initial;font:13px/1.45 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",sans-serif;--bg:#fff;--fg:#1f1f1f;--mut:#6b6b6b;--line:#dcdcdc;--soft:#f4f5f4;--soft2:#e3f2ec;--btn:#f6f6f6;--btnh:#ebebeb;--acc:#10a37f;--accH:#0e8f70;--onAcc:#fff;--accTxt:#0a7558;--warnBg:#fff4d6;--warnFg:#6b4e00;--err:#c9302c;--fabBottom:96px}
    :host(.dark){--bg:#212121;--fg:#ececec;--mut:#a8a8a8;--line:#424242;--soft:#2a2a2a;--soft2:#24372f;--btn:#303030;--btnh:#3a3a3a;--accTxt:#5fd4ad;--warnBg:#4a3b10;--warnFg:#ffe39a;--err:#ff7b72}
    :host(.gemini){--acc:#1a73e8;--accH:#1765cc;--accTxt:#1558b0;--soft2:#e8f0fe;--fabBottom:140px}
    :host(.gemini.dark){--bg:#1e1f20;--soft:#282a2c;--btn:#2d2f31;--btnh:#3a3c3f;--line:#444746;--acc:#8ab4f8;--accH:#aecbfa;--onAcc:#062e6f;--accTxt:#8ab4f8;--soft2:#2b3a55}
    *{box-sizing:border-box;font:13px/1.45 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",sans-serif}
    button,select,input{font:inherit;color:inherit}
    :focus-visible{outline:2px solid var(--acc);outline-offset:2px}
    .ico{display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0}
    .b,.ib,.pill,.fab{display:inline-flex;align-items:center;justify-content:center;gap:5px}
    .fab{position:fixed;right:16px;bottom:var(--fabBottom);z-index:2147483646;height:36px;padding:0 14px;border-radius:999px;border:0;background:var(--acc);color:var(--onAcc);cursor:pointer;box-shadow:0 2px 10px #0004;font-size:13px;font-weight:600;letter-spacing:.02em;white-space:nowrap}
    .fab:hover{background:var(--accH)}
    .fab.hide{display:none}
    .panel{position:fixed;right:12px;top:12px;bottom:12px;width:480px;max-width:calc(100vw - 24px);z-index:2147483647;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:12px;box-shadow:0 8px 32px #0005;display:none;flex-direction:column;overflow:hidden}
    .panel.open{display:flex}
    header{padding:10px 12px 8px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:7px}
    .r1,.r2{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .r1{flex-wrap:nowrap}
    .sp{flex:1}
    .title{font-size:14px;font-weight:700;white-space:nowrap}
    .b{min-height:30px;padding:4px 10px;border:1px solid var(--line);border-radius:6px;background:var(--btn);cursor:pointer;white-space:nowrap}
    .b:hover{background:var(--btnh)}
    .b:disabled{opacity:.5;cursor:default}
    .b.ic{padding:4px 8px;min-width:32px}
    .b.act{background:var(--soft2);border-color:var(--acc)}
    .pri{background:var(--acc);color:var(--onAcc);border-color:var(--acc)}
    .pri:hover{background:var(--accH)}
    .stop{background:#d9534f;color:#fff;border-color:#d9534f}
    .stop:hover{background:#c9302c}
    .grp{display:inline-flex}
    .grp .b{border-radius:0;margin-left:-1px}
    .grp .b:first-child{border-radius:6px 0 0 6px;margin-left:0}
    .grp .b:last-child{border-radius:0 6px 6px 0}
    select.b{padding:4px 6px}
    .qw{flex:1;min-width:100px;position:relative;display:flex}
    .qw .ico{position:absolute;left:8px;top:50%;transform:translateY(-50%);color:var(--mut);pointer-events:none}
    .q{flex:1;min-width:0;min-height:30px;padding:4px 8px 4px 28px;border:1px solid var(--line);border-radius:6px;background:transparent}
    .q::placeholder{color:var(--mut)}
    .chips{display:flex;gap:6px;flex-wrap:wrap}
    .chips:empty{display:none}
    .chip{display:inline-flex;align-items:center;gap:5px;min-height:28px;padding:2px 10px 2px 8px;border:1px solid var(--c);border-radius:999px;background:transparent;cursor:pointer;white-space:nowrap}
    .chip i{width:9px;height:9px;border-radius:50%;background:var(--c)}
    .chip b{font-weight:400;color:var(--mut);font-size:12px}
    .chip.on{background:color-mix(in srgb,var(--c) 16%,var(--bg))}
    .chip:not(.on){color:var(--mut);border-style:dashed}
    .chip:not(.on) i{background:transparent;border:1.5px solid var(--c)}
    .list{flex:1;overflow:auto;padding:6px 10px 12px}
    .turn{margin:4px 0 2px;padding:6px 8px 6px 4px;background:var(--soft);border:1px solid transparent;border-radius:8px;display:flex;gap:6px;align-items:center;position:relative;cursor:pointer}
    .turn.open{position:sticky;top:0;z-index:2}
    .turn:hover{border-color:color-mix(in srgb,var(--acc) 55%,transparent)}
    .turn.open{background:var(--soft2)}
    .turn.loading{background:linear-gradient(90deg,var(--soft2) 0%,var(--soft) 50%,var(--soft2) 100%);background-size:200% 100%;animation:sh 1.2s linear infinite}
    @keyframes sh{to{background-position:-200% 0}}
    .chev{flex:none;width:14px;color:var(--mut);transition:transform .15s}
    .chev.off{visibility:hidden}
    .turn.away{background:var(--bg);border:1px dashed var(--line)}
    .turn.away .tx{color:var(--mut)}
    .pill.away{color:var(--mut);border:1px solid var(--line);gap:2px}
    .turn.open .chev{transform:rotate(90deg)}
    .turn .no{color:var(--accTxt);font-weight:700;flex:none;min-width:1.4em;text-align:right;align-self:flex-start}
    .turn input{flex:none;margin:0;width:16px;height:16px;accent-color:var(--acc)}
    .turn input.ph{visibility:hidden}
    .tx{flex:1;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
    .tx time{color:var(--accTxt);font-size:12px;margin-right:6px;font-variant-numeric:tabular-nums}
    .turn.open .tx{font-weight:600}
    .kinds{display:inline-flex;gap:6px;flex:none;font-size:12px;color:var(--mut);font-variant-numeric:tabular-nums}
    .kinds span{display:inline-flex;align-items:center;gap:3px}
    .kinds i{width:8px;height:8px;border-radius:50%}
    .pill{flex:none;min-width:52px;text-align:center;font-size:12px;padding:1px 8px;border-radius:999px;font-variant-numeric:tabular-nums;white-space:nowrap}
    .pill.sel{background:var(--acc);color:var(--onAcc)}
    .pill.part{background:color-mix(in srgb,var(--acc) 22%,var(--bg));color:var(--accTxt)}
    .pill.none{color:var(--accTxt);border:1px solid color-mix(in srgb,var(--acc) 55%,transparent)}
    .pill.zero{color:var(--mut);border:1px dashed var(--line)}
    .pill.wait{color:var(--mut);border:1px solid var(--line)}
    .pill.err{color:var(--err);border:1px solid var(--err)}
    .spin{width:11px;height:11px;border:2px solid color-mix(in srgb,var(--acc) 30%,transparent);border-top-color:var(--acc);border-radius:50%;animation:rt .7s linear infinite;display:inline-block;vertical-align:-1px;margin-right:4px}
    @keyframes rt{to{transform:rotate(360deg)}}
    .ib{flex:none;border:0;background:transparent;color:var(--mut);cursor:pointer;width:26px;height:26px;border-radius:5px;padding:0;opacity:0}
    .turn:hover .ib,.turn.open .ib,.turn:focus-within .ib,.ib:focus-visible{opacity:1}
    .ib:hover{background:color-mix(in srgb,var(--fg) 8%,transparent);color:var(--fg)}
    .sec{margin:8px 0 4px;font-weight:600;display:flex;gap:6px;align-items:flex-start}
    .sec input{accent-color:var(--acc)}
    .tg{cursor:pointer;user-select:none;width:14px;flex:none;color:var(--mut);padding-top:2px}
    .tg .ico{transition:transform .15s}.tg.open .ico{transform:rotate(90deg)}
    .lbl{flex:1;cursor:pointer;min-width:0;overflow-wrap:anywhere}
    .cnt{font-weight:400;color:var(--mut);white-space:nowrap;flex:none;font-size:12px}
    .body{margin:0 0 10px 26px}
    .grid{display:grid;grid-template-columns:repeat(var(--cols,3),minmax(0,1fr));gap:8px}
    .card{position:relative;border:2px solid var(--line);border-radius:8px;overflow:hidden;cursor:pointer;background:var(--soft);display:flex;flex-direction:column;user-select:none}
    .card:hover{border-color:color-mix(in srgb,var(--acc) 50%,var(--line))}
    .card.on{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc)}
    .card.fail{border-color:var(--err)}
    .th{background:color-mix(in srgb,var(--fg) 6%,var(--bg));aspect-ratio:4/3;display:flex}
    .th img{width:100%;height:100%;object-fit:contain;display:block}
    .card .cb{position:absolute;top:4px;left:4px;width:20px;height:20px;margin:0;accent-color:var(--acc);cursor:pointer}
    .badge{position:absolute;top:5px;right:5px;font-size:11px;padding:1px 7px;border-radius:999px;pointer-events:none;background:color-mix(in srgb,var(--c) 18%,var(--bg));color:color-mix(in srgb,var(--c) 62%,var(--fg));border:1px solid color-mix(in srgb,var(--c) 45%,var(--bg))}
    .fbadge{position:absolute;left:4px;bottom:calc(2.9em + 12px);padding:3px;border-radius:999px;background:var(--err);color:#fff;display:flex}
    .zoom{position:absolute;right:5px;bottom:calc(2.9em + 12px);width:28px;height:28px;border:0;border-radius:6px;background:#000b;color:#fff;cursor:zoom-in;opacity:0;transition:opacity .15s;padding:0;display:flex;align-items:center;justify-content:center}
    .card:hover .zoom,.card:focus-within .zoom{opacity:1}
    .card .n{font-size:12px;line-height:1.3;padding:4px 6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.9em}
    .none{color:var(--mut);font-size:12px;padding:4px 0 8px}
    .prog{height:3px;background:var(--acc);width:0;transition:width .2s}
    .prog.hide{opacity:0}
    footer{padding:8px 12px;border-top:1px solid var(--line);display:flex;gap:8px;align-items:center}
    .st{flex:1;color:var(--mut);min-width:0;font-size:12px;font-variant-numeric:tabular-nums}
    .warn{display:none;margin:0 12px 8px;padding:6px 6px 6px 10px;border-radius:8px;background:var(--warnBg);color:var(--warnFg);font-size:12px;gap:6px;align-items:center}
    .warn.show{display:flex}
    .warn span{flex:1}
    .empty{padding:32px 8px;color:var(--mut);text-align:center}
    .optg{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;align-items:center;padding:8px;border-radius:8px;background:var(--soft);font-size:12px}
    .optg.hide{display:none}
    .optg .col{display:flex;flex-direction:column;gap:4px;min-width:0}
    .tpl{box-sizing:border-box;width:100%;min-height:28px;padding:3px 6px;border:1px solid var(--line);border-radius:6px;background:transparent;color:var(--fg);font:12px ui-monospace,Consolas,monospace}
    .tpl[hidden]{display:none}
    .mode{min-width:0;max-width:112px;padding:0 4px;cursor:pointer}
    .row2{display:flex;gap:6px;align-items:center}
    .tpl.q2{width:64px;flex:none}
    .prev[hidden]{display:none}
    .prev.chk{max-height:240px;overflow:auto}
    .tplx{grid-column:1/-1;display:flex;flex-direction:column;gap:6px}
    .vars{display:flex;flex-wrap:wrap;gap:4px}
    .var{padding:1px 7px;border:1px solid var(--line);border-radius:999px;background:var(--btn);color:var(--fg);font:11px ui-monospace,Consolas,monospace;cursor:pointer}
    .var:hover{background:var(--btnh)}
    .hint{color:var(--mut);font-size:11px;line-height:1.5;overflow-wrap:anywhere}
    .hint.tplw{color:var(--err)}
    .hint.tplw:empty{display:none}
    .prev{padding:4px 6px;border-radius:6px;background:var(--bg);font:11px ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
    .optg label{display:inline-flex;gap:4px;align-items:center;margin-right:10px;cursor:pointer}
    .lb{position:fixed;inset:0;z-index:2147483647;background:#000d;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:20px}
    .lb.open{display:flex}
    .lb img{max-width:92vw;max-height:76vh;object-fit:contain;background:#fff1}
    .lb .info{color:#eee;max-width:92vw;text-align:center;font-size:12px;line-height:1.5;overflow-wrap:anywhere}
    .lb .info a{color:#8cc8ff}
    .lb .ctl{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
    .lb .b{background:#333;color:#fff;border-color:#666}
    .lb .b.sel{background:var(--acc);border-color:var(--acc);color:var(--onAcc)}`;

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    if (props.title && (tag === 'button' || tag === 'select' || tag === 'input')) e.setAttribute('aria-label', props.title);
    kids.forEach((k) => k != null && e.append(k));
    return e;
  }
  const convTitle = () => {
    if (IS_GEMINI) {
      const t = txt(document.querySelector('.conversation.selected .conversation-title, .selected .conversation-title'));
      return t || (document.title || '').replace(/\s*[-|–]?\s*(Google\s+)?Gemini\s*$/i, '').trim();
    }
    return (document.title || '').replace(/\s*[-|–]\s*ChatGPT\s*$/i, '').trim();
  };
  const status = (m) => { if (statusEl) statusEl.textContent = m; };
  const progress = (r) => {
    if (!progEl) return;
    progEl.classList.toggle('hide', r == null);
    progEl.style.width = r == null ? '0' : `${Math.round(r * 100)}%`;
    progEl.setAttribute('aria-valuenow', r == null ? 0 : Math.round(r * 100));
  };
  // ChatGPTのテーマ（html の dark / light クラス）に合わせる。判断できなければOSの設定
  function syncTheme() {
    const c = document.documentElement.classList;
    let dark = c.contains('dark') || (!c.contains('light') && matchMedia('(prefers-color-scheme: dark)').matches);
    if (IS_GEMINI) {
      // Gemini はテーマ用のクラス名が頼りにならないので、実際の背景色の明るさで判断する
      const lum = (e) => {
        const m = e && getComputedStyle(e).backgroundColor.match(/[\d.]+/g);
        return m && !(m.length > 3 && +m[3] === 0) ? 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2] : null;
      };
      const v = lum(document.body) ?? lum(document.documentElement);
      if (v != null) dark = v < 128;
    }
    host?.classList.toggle('dark', dark);
    host?.classList.toggle('gemini', IS_GEMINI);
  }

  async function buildUI() {
    await loadSettings();
    host = el('div');
    shadow = host.attachShadow({ mode: 'open' });
    shadow.append(el('style', { textContent: STYLE }));
    fab = el('button', { className: 'fab', textContent: L('fabLabel'), title: L('fabTitle') });
    panelEl = el('div', { className: 'panel' });

    const btnClose = el('button', { className: 'b ic', title: L('close') }, icon('close'));
    btnAll = el('button', { className: 'b pri' });
    const btnSelAll = el('button', { className: 'b ic', title: L('selAll') }, icon('selAll'));
    const btnNone = el('button', { className: 'b ic', title: L('selNoneAll') }, icon('selNone'));
    const btnInvert = el('button', { className: 'b ic', title: L('selInvert') }, icon('invert'));
    const btnUnfold = el('button', { className: 'b ic', title: L('unfoldAll') }, icon('expand'));
    const btnFold = el('button', { className: 'b ic', title: L('foldAll') }, icon('collapse'));
    const colSel = el('select', { className: 'b', title: L('columns') });
    settings.cols = Math.min(4, Math.max(2, settings.cols));
    [2, 3, 4].forEach((n) => colSel.append(el('option', { value: n, textContent: L('colsN', n), selected: n === settings.cols })));
    const q = el('input', { className: 'q', type: 'search', placeholder: L('searchPh'), title: L('searchPh') });
    chipsEl = el('div', { className: 'chips' });

    const folderSel = el('select', { className: 'b' });
    [['kind', L('folderKind')], ['turn', L('folderTurn')], ['none', L('folderNone')], ['custom', L('folderCustom')]].forEach(([v, label]) =>
      folderSel.append(el('option', { value: v, textContent: label, selected: settings.folder === v })));
    const dedupeCb = el('input', { type: 'checkbox', checked: settings.dedupe });
    const origCb = el('input', { type: 'checkbox', checked: settings.preferOriginal });
    const fmtSel = el('select', { className: 'b' });
    [['keep', L('fmtKeep')], ['jpeg', 'JPEG'], ['png', 'PNG'], ['webp', 'WebP']].forEach(([v, t]) => fmtSel.append(el('option', { value: v, textContent: t, selected: settings.format === v })));
    const qIn = el('input', { className: 'tpl q2', type: 'number', min: 50, max: 100, value: settings.quality, title: L('optQuality') });
    qIn.hidden = !['jpeg', 'webp'].includes(settings.format);
    fmtSel.onchange = () => { settings.format = fmtSel.value; qIn.hidden = !['jpeg', 'webp'].includes(settings.format); saveSettings(); };
    qIn.oninput = () => { settings.quality = Math.min(100, Math.max(50, Math.round(+qIn.value) || 92)); saveSettings(); };
    const hideFabCb = el('input', { type: 'checkbox', checked: settings.hideFab });
    const autoBox = el('span');
    KIND_ORDER.forEach((k) => {
      const cb = el('input', { type: 'checkbox', checked: settings.autoSelect[k] });
      cb.onchange = () => { settings.autoSelect[k] = cb.checked; saveSettings(); };
      autoBox.append(el('label', { title: KINDS[k].desc }, cb, KINDS[k].label));
    });
    // 名前のテンプレート
    const tplIn = (value, ph) => el('input', { className: 'tpl', type: 'text', spellcheck: false, value, placeholder: ph });
    const tplFolder = tplIn(settings.folderTpl, TPL_DEFAULT.folder);
    const tplFile = tplIn(settings.nameTpl, TPL_DEFAULT.file);
    const tplZip = tplIn(settings.zipTpl, TPL_DEFAULT.zip);
    tplFolder.hidden = settings.folder !== 'custom';
    const tplVarsEl = el('div', { className: 'vars' });
    const tplWarn = el('div', { className: 'hint tplw' });
    const tplPrev = el('div', { className: 'prev' });
    const btnTplReset = el('button', { className: 'b', textContent: L('tplReset') });
    let lastTpl = null, tplTimer = 0;
    const unknownIn = (tpl, known) => [...new Set([...String(tpl).matchAll(/\{(\w+)(?::\d+)?\}/g)].map((m) => m[1]))].filter((n) => !known.includes(n));
    refreshTplPreview = () => {
      if (optEl?.classList.contains('hide') !== false) return; // 設定欄が開いているときだけ
      const it = items.find((i) => selected.has(i.key)) || items[0];
      const bad = [
        ...unknownIn(settings.nameTpl, TPL_VARS), ...(settings.folder === 'custom' ? unknownIn(settings.folderTpl, TPL_VARS) : []),
        ...unknownIn(settings.zipTpl, TPL_ZIP_VARS),
      ];
      tplWarn.textContent = bad.length ? L('tplUnknown', [...new Set(bad)].map((n) => `{${n}}`).join(' ')) : '';
      tplPrev.textContent = `ZIP: ${zipName(selected.size || items.length, false)}\n${it ? `${L('tplSample')}: ${folderOf(it)}${fileBase(it)}.ext` : L('tplNoSample')}`;
    };
    const onTpl = () => {
      settings.folderTpl = tplFolder.value; settings.nameTpl = tplFile.value; settings.zipTpl = tplZip.value;
      saveSettings(); refreshTplPreview();
      clearTimeout(tplTimer); tplTimer = setTimeout(() => render(), 250); // 画像カードに表示している保存名を更新
    };
    [tplFolder, tplFile, tplZip].forEach((t) => { t.oninput = onTpl; t.onfocus = () => { lastTpl = t; }; });
    TPL_VARS.forEach((v) => {
      const b = el('button', { className: 'var', type: 'button', textContent: `{${v}}`, title: L('tplVar_' + v) });
      b.onmousedown = (e) => e.preventDefault(); // 入力欄のカーソル位置を保つ
      b.onclick = () => {
        let t = lastTpl || tplFile;
        if (t === tplFolder && tplFolder.hidden) t = tplFile;
        const a = t.selectionStart ?? t.value.length, z = t.selectionEnd ?? t.value.length;
        t.setRangeText(`{${v}}`, a, z, 'end');
        onTpl(); t.focus();
      };
      tplVarsEl.append(b);
    });
    btnTplReset.onclick = () => { tplFolder.value = TPL_DEFAULT.folder; tplFile.value = TPL_DEFAULT.file; tplZip.value = TPL_DEFAULT.zip; onTpl(); };

    const preset = el('select', { title: L('preset') });
    for (const [k,v] of Object.entries({preset:'',standard:TPL_DEFAULT.file,sourceName:'{original}',organized:'{site}_{turn:3}_{n}_{label}',assetName:'{label}_{width}x{height}_{hash}',simpleName:'{turn:3}_{n}'}))
      preset.append(el('option', {value:v, textContent:L(k)}));
    preset.onchange = () => { if (preset.value) { tplFile.value = preset.value; onTpl(); preset.selectedIndex = 0; } };
    const btnOptions = el('button', { className: 'b', textContent: L('allowExternal') });
    const btnDiag = el('button', { className: 'b', textContent: L('diagCopy') });
    const chkOut = el('div', { className: 'prev chk', hidden: true });
    const btnGear = el('button', { className: 'b ic', title: L('settings') }, icon('settings'));
    const opt = el('div', { className: 'optg hide' },
        el('span', { textContent: L('optFolder') }), el('span', { className: 'col' }, folderSel, tplFolder),
        el('span', { textContent: L('optFileName') }), el('span', {className:'col'}, preset, tplFile),
        el('span', { textContent: L('optZipName') }), tplZip,
        el('div', { className: 'tplx' }, tplVarsEl, el('div', { className: 'hint', textContent: L('tplHint') }), el('div', { className: 'hint', textContent: L('tplZipNote') }), tplWarn, tplPrev, el('div', {}, btnTplReset)),
        el('span', { textContent: L('optAutoSel') }), autoBox,
        el('span', { textContent: L('optDup') }), el('label', {}, dedupeCb, L('optDupLabel')),
        ...(IS_GEMINI ? [el('span', { textContent: L('optOriginal') }), el('label', {}, origCb, L('optOriginalLabel'))] : []),
        el('span', { textContent: L('optFormat') }), el('span', { className: 'col' }, el('span', { className: 'row2' }, fmtSel, qIn), el('div', { className: 'hint', textContent: L('fmtHint') })),
        el('span', { textContent: L('optButton') }), el('label', {}, hideFabCb, L('optHideFab')),
        el('span', { textContent: L('optPerm') }), el('span', {}, btnOptions),
        el('span', { textContent: L('optDiag') }), el('span', {}, btnDiag),
        el('div', { className: 'tplx' }, chkOut));
    optEl = opt;
    btnGear.onclick = () => { const on = opt.classList.toggle('hide'); btnGear.classList.toggle('act', !on); refreshTplPreview(); };

    const head = el('header', {},
      el('div', { className: 'r1' }, el('span', { className: 'title', textContent: 'Image Picker' }), el('span', { className: 'sp' }), btnGear, btnClose),
      el('div', { className: 'r1' }, btnAll, el('span', { className: 'qw' }, icon('search', 14), q)),
      chipsEl,
      el('div', { className: 'r2' },
        el('span', { className: 'grp' }, btnSelAll, btnNone, btnInvert),
        el('span', { className: 'grp' }, btnUnfold, btnFold),
        el('span', { className: 'sp' }), colSel),
      opt);
    listEl = el('div', { className: 'list' });
    // 保存に失敗した画像があるときだけ出る帯: 再試行 / 配信元サイトの許可
    btnRetry = el('button', { className: 'b', textContent: L('retry') });
    btnGrant = el('button', { className: 'b pri', textContent: L('allowSites') });
    warnText = el('span');
    warnBar = el('div', { className: 'warn', role: 'alert' }, icon('warn'), warnText, btnRetry, btnGrant);
    statusEl = el('div', { className: 'st', role: 'status' });
    statusEl.setAttribute('aria-live', 'polite');
    progEl = el('div', { className: 'prog hide', role: 'progressbar' });
    progEl.setAttribute('aria-valuemin', '0');
    progEl.setAttribute('aria-valuemax', '100');
    const btnCopy = el('button', { className: 'b ic', title: L('copyIndex') }, icon('copy'));
    btnZip = el('button', { className: 'b pri' });
    const modeSel = el('select', { className: 'b mode', title: L('modeTitle') });
    [['zip', L('modeZip')], ['files', L('modeFiles')]].forEach(([v, t]) => modeSel.append(el('option', { value: v, textContent: t, selected: settings.saveMode === v })));
    modeSel.onchange = () => { settings.saveMode = modeSel.value; saveSettings(); updateZipLabel(); };
    panelEl.append(head, listEl, warnBar, progEl, el('footer', {}, statusEl, btnCopy, modeSel, btnZip));
    lb = buildLightbox();
    shadow.append(fab, panelEl, lb.node);
    document.documentElement.append(host);
    fab.classList.toggle('hide', settings.hideFab);
    syncTheme();
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    if (document.body) new MutationObserver(syncTheme).observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTheme);

    fab.onclick = togglePanel;
    btnClose.onclick = togglePanel;
    btnAll.onclick = () => (running === 'all' || running === 'turn' || running === 'jump' ? cancelOps() : runAll());
    btnSelAll.onclick = () => { visible.forEach((i) => selected.add(i.key)); render(); };
    btnNone.onclick = () => { selected.clear(); render(); };
    btnInvert.onclick = () => { visible.forEach((i) => (selected.has(i.key) ? selected.delete(i.key) : selected.add(i.key))); render(); };
    btnFold.onclick = () => { expanded.clear(); render(); };
    btnUnfold.onclick = () => { turns.forEach((t) => t.state === 'done' && t.count && expanded.add(t.id)); render(); };
    colSel.onchange = () => { settings.cols = +colSel.value; saveSettings(); listEl.style.setProperty('--cols', settings.cols); };
    let qt;
    q.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { query = q.value.trim().toLowerCase(); render(); }, 150); };
    folderSel.onchange = () => { settings.folder = folderSel.value; saveSettings(); tplFolder.hidden = folderSel.value !== 'custom'; refreshTplPreview(); render(); };
    dedupeCb.onchange = () => { settings.dedupe = dedupeCb.checked; saveSettings(); render(); };
    origCb.onchange = () => { settings.preferOriginal = origCb.checked; saveSettings(); };
    hideFabCb.onchange = () => { settings.hideFab = hideFabCb.checked; saveSettings(); fab.classList.toggle('hide', settings.hideFab); };
    const openOptions = (origins) => { try { chrome.runtime.sendMessage({ type: 'open-options', origins }); } catch { /* テスト環境 */ } };
    btnOptions.onclick = () => openOptions();
    btnDiag.onclick = async () => {
      chkOut.hidden = false;
      chkOut.textContent = L('checking');
      let text = '';
      try { text = `${diagInfo()}\n${await selfCheck()}`; } catch (e) { text = String(e); }
      chkOut.textContent = text;
      try { await navigator.clipboard.writeText(text); status(L('diagDone')); } catch { /* コピーできなくても画面には出る */ }
      flash(btnDiag);
    };
    btnGrant.onclick = () => openOptions(permOrigins);
    btnRetry.onclick = () => { if (!running) runZip(new Set([...failed, ...fallbackKeys])); };
    btnCopy.onclick = async () => {
      const rows = selectedRows();
      if (!rows.length) return;
      await navigator.clipboard.writeText(buildIndex(rows.map((r) => ({ ...r, file: folderOf(r.it) + r.file })), convTitle()));
      flash(btnCopy);
    };
    btnZip.onclick = () => (running === 'zip' ? cancelOps() : runZip());

    try {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg?.type === 'toggle-panel') togglePanel();
        if (msg?.type === 'permission-granted') btnGrant.style.display = 'none';
      });
    } catch { /* テスト環境 */ }
    window.addEventListener('keydown', onKey, true);
    watchNavigation();
    setInterval(() => {
      if (!panelEl.classList.contains('open') || running) return;
      if (IS_GEMINI) syncTheme();
      if (refreshTurns() || [...presentIds()].join() !== lastPresent) render();
    }, 1500);
    updateButtons();
    render();
  }

  // Gemini の画面構造は予告なく変わるので、読み取れなかったときに状況を共有できるよう、構造だけをまとめる
  // （会話の文章・画像のURL全体・会話IDは含めない）
  function diagInfo() {
    const count = (q) => document.querySelectorAll(q).length;
    const brief = (u) => {
      if (/^(blob|data):/.test(u)) return u.slice(0, u.indexOf(':') + 1) + '…';
      try {
        const x = new URL(u, location.href);
        const seg = x.pathname.split('/').filter(Boolean)[0] || '';
        return `${x.host}/${seg}/…${x.pathname.match(/=[^=/]*$/)?.[0] || ''}${x.search ? '?…' : ''}`;
      } catch { return '?'; }
    };
    const chain = (e) => {
      const a = [];
      for (let p = e, d = 0; p && p !== document.body && d < 7; p = p.parentElement, d++) a.push(p.tagName.toLowerCase() + (p.classList[0] ? '.' + p.classList[0] : ''));
      return a.join(' < ');
    };
    const sc = findScroller();
    const out = [
      `Image Picker ${globalThis.chrome?.runtime?.getManifest?.().version || ''} / ${SITE} / ${location.pathname.replace(/[\w-]{8,}/g, '<id>')}`,
      `selectors: turn(${SEL.turn})=${count(SEL.turn)} user(${SEL.userUnit})=${count(SEL.userUnit)} model-response=${count('model-response')} infinite-scroller=${count('infinite-scroller')} generated-image=${count('generated-image')} single-image=${count('single-image')}`,
      `turns: ${rawTurns().length} / listed ${turnOrder.length} / convId ${convId() ? 'yes' : 'no'}`,
      `scroller: ${sc?.tagName?.toLowerCase()}.${sc?.classList?.[0] || ''} scrollTop=${Math.round(sc?.scrollTop || 0)} scrollHeight=${sc?.scrollHeight}`,
      `theme: dark=${host?.classList.contains('dark')}`,
      `hook: ${document.documentElement.dataset.cipHook ? 'active' : 'missing'} / blob images ${document.querySelectorAll('img[src^="blob:"]').length}, with original id ${document.querySelectorAll('img[data-cip-id]').length} / preferOriginal=${settings.preferOriginal}`,
    ];
    rawTurns().slice(0, 8).forEach((e, i) => {
      const id = domTurnId(e);
      const found = scanTurn(e, id);
      out.push(`#${i + 1} key=${e.id ? 'id-attr' : 'generated'} label=${domLabel(e).length}字 imgs(all)=${e.querySelectorAll('img').length} found=${found.length}`);
      found.slice(0, 6).forEach((it) => out.push(`   ${it.kind} ${brief(it.src)}${it.full ? ' → ' + brief(it.full) : ''}`));
      if (!found.length) [...e.querySelectorAll('img')].slice(0, 4).forEach((im) => out.push(`   (skipped) ${brief(im.currentSrc || im.src)} ${Math.round(im.getBoundingClientRect().width)}px ${chain(im)}`));
      else [...e.querySelectorAll('img')].slice(0, 2).forEach((im) => out.push(`   path: ${chain(im)}`));
    });
    return out.join('\n');
  }

  // 動作チェック。どこまで読み取れているかを一覧にする（失敗した場所が分かる）。画像のURLや会話の文章は含めない
  async function selfCheck() {
    const lines = [];
    const add = (ok, label, detail = '') => lines.push(`${ok === null ? '・' : ok ? '✓' : '✗'} ${label}${detail ? ': ' + detail : ''}`);
    const els = rawTurns();
    add(els.length > 0, 'turns found', String(els.length));
    add(els.length ? domLabel(els[0]).length > 0 : null, 'question text read (first turn)', els.length ? `${domLabel(els[0]).length} chars` : '');
    const sc = findScroller();
    add(!!sc && sc.scrollHeight > sc.clientHeight, 'scroller', sc ? `${sc.tagName.toLowerCase()} scrollHeight=${sc.scrollHeight} clientHeight=${sc.clientHeight}` : 'none');
    let total = 0;
    const kinds = {};
    els.slice(0, 30).forEach((e) => scanTurn(e, domTurnId(e)).forEach((it) => { total++; kinds[it.kind] = (kinds[it.kind] || 0) + 1; }));
    add(total > 0 ? true : null, 'images found (first 30 turns)', `${total} ${JSON.stringify(kinds)}`);
    for (const t of ['image/jpeg', 'image/webp', 'image/png']) {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 2;
        const b = await new Promise((res) => c.toBlob(res, t, 0.9));
        add(!!b && b.type === t, `can encode ${t}`);
      } catch (e) { add(false, `can encode ${t}`, e.message); }
    }
    if (IS_GEMINI) {
      const hook = !!document.documentElement.dataset.cipHook;
      add(hook, 'page hook active', hook ? '' : 'reload the Gemini tab');
      const blobs = [...document.querySelectorAll('generated-image img')].filter((i) => (i.currentSrc || i.src).startsWith('blob:'));
      const withId = blobs.filter((i) => i.dataset.cipId);
      add(blobs.length ? withId.length === blobs.length : null, 'generated images with original id', `${withId.length}/${blobs.length}`);
      if (withId.length) {
        const trace = [];
        try {
          const r = await checked(await fetchOriginal({ src: withId[0].currentSrc || withId[0].src }, trace));
          add(true, 'original fetch (1st image)', `${r.type} ${r.w}x${r.h} ${r.bytes.length} bytes`);
        } catch (e) { add(false, 'original fetch (1st image)', e.message); }
        trace.forEach((t) => lines.push(`    ${t}`));
      }
    } else {
      let okc = false;
      try { okc = await syncConversation(); } catch { /* ✗ と表示 */ }
      add(okc, 'conversation data (API)');
    }
    return lines.join('\n');
  }

  function flash(btn) { btn.classList.add('act'); setTimeout(() => btn.classList.remove('act'), 900); }

  async function togglePanel() {
    const open = panelEl.classList.toggle('open');
    if (!open) return;
    syncTheme();
    refreshTurns();
    render();
    if (convId() && (conv.id !== convId() || Date.now() - conv.lastSync > 15000)) {
      if (await syncConversation()) render();
    }
  }

  function onKey(e) {
    if (lb.isOpen()) {
      const map = { Escape: () => lb.close(), ArrowLeft: () => lb.step(-1), ArrowRight: () => lb.step(1), ' ': () => lb.toggleSel() };
      if (map[e.key]) { map[e.key](); e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.key === 'Escape' && panelEl.classList.contains('open') && e.composedPath().includes(host)) { togglePanel(); e.preventDefault(); }
  }

  function updateButtons() {
    const scanning = running === 'all' || running === 'turn' || running === 'jump';
    btnAll.replaceChildren(...(scanning ? [L('stop')] : [icon('download'), L('allTurns')]));
    btnAll.title = scanning ? '' : L('allTurnsTitle');
    btnAll.className = 'b ' + (scanning ? 'stop' : 'pri');
    btnAll.disabled = running === 'zip';
    btnZip.className = 'b ' + (running === 'zip' ? 'stop' : 'pri');
    btnZip.disabled = scanning;
    updateZipLabel();
  }

  function cancelOps() {
    if (running === 'zip') status(L('stopped'));
    downloadController?.abort();
    opToken++;
    queue.forEach((id) => { const t = turns.get(id); if (t && t.state === 'queued') t.state = 'none'; });
    queue = [];
    turns.forEach((t) => { t.seek = null; if (t.state === 'loading') t.state = t.count ? 'done' : 'none'; });
    running = null;
    progress(null);
    updateButtons();
    render();
  }

  // ───── ターン単位の取得（待ち行列で1つずつ） ─────
  function requestTurn(id) {
    const t = turns.get(id);
    if (!t || running === 'all' || running === 'zip' || t.state === 'loading' || t.state === 'queued') return;
    t.state = 'queued';
    expanded.add(id);
    queue.push(id);
    render();
    if (!running) pumpQueue();
  }

  async function pumpQueue() {
    const token = opToken;
    running = 'turn';
    updateButtons();
    while (queue.length && token === opToken) {
      const id = queue.shift();
      const t = turns.get(id);
      if (!t) continue;
      t.state = 'loading';
      render();
      const found = await collectTurn(id, () => token !== opToken, null, (up) => seekStatus(t, up));
      t.seek = null;
      if (token !== opToken) return;
      if (!found) { t.state = 'error'; render(); continue; }
      applyTurnItems(id, found);
      render();
    }
    if (token === opToken) { running = null; updateButtons(); render(); }
  }

  // 画面外のターンを探してスクロールしている間の表示
  function seekStatus(t, up) {
    if (t.seek === (up ? 'up' : 'down')) return;
    t.seek = up ? 'up' : 'down';
    status(L(up ? 'seekingUp' : 'seekingDown', turnNo(t.id)));
    render();
  }

  // ───── 全ターンの取得 ─────
  async function runAll() {
    const token = ++opToken;
    queue = [];
    running = 'all';
    updateButtons();
    turns.forEach((t) => { if (t.state !== 'done') t.state = 'loading'; });
    render();
    const isCancelled = () => token !== opToken;
    const per = await collectAll(isCancelled, (n, r) => { progress(r); status(L('nImages', n)); }, (n) => status(L('loadingHistory', n)));
    if (isCancelled() || !per) return;
    const many = per.size > 3;
    per.forEach((list, id) => { applyTurnItems(id, list, true); if (!many && list.length) expanded.add(id); });
    turns.forEach((t) => { if (t.state === 'loading') t.state = 'none'; }); // 画面に一度も出なかったターン
    running = null;
    progress(null);
    updateButtons();
    render();
  }

  async function runZip(keys = null) {
    const token = ++opToken;
    downloadController = new AbortController();
    running = 'zip';
    updateButtons();
    try { await downloadZip(() => token !== opToken, keys); } catch (e) { status('⚠ ' + e.message); }
    if (token === opToken) { progress(null); running = null; downloadController = null; updateButtons(); }
  }

  let navPath = location.pathname;
  // 会話が切り替わっていたら状態をすべて捨て、画面に残っている前の会話のターンに印を付ける。切り替えていたら true
  function checkNavigation() {
    if (location.pathname === navPath) return false;
    navPath = location.pathname;
    cancelOps();
    items = [];
    turns.clear(); turnOrder = []; reindexTurns(); elCache.clear(); alias.clear();
    rawTurns().forEach((e) => staleEls.set(e, staleSig(e)));
    conv.id = null; conv.ok = false; conv.lastSync = 0;
    selected.clear(); expanded.clear(); collapsedSec.clear();
    failed.clear(); fallbackKeys.clear(); lastErrors.clear(); warnBar.classList.remove('show');
    lb.close();
    render();
    const path = navPath;
    // 新しい会話が描画され、会話データが読めるまで何度か読み直す
    [600, 1500, 3000].forEach((ms) => setTimeout(async () => {
      if (location.pathname !== path) return;
      refreshTurns(); render();
      if (panelEl.classList.contains('open') && !conv.ok && (await syncConversation())) render();
    }, ms));
    return true;
  }
  function watchNavigation() {
    setInterval(checkNavigation, 400);
  }

  async function jumpTo(id) {
    if (running) return;
    const t = turns.get(id);
    let e = turnEl(id);
    if (!e) {
      const token = ++opToken;
      running = 'jump';
      updateButtons();
      e = await reveal(id, () => token !== opToken, (up) => t && seekStatus(t, up));
      if (token !== opToken) return;
      if (t) t.seek = null;
      running = null;
      updateButtons();
      if (!e) { if (t && t.state === 'none') t.state = 'error'; render(); return; }
      render();
    }
    e.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const prev = e.style.outline, prevOff = e.style.outlineOffset;
    e.style.outline = `3px solid ${ACC}`;
    e.style.outlineOffset = '4px';
    setTimeout(() => { e.style.outline = prev; e.style.outlineOffset = prevOff; }, 1600);
  }

  // ───────────────────────── 描画 ─────────────────────────
  const passBase = (i) => !(settings.dedupe && i.dup);
  const passQuery = (i) => !query || `${i.caption} ${i.alt} ${i.section} ${labelOfTurn(i.turnId)} ${i.note}`.toLowerCase().includes(query);
  const isVisible = (i) => passBase(i) && settings.show[i.kind] && passQuery(i);
  const countSel = (arr) => arr.filter((i) => selected.has(i.key)).length;

  // 種類が2つ以上あるときだけ、種類ごとの切り替えを出す
  function renderChips() {
    chipsEl.textContent = '';
    const present = KIND_ORDER.filter((k) => items.some((i) => i.kind === k && passBase(i)));
    if (present.length < 2) return;
    const base = items.filter((i) => passBase(i) && passQuery(i));
    present.forEach((k) => {
      const arr = base.filter((i) => i.kind === k);
      const chip = el('button', {
        className: 'chip' + (settings.show[k] ? ' on' : ''),
        title: `${KINDS[k].desc}\n${L('chipDbl')}`,
      }, el('i'), KINDS[k].label, el('b', { textContent: `${countSel(arr)}/${arr.length}` }));
      chip.style.setProperty('--c', KINDS[k].color);
      chip.onclick = () => { settings.show[k] = !settings.show[k]; saveSettings(); render(); };
      chip.ondblclick = () => { KIND_ORDER.forEach((x) => (settings.show[x] = x === k)); saveSettings(); render(); };
      chipsEl.append(chip);
    });
  }

  function turnRow(t, arr, present, firstNo, lastNo) {
    const no = turnNo(t.id);
    const away = !present.has(t.id) && t.state === 'none';
    const dir = no < firstNo ? 'up' : no > lastNo ? 'down' : null;
    const canOpen = t.state === 'done' && t.count > 0;
    const open = expanded.has(t.id) && canOpen;
    const n = countSel(arr);
    const cb = el('input', { type: 'checkbox', className: arr.length ? '' : 'ph', checked: arr.length && n === arr.length, indeterminate: n > 0 && n < arr.length, title: L('turnSel', no) });
    cb.onclick = (e) => e.stopPropagation();
    cb.onchange = () => { arr.forEach((i) => (cb.checked ? selected.add(i.key) : selected.delete(i.key))); render(); };

    // 右端の状態: 未取得 / 待機中 / 取得中 / 選択数/枚数 / 画像なし / 失敗
    const pillCls = (m) => 'pill ' + (m === arr.length ? 'sel' : 'part');
    let pill;
    if (t.seek) pill = el('span', { className: 'pill wait' }, el('span', { className: 'spin' }), icon(t.seek, 12));
    else if (away) pill = el('span', { className: 'pill away', title: L(dir === 'down' ? 'awayDownTip' : 'awayTip') }, ...(dir ? [icon(dir, 12)] : []), L('stAway'));
    else if (t.state === 'none') pill = el('span', { className: 'pill none', textContent: L('stNone') });
    else if (t.state === 'queued') pill = el('span', { className: 'pill wait', textContent: L('stQueued') });
    else if (t.state === 'loading') pill = el('span', { className: 'pill wait' }, el('span', { className: 'spin' }), L('stLoading'));
    else if (t.state === 'error') pill = el('span', { className: 'pill err', textContent: L('stErr'), title: L('notFound') });
    else if (!t.count) pill = el('span', { className: 'pill zero', textContent: L('stZero') });
    else {
      pill = el('span', { className: pillCls(n), textContent: `${n}/${arr.length}`, title: L('pillSel') });
      headerUpdaters.push(() => {
        const m = countSel(arr);
        cb.checked = m === arr.length; cb.indeterminate = m > 0 && m < arr.length;
        pill.textContent = `${m}/${arr.length}`; pill.className = pillCls(m);
      });
    }
    // 含まれる画像の種類と枚数（色だけに頼らず、件数とマウスを乗せたときの種類名を添える）
    const kinds = el('span', { className: 'kinds' });
    KIND_ORDER.forEach((k) => {
      const c = arr.filter((i) => i.kind === k).length;
      if (!c) return;
      const d = el('i'); d.style.background = KINDS[k].color;
      kinds.append(el('span', { title: KINDS[k].label }, d, String(c)));
    });
    const tx = el('span', { className: 'tx', title: `${fmtTime(t.time, true)}\n${t.label}`.trim() });
    if (t.time) tx.append(el('time', { textContent: fmtTime(t.time) }));
    tx.append(t.label || '—');
    const jump = el('button', { className: 'ib', title: L('jump') }, icon('jump'));
    jump.onclick = (e) => { e.stopPropagation(); jumpTo(t.id); };
    const chev = icon('chev', 14); chev.classList.add('chev'); if (!canOpen) chev.classList.add('off');
    const kids = [chev, cb, el('span', { className: 'no', textContent: no }), tx, kinds, pill];
    if (t.state === 'done' || t.state === 'error') {
      const re = el('button', { className: 'ib', title: L('reload') }, icon('reload'));
      re.onclick = (e) => { e.stopPropagation(); t.state = 'none'; requestTurn(t.id); };
      kids.push(re);
    }
    kids.push(jump);
    // 行のクリック = 開く（未取得ならそのまま取得して開く）
    const row = el('div', { className: 'turn' + (open ? ' open' : '') + (t.state === 'loading' ? ' loading' : '') + (away ? ' away' : ''), role: 'button', tabIndex: 0 }, ...kids);
    row.setAttribute('aria-expanded', String(open));
    row.onclick = () => {
      if (t.state === 'none' || t.state === 'error') return requestTurn(t.id);
      if (canOpen) { open ? expanded.delete(t.id) : expanded.add(t.id); render(); }
    };
    row.onkeydown = (e) => {
      if (e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); row.click(); }
    };
    return { row, open };
  }

  function secHeader(key, arr, labelText) {
    const isOpen = !collapsedSec.has(key);
    const n = countSel(arr);
    const cb = el('input', { type: 'checkbox', checked: n === arr.length, indeterminate: n > 0 && n < arr.length });
    cb.onchange = () => { arr.forEach((i) => (cb.checked ? selected.add(i.key) : selected.delete(i.key))); render(); };
    const flip = () => { isOpen ? collapsedSec.add(key) : collapsedSec.delete(key); render(); };
    const tg = el('span', { className: 'tg' + (isOpen ? ' open' : '') }, icon('chev', 12));
    const lbl = el('span', { className: 'lbl', textContent: labelText });
    tg.onclick = flip; lbl.onclick = flip;
    const cnt = el('span', { className: 'cnt', textContent: `${n}/${arr.length}` });
    headerUpdaters.push(() => {
      const m = countSel(arr);
      cb.checked = m === arr.length; cb.indeterminate = m > 0 && m < arr.length; cnt.textContent = `${m}/${arr.length}`;
    });
    return { node: el('div', { className: 'sec' }, tg, cb, lbl, cnt), isOpen };
  }

  function render() {
    if (!listEl) return;
    const keepScroll = listEl.scrollTop;
    listEl.textContent = '';
    headerUpdaters = [];
    listEl.style.setProperty('--cols', settings.cols);
    visible = items.filter(isVisible);
    renderChips();
    if (!turnOrder.length) {
      listEl.append(el('div', { className: 'empty', textContent: convId() ? '…' : L('openConv') }));
      updateCount(); return;
    }
    const byTurn = new Map();
    visible.forEach((i) => { if (!byTurn.has(i.turnId)) byTurn.set(i.turnId, []); byTurn.get(i.turnId).push(i); });
    let shown = 0;
    const present = presentIds();
    const pnos = [...present].map(turnNo).filter(Boolean);
    const firstNo = pnos.length ? Math.min(...pnos) : 0, lastNo = pnos.length ? Math.max(...pnos) : 0;
    lastPresent = [...present].join();
    for (const id of turnOrder) {
      const t = turns.get(id);
      if (!t) continue;
      const arr = byTurn.get(id) || [];
      if (query && !arr.length && !t.label.toLowerCase().includes(query)) continue;
      shown++;
      const { row, open } = turnRow(t, arr, present, firstNo, lastNo);
      listEl.append(row);
      if (!open) continue;
      const body = el('div', { className: 'body' });
      if (!arr.length) body.append(el('div', { className: 'none', textContent: '—' }));
      const bySec = new Map();
      arr.forEach((i) => { if (!bySec.has(i.section)) bySec.set(i.section, []); bySec.get(i.section).push(i); });
      for (const [sec, sa] of bySec) {
        const sh = secHeader(`${id}|${sec}`, sa, sec);
        body.append(sh.node);
        if (!sh.isOpen) continue;
        const grid = el('div', { className: 'grid' });
        sa.forEach((i) => grid.append(card(i)));
        body.append(grid);
      }
      listEl.append(body);
    }
    if (!shown) listEl.append(el('div', { className: 'empty', textContent: L('noMatch') }));
    listEl.scrollTop = keepScroll;
    updateCount();
  }

  function card(i) {
    const on = selected.has(i.key);
    const img = el('img', { src: i.src, loading: 'lazy', referrerPolicy: 'no-referrer', alt: i.alt });
    const cb = el('input', { type: 'checkbox', className: 'cb', checked: on, title: i.caption || i.alt || KINDS[i.kind].label });
    const zoom = el('button', { className: 'zoom', title: L('zoom') }, icon('zoom'));
    const badge = el('span', { className: 'badge', textContent: KINDS[i.kind].label });
    badge.style.setProperty('--c', KINDS[i.kind].color);
    const c = el('div', { className: 'card' + (on ? ' on' : '') + (failed.has(i.key) ? ' fail' : ''), title: `${i.alt}\n→ ${folderOf(i)}${fileBase(i)}` },
      el('div', { className: 'th' }, img), cb, badge, zoom, el('div', { className: 'n', textContent: i.caption || i.alt }));
    c.dataset.key = i.key;
    if (failed.has(i.key)) c.append(el('span', { className: 'fbadge', title: L('failOne') }, icon('warn', 12)));
    zoom.onclick = (e) => { e.stopPropagation(); lb.open(i); };
    img.ondblclick = (e) => { e.stopPropagation(); lb.open(i); };
    c.onclick = (e) => {
      if (e.target !== cb) cb.checked = !cb.checked;
      const val = cb.checked;
      if (e.shiftKey && lastClicked) {
        const a = visible.findIndex((x) => x.key === lastClicked);
        const b = visible.findIndex((x) => x.key === i.key);
        if (a >= 0 && b >= 0) {
          visible.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => (val ? selected.add(x.key) : selected.delete(x.key)));
          lastClicked = i.key;
          return render();
        }
      }
      val ? selected.add(i.key) : selected.delete(i.key);
      c.classList.toggle('on', val);
      lastClicked = i.key;
      headerUpdaters.forEach((f) => f());
      updateCount();
    };
    return c;
  }

  // ───────────────────────── 拡大表示 ─────────────────────────
  function buildLightbox() {
    let cur = null;
    const img = el('img', { referrerPolicy: 'no-referrer' });
    const info = el('div', { className: 'info' });
    const bPrev = el('button', { className: 'b', title: L('prev') }, icon('prev'));
    const bNext = el('button', { className: 'b', title: L('next') }, icon('next'));
    const bSel = el('button', { className: 'b', title: 'Space' });
    const bJump = el('button', { className: 'b' }, icon('jump'), L('lbJump'));
    const bOpen = el('button', { className: 'b' }, icon('open'), L('lbOpen'));
    const bClose = el('button', { className: 'b', title: L('close') }, icon('close'));
    const node = el('div', { className: 'lb', role: 'dialog' }, img, info, el('div', { className: 'ctl' }, bPrev, bSel, bNext, bJump, bOpen, bClose));
    node.setAttribute('aria-modal', 'true');
    let back = null; // 閉じたときにフォーカスを戻す先
    const show = (i) => {
      cur = i;
      // 拡大表示は高解像度の候補があればそちらを、読めなければ表示中の画像
      img.onerror = () => { if (img.src !== i.src) img.src = i.src; };
      img.src = i.full || i.src;
      img.alt = i.alt || i.caption || '';
      info.textContent = '';
      const pos = visible.findIndex((x) => x.key === i.key);
      info.append(`${pos + 1}/${visible.length}　[${KINDS[i.kind].label}] ${turnNo(i.turnId)}. ${i.section}`, el('br'),
        i.caption || i.alt || '', el('br'), `→ ${folderOf(i)}${fileBase(i)}`);
      if (i.link) info.append(el('br'), el('a', { href: i.link, target: '_blank', rel: 'noopener', textContent: i.link }));
      bSel.textContent = selected.has(i.key) ? L('lbSelected') : L('lbSelect');
      bSel.classList.toggle('sel', selected.has(i.key));
    };
    const api = {
      node,
      isOpen: () => node.classList.contains('open'),
      open: (i) => { back = shadow.activeElement; node.classList.add('open'); show(i); bSel.focus(); },
      close: () => {
        if (!api.isOpen()) return;
        node.classList.remove('open'); img.removeAttribute('src');
        const k = cur?.key; cur = null; render();
        // 再描画で元の要素は作り直されているので、同じ画像のカードへ戻す
        const card = k && [...shadow.querySelectorAll('.card')].find((c) => c.dataset.key === k);
        (card?.querySelector('.cb') || back)?.focus?.();
      },
      step: (d) => {
        if (!cur || !visible.length) return;
        const p = visible.findIndex((x) => x.key === cur.key);
        show(visible[(p + d + visible.length) % visible.length]);
      },
      toggleSel: () => {
        if (!cur) return;
        selected.has(cur.key) ? selected.delete(cur.key) : selected.add(cur.key);
        show(cur); updateCount();
      },
    };
    bPrev.onclick = () => api.step(-1);
    bNext.onclick = () => api.step(1);
    bSel.onclick = api.toggleSel;
    bClose.onclick = api.close;
    bJump.onclick = () => { const id = cur?.turnId; api.close(); if (id) jumpTo(id); };
    bOpen.onclick = () => cur && window.open(cur.full || cur.src, '_blank', 'noopener');
    node.onclick = (e) => { if (e.target === node) api.close(); };
    return api;
  }

  // ───────────────────────── 保存 ─────────────────────────
  const updateZipLabel = () => {
    if (!btnZip || running === 'zip') return;
    const n = selected.size;
    seqMap = new Map(items.filter((i) => selected.has(i.key)).map((i, k) => [i.key, k + 1]));
    refreshTplPreview();
    const asFiles = settings.saveMode === 'files';
    btnZip.replaceChildren(icon('download'), `${asFiles ? L('modeFilesShort') : 'ZIP'}${n ? ` (${n})` : ''}`);
    btnZip.title = L(asFiles ? 'filesTitle' : 'zipTitle');
    if (!running) btnZip.disabled = !n;
  };
  const updateCount = () => {
    if (!running) {
      const done = [...turns.values()].filter((t) => t.state === 'done').length;
      status(turnOrder.length ? L('statusCount', done, turnOrder.length, selected.size, visible.length) : '');
    }
    updateZipLabel();
    if (chipsEl) renderChips();
  };
  // 保存対象 = 選択したすべて（検索や種類の絞り込みで隠れていても含める）
  const selectedRows = () => {
    const list = items.filter((i) => selected.has(i.key));
    seqMap = new Map(list.map((i, k) => [i.key, k + 1]));
    return list.map((it) => ({ it, file: fileBase(it) }));
  };

  // keys を渡すと、その画像だけ（失敗分の再試行など）を保存する
  // ZIPにせず、画像を1枚ずつ保存する。名前の「/」（フォルダ）は「_」に置き換える。短い間隔をあけて順に保存する
  async function saveFiles(list, isCancelled) {
    for (const [i, f] of list.entries()) {
      if (isCancelled()) return i;
      const url = URL.createObjectURL(new Blob([f.bytes], { type: f.type || 'application/octet-stream' }));
      const a = el('a', { href: url, download: f.name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status(`${i + 1}/${list.length}`);
      await sleep(250);
    }
    return list.length;
  }

  async function downloadZip(isCancelled, keys = null) {
    let rows;
    if (keys) {
      const list = items.filter((i) => keys.has(i.key));
      seqMap = new Map(list.map((i, k) => [i.key, k + 1]));
      rows = list.map((it) => ({ it, file: fileBase(it) }));
    } else rows = selectedRows();
    if (!rows.length) return;
    if (settings.saveMode !== 'files' && rows.length >= 65534) throw new Error(L('zipLimit'));
    const results = await fetchAll(rows, 4, (d, t) => {
      progress(d / t);
      status(`${d}/${t}`);
      btnZip.textContent = L('stop');
    }, isCancelled, downloadController?.signal, !!keys);
    if (isCancelled()) return;

    const asFiles = settings.saveMode === 'files';
    const files = [];
    const used = new Set();
    const byContent = new Map();
    const out = [];
    const permOrigins = new Set();
    let origN = 0;
    for (const [n, { it, file }] of rows.entries()) {
      if (isCancelled()) return;
      const r = results[n];
      results[n] = null;
      lastErrors.delete(it.key);
      if (!r?.ok && fallbackKeys.has(it.key)) { lastErrors.set(it.key, r?.error); continue; }
      fallbackKeys.delete(it.key);
      if (!r?.ok) {
        failed.add(it.key);
        lastErrors.set(it.key, r?.error || L('invalidImage'));
        if (r?.needPermission) try { permOrigins.add(new URL(it.full || it.src).origin); } catch { /* 無視 */ }
        console.warn('[Image Picker] failed:', file, r?.error);
        continue;
      }
      failed.delete(it.key);
      if (r.reason) { fallbackKeys.add(it.key); lastErrors.set(it.key, r.reason); }
      const sig = await sha256(r.bytes);
      if (isCancelled()) return;
      if (byContent.has(sig)) { out.push({ it, file: null, dupOf: byContent.get(sig) }); continue; }
      const ext = sniffExt(r.bytes, r.type);
      const original = (r.original || it.fname || '').split(/[\\/]/).pop().replace(/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i,'');
      it.output = { original, w:r.w, h:r.h, ext, hash:sig.slice(0,8) };
      const finalFile = fileBase(it);
      const base = asFiles ? (folderOf(it) + finalFile).replace(/\//g, '_') : folderOf(it) + finalFile;
      let name = `${base}.${ext}`;
      for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base}_${k}.${ext}`;
      used.add(name.toLowerCase());
      byContent.set(sig, name);
      files.push({ name, bytes: r.bytes, type: r.type });
      out.push({ it, file: name, w: r.w, h: r.h });
      if (r.orig) origN++;
    }
    showFailures([...permOrigins]);
    if (files.length && asFiles) {
      const sent = await saveFiles(files, isCancelled);
      if (isCancelled()) return;
      files.length = sent;
    }
    else if (files.length) {
      files.push({ name: '_index.md', bytes: new TextEncoder().encode(buildIndex(out, convTitle())) });
      // 既定のZIP名は英数字のみ（日本語のdownload名はChromeの環境によって "download" に化けることがあるため）。会話タイトルは _index.md に記録
      const url = URL.createObjectURL(makeZip(files));
      const a = el('a', { href: url, download: zipName(files.length - 1, !!keys) });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    const savedN = asFiles ? files.length : Math.max(0, files.length - 1);
    const dups = out.filter((r) => r.dupOf).length;
    let note = '';
    if (IS_GEMINI && settings.preferOriginal && out.some(x => x.file && x.it.kind === 'gen')) {
      note = ` / ${L('origCount', origN, out.filter(x => x.file && x.it.kind === 'gen').length)}`;
      if (fallbackKeys.size && !document.documentElement.dataset.cipHook) note += ` / ${L('needReload')}`;
    }
    status(L(asFiles ? 'requested' : 'saved', savedN) + (dups ? L('savedDup', dups) : '') + note);
    updateZipLabel();
    render();
  }

  if (window.__cipTest) window.__cip = { scanTurn, refreshTurns, buildIndex, fileBase, makeZip, classify, mergeOrdered, rawTurns, geminiFull, zipName, folderOf, expandTpl, renderPath, TPL_DEFAULT, settings: () => settings, setSettings: (v) => Object.assign(settings, v), convId, srcKey, domLabel, diagInfo, domTurnId, fetchBytes, fetchAll, fetchOriginal, fetchChain, originalUrl, convertImage, saveFiles, downloadZip, selfCheck, collectAll, loadAllHistory, findScroller, turns: () => turns, order: () => turnOrder, items: () => items, setItems: (l) => { items = l; }, selected: () => selected };
  if (!window.__cipNoUI) buildUI();
})();
