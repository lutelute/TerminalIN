// node scripts/test-modal-contrast.js — 設定とヘルプの文字が、Black / White のどちらでも読める濃さかを測る。
// Playwright 用 Chromium または TIN_CHROMIUM が必要。TIN_CONTRAST_SHOTS=<フォルダ> で画面も残す。
//
// 画面の部品に rgba(0,0,0,..) を直接書くと、Black で背景に沈む。目で見落とすので数値で確かめる。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

const MIN = 3;   // 補助の文字 (--tin-text-3) がおよそ 3.9〜4.2。これを下回ると読みにくい

// ページの中で動く: 文字ごとに、重なった背景を合成してコントラスト比を出す
function measure(selector) {
  const rgba = (s) => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = (c) => [0.2126, 0.7152, 0.0722].reduce((s, k, i) => {
    const v = c[i] / 255;
    return s + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
  const root = document.querySelector(selector);
  const out = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement;
    const text = n.textContent.trim().replace(/\s+/g, ' ');
    if (!text || !el.getClientRects().length || el.closest('option')) continue;
    const layers = [];
    for (let e = el; e; e = e.parentElement) layers.unshift(rgba(getComputedStyle(e).backgroundColor));
    const bg = layers.reduce((b, l) => over(l, b), [255, 255, 255, 1]);
    const fg = over(rgba(getComputedStyle(el).color), bg);
    const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    out.push({ text: text.slice(0, 40), ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 });
  }
  return out;
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.TIN_CHROMIUM });
  const bad = [];
  try {
    for (const theme of ['dark', 'light']) {
      const page = await browser.newPage({ viewport: { width: 1120, height: 1400 } });
      page.setDefaultTimeout(3000);
      await page.addInitScript((t) => {
        window.process = { platform: 'darwin' };
        window.require = () => ({ ipcRenderer: {
          on() {}, send() {},
          async invoke(channel) {
            if (channel === 'get-workspace-theme') return { theme: t };
            if (channel === 'get-spaces') return [];
            if (channel === 'get-app-version') return '1.0.0';
            if (channel === 'get-settings') return { theme: t, orchApi: true, hotkeys: { snapFrontmost: 'Command+Option+S' } };
            return {};
          },
        } });
      }, theme);
      await page.goto(pathToFileURL(path.resolve(__dirname, '../workspace.html')).href);
      await page.waitForFunction((t) => document.body.dataset.theme === t, theme);
      for (const [name, open, selector] of [
        ['設定', 'openPreferences', '.prefs-panel'],
        ['ヘルプ', 'showHotkeyHelp', '.help-panel'],
      ]) {
        await page.evaluate((fn) => { window.eval(fn)(); }, open);
        await page.locator(selector).waitFor();
        const got = await page.evaluate(measure, selector);
        assert.ok(got.length > 5, `${name} の文字が読み取れない`);
        const low = got.filter((g) => g.ratio < MIN);
        console.log(`${theme} ${name}: 文字 ${got.length} か所、最小 ${Math.min(...got.map((g) => g.ratio))}、${MIN} 未満 ${low.length} か所`);
        for (const g of low) { console.log(`  ${g.ratio}  ${g.text}`); bad.push(g); }
        if (process.env.TIN_CONTRAST_SHOTS) await page.screenshot({ path: path.join(process.env.TIN_CONTRAST_SHOTS, `${theme}-${selector.slice(1)}.png`) });
        await page.evaluate((s) => document.querySelector(s).parentElement.remove(), selector);
      }
      await page.close();
    }
  } finally { await browser.close(); }
  assert.equal(bad.length, 0, `読みにくい文字が ${bad.length} か所`);
  console.log('PASS: modal contrast');
}
run().catch((e) => { console.error(e.message); process.exit(1); });
