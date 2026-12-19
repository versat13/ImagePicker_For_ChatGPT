// 画像の取得代行: ページから直接取得できない画像（配信元がCORSを許可していない参考画像など）を拡張機能の権限で取得する。
// ChatGPT・Gemini関連のホストは最初から許可。それ以外のサイトは、利用者がオプション画面で許可した場合だけ取得する。
// Cookie はChatGPT・Gemini関連のホストにだけ送る（外部サイトの画像取得にログイン情報は不要なため）。
const TRUSTED = /(^|\.)(chatgpt\.com|oaiusercontent\.com|googleusercontent\.com)$|^chat\.openai\.com$|^lh3\.google\.com$/;
// 拡張機能が動作するサイト
const SUPPORTED_TAB = /^https:\/\/(chatgpt\.com|chat\.openai\.com|gemini\.google\.com)\//;

const pending = new Map();
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'open-options') {
    const origins = (msg.origins || []).filter((o) => /^https:\/\/[^/]+$/.test(o));
    if (origins.length) chrome.tabs.create({ url: chrome.runtime.getURL('options.html') + '?origins=' + encodeURIComponent(origins.join(',')) });
    else chrome.runtime.openOptionsPage();
    return;
  }
  if (!SUPPORTED_TAB.test(_sender.url || '') || typeof msg?.id !== 'string') return;
  const key = _sender.documentId + '/' + msg.id;
  if (msg.type === 'abort-image') { pending.get(key)?.abort(); return; }
  if (msg.type !== 'fetch-image') return;
  const controller = new AbortController();
  pending.set(key, controller);
  const timer = setTimeout(() => controller.abort(), 30000);
  (async () => {
    try {
      const u = new URL(msg.url);
      if (u.protocol !== 'https:' || u.username || u.password) throw new Error('unsupported url');
      const allowed = await chrome.permissions.contains({ origins: [`${u.origin}/*`] });
      if (!allowed) {
        sendResponse({ ok: false, needPermission: true, error: 'host not permitted' });
        return;
      }
      const res = await fetch(u.href, { signal: controller.signal, credentials: TRUSTED.test(u.hostname) ? 'include' : 'omit' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = new Uint8Array(await res.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      }
      sendResponse({ ok: true, disposition: res.headers.get('content-disposition'), type: res.headers.get('content-type') || '', b64: btoa(bin) });
    } catch (e) {
      sendResponse({ ok: false, error: String(e) });
    } finally { clearTimeout(timer); pending.delete(key); }
  })();
  return true; // 非同期応答
});

// 許可が追加されたら、開いているChatGPTのタブに知らせる
chrome.permissions.onAdded.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://gemini.google.com/*'] });
  tabs.forEach((t) => chrome.tabs.sendMessage(t.id, { type: 'permission-granted' }).catch(() => {}));
});

// ツールバーのアイコン / Alt+Shift+I でパネルを開閉
chrome.action.onClicked.addListener((tab) => {
  if (!tab?.id) return;
  if (!SUPPORTED_TAB.test(tab.url || '')) {
    chrome.tabs.create({ url: 'https://chatgpt.com/' });
    return;
  }
  chrome.tabs.sendMessage(tab.id, { type: 'toggle-panel' }).catch(() => {
    // 拡張の更新直後などで content script が無いタブ → 再読み込みを促す
    chrome.action.setBadgeText({ tabId: tab.id, text: '↻' });
    chrome.action.setTitle({ tabId: tab.id, title: chrome.i18n.getMessage('reloadPage') });
  });
});
