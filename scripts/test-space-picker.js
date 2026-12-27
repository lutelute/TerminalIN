// node scripts/test-space-picker.js — 実際の workspace.html に偽の IPC を渡す。
// Playwright 用 Chromium または TIN_CHROMIUM が必要。OS のデスクトップや作業窓には触れない。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.TIN_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 1120, height: 480 } });
    const errors = [];
    page.setDefaultTimeout(3000);
    page.on('pageerror', e => { console.error(e); errors.push(e.message); });
    await page.addInitScript(() => {
      const events = {};
      window.process = { platform: 'darwin' };
      window.calls = [];
      window.spaces = [{ id: 40, index: 1, isCurrent: true }, { id: 88, index: 2, isCurrent: false }];
      window.emit = (channel, ...args) => events[channel]?.({}, ...args);
      window.require = () => ({ ipcRenderer: {
        on(channel, fn) { events[channel] = fn; },
        send(channel, data) { if (channel === 'set-overlay-active') window.overlay = data; },
        async invoke(channel, args) {
          if (channel === 'get-spaces') return window.spaces;
          if (channel === 'get-workspace-theme') return { theme: 'dark' };
          if (!channel.startsWith('push-to-')) return {};
          window.calls.push([channel, args]);
          return new Promise(resolve => { window.finish = resolve; });
        },
      } });
    });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../workspace.html')).href);
    await page.evaluate(() => emit('hydrate-snapped', [{ windowNumber: 10, title: 'shell', app: 'Terminal', slot: 0 }]));
    const label = page.locator('#space-label-btn');
    const popup = page.locator('#space-picker');
    await label.click();
    await popup.waitFor();
    assert.equal(await page.evaluate(() => window.overlay), true);
    assert.equal(await popup.locator('button:disabled').count(), 1);
    assert.equal(await popup.locator('.space-picker-contents').textContent(), 'TiN・ウィンドウ 1 枚');
    await page.evaluate(() => emit('frontmost-update', 10)); // ポップアップ中の再描画
    assert.equal(await label.getAttribute('aria-expanded'), 'true');
    if (process.env.TIN_PICKER_PREVIEW) await page.screenshot({ path: process.env.TIN_PICKER_PREVIEW });
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.overlay), false);
    assert.equal(await popup.count(), 0);
    await label.click();
    await popup.getByText('デスクトップ 2').click();
    assert.equal(await page.evaluate(() => window.overlay), false);
    await page.evaluate(() => {
      emit('space-carry-progress', { phase: 'carry', done: 0, total: 3 });
      emit('frontmost-update', 0);
      document.querySelector('#space-add-btn').click();
    });
    assert.equal(await label.isDisabled(), true);
    // 注意書きと進み具合は、終わるまで読める濃さで出し続ける
    const strip = page.locator('#space-progress');
    assert.match(await strip.textContent(), /^ウィンドウ 3 枚を移動中終わるまで/);
    await page.evaluate(() => { emit('space-carry-progress', { phase: 'carry', done: 2, total: 3 }); emit('frontmost-update', 10); });
    await page.waitForTimeout(2600); // 以前はトーストで、移動の途中に消えていた
    assert.match(await strip.textContent(), /移動中 2\/3/);
    assert.equal(await label.textContent(), '移動中 2/3');
    assert.equal(await label.evaluate(el => getComputedStyle(el).opacity), '1');
    assert.deepEqual(await page.evaluate(() => window.calls), [['push-to-space-to', { targetSpaceId: 88 }]]);
    await page.evaluate(() => {
      window.spaces = [{ id: 88, index: 1, isCurrent: true }];
      emit('space-carry-progress', { phase: 'end' });
      window.finish({ ok: true, moved: [10] });
    });
    await page.getByText('デスクトップ 1/1').waitFor();
    assert.equal(await strip.count(), 0);
    // 上部バーの右端のボタンが窓の外に出ない
    for (const width of [760, 821, 900, 1040, 1041, 1120]) {
      await page.setViewportSize({ width, height: 480 });
      const over = await page.evaluate(() => { const t = document.getElementById('titlebar'); return t.scrollWidth - t.clientWidth; });
      assert.ok(over <= 0, `幅 ${width} で ${over}px はみ出す`);
    }
    assert.equal(await page.locator('#space-next-btn').isDisabled(), true);
    assert.equal(await page.locator('#space-prev-btn').isDisabled(), true);
    await page.setViewportSize({ width: 560, height: 340 });
    await label.click();
    const bounds = await popup.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 560 && bounds.y + bounds.height <= 340);
    await page.mouse.click(20, 250);
    assert.equal(await page.evaluate(() => window.overlay), false);
    await label.click();
    await popup.getByText('新しいデスクトップを追加して移動').click();
    assert.equal(await page.evaluate(() => window.calls.at(-1)[0]), 'push-to-new-space');
    await page.evaluate(() => window.finish({ ok: false, message: '追加できませんでした' }));
    await page.getByText('追加できませんでした', { exact: true }).waitFor();
    assert.equal(await label.isDisabled(), false);
    // 左右の矢印: 押した向きを送り、運び終わるまで次を受け付けない
    await page.evaluate(() => {
      window.spaces = [40, 88, 99].map((id, i) => ({ id, index: i + 1, isCurrent: i === 1 }));
      return refreshDeskLabel(true);
    });
    await page.getByText('デスクトップ 2/3').waitFor();
    for (const [id, direction] of [['prev', -1], ['next', 1]]) {
      const arrow = page.locator(`#space-${id}-btn`);
      await arrow.click();
      assert.deepEqual(await page.evaluate(() => window.calls.at(-1)), ['push-to-space', { direction }]);
      assert.equal(await arrow.isDisabled(), true);
      await page.evaluate(() => window.finish({ ok: true, moved: [10] }));
      await page.waitForFunction(i => !document.getElementById(`space-${i}-btn`).disabled, id);
    }
    assert.deepEqual(errors, []);
    console.log('PASS: desktop picker, overlay, rerender, keyboard, move, lock, progress, header width, single desktop, new desktop, error, arrows');
  } finally { await browser.close(); }
}

run().catch(err => { console.error(err); process.exitCode = 1; });
