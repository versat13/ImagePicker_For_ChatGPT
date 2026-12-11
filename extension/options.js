const EXTERNAL = { origins: ['https://*/*'] };
const $ = (id) => document.getElementById(id);
const L = (k) => chrome.i18n.getMessage(k);

document.documentElement.lang = chrome.i18n.getUILanguage();
document.querySelectorAll('[data-i18n]').forEach((e) => { e.textContent = L(e.dataset.i18n); });

async function refresh() {
  const on = await chrome.permissions.contains(EXTERNAL);
  $('st').textContent = L(on ? 'optGranted' : 'optNotGranted');
  $('st').className = 'st ' + (on ? 'on' : 'off');
  $('grant').style.display = on ? 'none' : '';
  $('revoke').style.display = on ? '' : 'none';
}

$('grant').onclick = async () => {
  const ok = await chrome.permissions.request(EXTERNAL);
  $('msg').textContent = L(ok ? 'optGrantedMsg' : 'optDeniedMsg');
  // パネルから「サイトを許可…」で開いた場合は、取得できなかったサイトだけを許可できる
const sites = (new URLSearchParams(location.search).get('origins') || '').split(',').filter((o) => /^https:\/\/[^/]+$/.test(o));
if (sites.length) {
  $('sites').hidden = false;
  sites.forEach((o) => $('siteList').append(Object.assign(document.createElement('li'), { textContent: new URL(o).hostname })));
  $('grantSites').onclick = async () => {
    const ok = await chrome.permissions.request({ origins: sites.map((o) => `${o}/*`) });
    $('msgSites').textContent = L(ok ? 'optGrantedMsg' : 'optDeniedMsg');
    if (ok) $('grantSites').disabled = true;
  };
}
refresh();
};
$('revoke').onclick = async () => {
  await chrome.permissions.remove(EXTERNAL);
  $('msg').textContent = L('optRevokedMsg');
  // パネルから「サイトを許可…」で開いた場合は、取得できなかったサイトだけを許可できる
const sites = (new URLSearchParams(location.search).get('origins') || '').split(',').filter((o) => /^https:\/\/[^/]+$/.test(o));
if (sites.length) {
  $('sites').hidden = false;
  sites.forEach((o) => $('siteList').append(Object.assign(document.createElement('li'), { textContent: new URL(o).hostname })));
  $('grantSites').onclick = async () => {
    const ok = await chrome.permissions.request({ origins: sites.map((o) => `${o}/*`) });
    $('msgSites').textContent = L(ok ? 'optGrantedMsg' : 'optDeniedMsg');
    if (ok) $('grantSites').disabled = true;
  };
}
refresh();
};
// パネルから「サイトを許可…」で開いた場合は、取得できなかったサイトだけを許可できる
const sites = (new URLSearchParams(location.search).get('origins') || '').split(',').filter((o) => /^https:\/\/[^/]+$/.test(o));
if (sites.length) {
  $('sites').hidden = false;
  sites.forEach((o) => $('siteList').append(Object.assign(document.createElement('li'), { textContent: new URL(o).hostname })));
  $('grantSites').onclick = async () => {
    const ok = await chrome.permissions.request({ origins: sites.map((o) => `${o}/*`) });
    $('msgSites').textContent = L(ok ? 'optGrantedMsg' : 'optDeniedMsg');
    if (ok) $('grantSites').disabled = true;
  };
}
refresh();
