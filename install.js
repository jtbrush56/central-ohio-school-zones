/* Add to Home Screen helper for iOS Safari (issue #61).
 * Classic script (sets window.A2HS) and CommonJS-compatible for tests. Pure logic lives in detect().
 * Loads install.css (next to this script) automatically. Place the button in <div id="a2hs-slot"> if present. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.A2HS = api;
})(typeof window !== 'undefined' ? window : undefined, function (win) {
  'use strict';
  var FLAG = 'a2hs-dismissed';
  var IN_APP = /FBAN|FBAV|FB_IAB|Instagram|Line\/|GSA\/|Twitter|LinkedInApp|Snapchat|Pinterest|MicroMessenger|WhatsApp|TikTok|musical_ly|Gmail|GoogleApp|Claude|Slack|Teams|Outlook|Messenger|\bwv\b/i;

  // env: { ua, platform, maxTouchPoints, standalone, displayStandalone, dismissed }
  function detect(env) {
    env = env || {};
    var ua = env.ua || '';
    var iPadOSDesktop = env.platform === 'MacIntel' && env.maxTouchPoints > 1;
    var isIPad = /iPad/.test(ua) || (iPadOSDesktop && !/iPhone|iPod/.test(ua));
    var isIOS = /iPhone|iPod/.test(ua) || isIPad;
    var standalone = !!(env.standalone || env.displayStandalone);
    var inApp = isIOS && (IN_APP.test(ua) || (!iPadOSDesktop && ua.indexOf('Safari') === -1));
    var mode = null;
    if (isIOS && !standalone && !env.dismissed) mode = inApp ? 'open-in-safari' : 'steps';
    return { isIOS: isIOS, isIPad: isIPad, isIPhone: isIOS && !isIPad, standalone: standalone,
      inApp: inApp, dismissed: !!env.dismissed, show: mode !== null, mode: mode,
      arrow: isIPad ? 'top-right' : 'bottom-center' };
  }

  function store(op, v) {
    try { return op === 'get' ? win.localStorage.getItem(FLAG) : win.localStorage.setItem(FLAG, v); } catch (e) { return null; }
  }

  function readEnv() {
    var n = win.navigator, standalone = false;
    try { standalone = !!win.matchMedia('(display-mode: standalone)').matches; } catch (e) {}
    return { ua: n.userAgent, platform: n.platform, maxTouchPoints: n.maxTouchPoints,
      standalone: n.standalone === true, displayStandalone: standalone, dismissed: store('get') === '1' };
  }

  function el(tag, cls, text) {
    var e = win.document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  var SHARE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  var PLUS_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>';
  var ARROW_SVG = '<svg viewBox="0 0 40 56" width="40" height="56" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4v44M7 36l13 13 13-13"/></svg>';

  function loadCss() {
    var d = win.document;
    if (d.getElementById('a2hs-css') || d.querySelector('link[href$="install.css"]')) return;
    var s = d.currentScript || d.querySelector('script[src$="install.js"]');
    var href = s && s.src ? s.src.replace(/install\.js(\?.*)?$/, 'install.css') : 'install.css';
    var l = el('link'); l.id = 'a2hs-css'; l.rel = 'stylesheet'; l.href = href;
    d.head.appendChild(l);
  }

  function init(envOverride) {
    var d = win.document, env = envOverride || readEnv(), info = detect(env);
    if (!info.show || d.getElementById('a2hs-btn')) return info;
    loadCss();

    var btn = el('button', 'a2hs-btn', 'Add to Home Screen');
    btn.id = 'a2hs-btn'; btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    var slot = d.getElementById('a2hs-slot');
    if (slot) { btn.className += ' a2hs-in-slot'; slot.appendChild(btn); } else { btn.className += ' a2hs-fixed'; d.body.appendChild(btn); }

    var overlay, lastFocus;
    function close() {
      if (!overlay) return;
      overlay.remove(); overlay = null;
      d.removeEventListener('keydown', onKey);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function dismissForever() { store('set', '1'); close(); btn.remove(); }

    function step(n, icon, html) {
      var li = el('li', 'a2hs-step');
      li.appendChild(el('span', 'a2hs-num', String(n)));
      var t = el('span', 'a2hs-text'); t.innerHTML = html; li.appendChild(t);
      var i = el('span', 'a2hs-icon'); i.innerHTML = icon; li.appendChild(i);
      return li;
    }

    function open() {
      if (overlay) return;
      lastFocus = d.activeElement;
      overlay = el('div', 'a2hs-overlay ' + (info.isIPad ? 'a2hs-ipad' : 'a2hs-iphone'));
      var sheet = el('div', 'a2hs-sheet');
      sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'a2hs-title');
      var h = el('h2', 'a2hs-title', info.mode === 'open-in-safari' ? 'Open in Safari first' : 'Add to Home Screen');
      h.id = 'a2hs-title'; sheet.appendChild(h);

      if (info.mode === 'open-in-safari') {
        sheet.appendChild(el('p', 'a2hs-lead', 'This browser can’t add apps to your Home Screen. Copy the link, open it in Safari, then follow the two steps.'));
        var copy = el('button', 'a2hs-action a2hs-primary', 'Copy link'); copy.type = 'button';
        copy.addEventListener('click', function () {
          var url = win.location.href;
          function done(ok) { copy.textContent = ok ? 'Link copied – paste it in Safari' : 'Press and hold the address to copy'; }
          if (win.navigator.clipboard && win.navigator.clipboard.writeText) win.navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
          else { try { var ta = el('textarea'); ta.value = url; d.body.appendChild(ta); ta.select(); done(d.execCommand('copy')); ta.remove(); } catch (e) { done(false); } }
        });
        sheet.appendChild(copy);
      } else {
        var where = info.isIPad ? 'in the top right of Safari' : 'at the bottom of Safari';
        sheet.appendChild(el('p', 'a2hs-lead', 'Two quick taps put this app on your Home Screen.'));
        var ol = el('ol', 'a2hs-steps');
        ol.appendChild(step(1, SHARE_SVG, '<strong>Tap Share</strong> <span class="a2hs-sub">' + where + '</span>'));
        ol.appendChild(step(2, PLUS_SVG, '<strong>Choose Add to Home Screen</strong> <span class="a2hs-sub">scroll down if you don’t see it</span>'));
        sheet.appendChild(ol);
      }

      var row = el('div', 'a2hs-row');
      var never = el('button', 'a2hs-action a2hs-quiet', 'Don’t show again'); never.type = 'button';
      never.addEventListener('click', dismissForever);
      var ok = el('button', 'a2hs-action a2hs-primary', 'Got it'); ok.type = 'button';
      ok.addEventListener('click', close);
      row.appendChild(never); row.appendChild(ok); sheet.appendChild(row);

      overlay.appendChild(sheet);
      if (info.mode === 'steps') { var a = el('div', 'a2hs-arrow'); a.innerHTML = ARROW_SVG; a.setAttribute('aria-hidden', 'true'); overlay.appendChild(a); }
      overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
      d.addEventListener('keydown', onKey);
      d.body.appendChild(overlay);
      ok.focus();
    }
    btn.addEventListener('click', open);
    info.open = open; info.close = close;
    return info;
  }

  if (win && win.document) {
    if (win.document.readyState === 'loading') win.document.addEventListener('DOMContentLoaded', function () { init(); });
    else init();
  }
  return { detect: detect, init: init, FLAG: FLAG };
});
