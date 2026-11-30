// Renders the app icons (icons/*.png) from an inline SVG using Playwright's Chromium.
// Usage: node scripts/make-icons.cjs   (needs `playwright` resolvable, e.g. globally installed)
const { chromium } = require('playwright');
const path = require('path');

// Flat map-pin over a zone (rounded boundary) motif. `pad` shrinks artwork for the maskable safe zone.
const svg = (scale, rounded) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" ${rounded ? 'rx="0"' : ''} fill="#0b4f8a"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <path d="M96 330 L180 250 L272 292 L416 206 L416 372 L272 440 L180 400 L96 440 Z" fill="#3f8fd2"/>
    <path d="M96 330 L180 250 L272 292 L416 206" fill="none" stroke="#ffffff" stroke-width="14" stroke-linejoin="round" stroke-dasharray="4 26" stroke-linecap="round"/>
    <path d="M256 70 C190 70 142 120 142 184 C142 262 256 372 256 372 C256 372 370 262 370 184 C370 120 322 70 256 70 Z" fill="#ffc933"/>
    <circle cx="256" cy="184" r="48" fill="#0b4f8a"/>
  </g>
</svg>`;

(async () => {
  const out = path.join(__dirname, '..', 'icons');
  const browser = await chromium.launch();
  const jobs = [['icon-512.png', 512, 1], ['icon-192.png', 192, 1], ['apple-touch-icon.png', 180, 1], ['icon-maskable-512.png', 512, 0.72]];
  for (const [name, size, scale] of jobs) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg(scale)}`);
    await page.screenshot({ path: path.join(out, name), clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
  }
  await browser.close();
})();
