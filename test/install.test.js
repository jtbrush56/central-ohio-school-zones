import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// install.js is a classic/UMD script; evaluate it with a fake CommonJS `module` (package is "type": "module").
const mod = { exports: {} };
vm.runInNewContext(readFileSync(new URL('../install.js', import.meta.url), 'utf8'), { module: mod });
const { detect } = mod.exports;

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const IPHONE_FB = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]';
const IPHONE_WEBVIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

test('iPhone Safari shows steps with bottom-center arrow', () => {
  const r = detect({ ua: IPHONE, platform: 'iPhone', maxTouchPoints: 5 });
  assert.equal(r.show, true); assert.equal(r.mode, 'steps'); assert.equal(r.isIPhone, true); assert.equal(r.arrow, 'bottom-center');
});

test('iPad reporting as Mac with touch is detected, arrow top-right', () => {
  const r = detect({ ua: IPAD_DESKTOP, platform: 'MacIntel', maxTouchPoints: 5 });
  assert.equal(r.isIPad, true); assert.equal(r.mode, 'steps'); assert.equal(r.arrow, 'top-right');
});

test('real Mac (no touch) is hidden', () => {
  assert.equal(detect({ ua: IPAD_DESKTOP, platform: 'MacIntel', maxTouchPoints: 0 }).show, false);
});

test('Android and desktop are hidden', () => {
  assert.equal(detect({ ua: ANDROID, platform: 'Linux armv8l', maxTouchPoints: 5 }).show, false);
  assert.equal(detect({ ua: DESKTOP, platform: 'Win32', maxTouchPoints: 0 }).show, false);
});

test('standalone (navigator.standalone or display-mode) is hidden', () => {
  assert.equal(detect({ ua: IPHONE, standalone: true }).show, false);
  assert.equal(detect({ ua: IPHONE, displayStandalone: true }).show, false);
});

test('dismissed flag hides', () => {
  assert.equal(detect({ ua: IPHONE, dismissed: true }).show, false);
});

test('in-app browsers show Open in Safari', () => {
  for (const ua of [IPHONE_FB, IPHONE_WEBVIEW, IPHONE + ' Instagram 300.0', IPHONE + ' GSA/300.0', IPHONE + ' Line/13.0', IPHONE + ' Twitter for iPhone', IPHONE + ' LinkedInApp', IPHONE + ' Claude/1.0']) {
    const r = detect({ ua, platform: 'iPhone', maxTouchPoints: 5 });
    assert.equal(r.mode, 'open-in-safari', ua);
  }
});

test('missing env is safe', () => { assert.equal(detect().show, false); });
