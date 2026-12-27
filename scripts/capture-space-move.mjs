#!/usr/bin/env node
/**
 * 「どのボタンを押すとデスクトップを移れるか」の案内 GIF を作る。
 *   画面: scripts/demo-space-move.html の枠の中に、本物の workspace.html を偽の IPC で表示する
 *         (名前や端末の中身は架空。OS のデスクトップや作業中の窓には触れない)
 *   出力: assets/demo-space-move.gif
 * 押したボタンが想定どおりの命令を送ったかも確かめる。違っていれば GIF を作らずに失敗する。
 * 必要: playwright-core + ffmpeg + Google Chrome (または TIN_CHROMIUM に Chromium の実行ファイル)
 * 実行: node scripts/capture-space-move.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'assets', 'demo-space-move.gif');
const WINDOWS = ['web-app', 'api-server', 'notes', 'deploy'];
const TEXT = [
  '<b>~/web-app $</b> npm run dev\n  ready on http://localhost:3000',
  '<b>~/api-server $</b> npm test\n  42 passing',
  '<b>~/notes $</b> ls\n  ideas.md  todo.md',
  '<b>~/deploy $</b> ./check.sh\n  all green',
];

const frames = mkdtempSync(join(tmpdir(), 'tin-space-move-'));
const browser = await chromium.launch(process.env.TIN_CHROMIUM ? { executablePath: process.env.TIN_CHROMIUM } : { channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1160, height: 640 }, deviceScaleFactor: 1.5 });
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    if (!location.pathname.endsWith('/workspace.html')) return;
    const events = {};
    window.process = { platform: 'darwin' };
    window.calls = [];
    window.desk = { n: 3, at: 1 };
    window.emit = (channel, ...args) => events[channel]?.({}, ...args);
    window.require = () => ({ ipcRenderer: {
      on(channel, fn) { events[channel] = fn; },
      send() {},
      async invoke(channel, args) {
        if (channel === 'get-spaces') return Array.from({ length: desk.n }, (_, i) => ({ id: 100 + i, index: i + 1, isCurrent: i === desk.at }));
        if (channel === 'get-workspace-theme') return { theme: 'dark' };
        if (!channel.startsWith('push-to-')) return {};
        window.calls.push([channel, args]);
        return new Promise(resolve => { window.finish = resolve; });
      },
    } });
  });
  await page.goto(pathToFileURL(join(HERE, 'demo-space-move.html')).href);
  const tin = page.frames().find(f => f.url().endsWith('/workspace.html'));
  await tin.evaluate(names => emit('hydrate-snapped', names.map((title, slot) => ({ windowNumber: 10 + slot, title, app: 'Terminal', slot }))), WINDOWS);
  await tin.getByText('デスクトップ 2/3').waitFor();
  // 端末は別アプリの窓なので workspace.html には写らない。枠の位置に合わせて架空の端末を後ろに置く
  await page.evaluate(text => {
    const W = 1080, H = 378, top = 36, gap = 12, w = (W - gap * 3) / 2, h = (H - top - gap * 3) / 2;
    terms(text.map((html, i) => ({ html, w, h, x: gap + (i % 2) * (w + gap), y: top + gap + (i >> 1) * (h + gap) })));
  }, TEXT);

  // 撮った時刻も控え、GIF のコマの長さを実際の間隔に合わせる
  const shots = [];
  const film = async ms => {
    const end = Date.now() + ms;
    do {
      const file = join(frames, String(shots.length).padStart(5, '0') + '.png');
      const at = Date.now();
      writeFileSync(file, await page.screenshot());
      shots.push({ file, at });
      await page.waitForTimeout(Math.max(0, 80 - (Date.now() - at)));
    } while (Date.now() < end);
  };
  const point = async (target, hold) => {
    const r = await target.boundingBox();
    await page.evaluate(rect => point(rect), r);
    await film(750);
    await page.evaluate(() => document.getElementById('ring').classList.add('show'));
    await film(hold);
  };
  const press = async target => {
    await page.evaluate(() => document.getElementById('ring').classList.add('press'));
    await film(220);
    await target.click();
    await page.evaluate(() => document.getElementById('ring').classList.remove('press', 'show'));
  };
  const lastCall = () => tin.evaluate(() => calls.at(-1));
  // main が送る合図の順に、行き先 at へ移るところを見せる
  const carry = async (n, at, createFrom) => {
    if (createFrom !== undefined) {
      await tin.evaluate(() => emit('space-carry-progress', { phase: 'create' }));
      await page.evaluate(([n, from]) => desks(n, from), [n, createFrom]);
      await film(900);
    }
    await tin.evaluate(total => emit('space-carry-progress', { phase: 'carry', done: 0, total }), WINDOWS.length);
    await film(700);
    await page.evaluate(([n, at]) => desks(n, at), [n, at]);
    await film(1300);
    await tin.evaluate(([n, at]) => {
      window.desk = { n, at };
      emit('space-carry-progress', { phase: 'end' });
      finish({ ok: true, moved: [10, 11, 12, 13] });
    }, [n, at]);
    await tin.getByText(`デスクトップ ${at + 1}/${n}`).waitFor();
    await film(1100);
  };
  const say = (...a) => page.evaluate(args => caption(...args), a);

  await page.evaluate(() => desks(3, 1));
  await say(1, '右へ移る：上部バーの「›」を押す', 'TiN と、つないだ端末が全部いっしょに動きます');
  const next = tin.locator('#space-next-btn'), prev = tin.locator('#space-prev-btn');
  const label = tin.locator('#space-label-btn'), add = tin.locator('#space-add-btn');
  await point(next, 1300);
  await press(next);
  assert.deepEqual(await lastCall(), ['push-to-space', { direction: 1 }]);
  await say(1, '終わるまで、マウスとキーボードを触らない', '移動中は上部バーに案内が出ます');
  await carry(3, 2);

  await say(2, '左へ戻る：「‹」を押す', 'その向きにデスクトップが無いときは、薄くなって押せません');
  await point(prev, 1300);
  await press(prev);
  assert.deepEqual(await lastCall(), ['push-to-space', { direction: -1 }]);
  await carry(3, 1);

  await say(3, '行き先を選ぶ：まん中の「デスクトップ 2/3」を押す', '離れたデスクトップへも 1 回で移れます');
  await point(label, 1100);
  await press(label);
  const picker = tin.locator('#space-picker');
  await picker.waitFor();
  await film(300);
  await say(3, '残った端末を呼び戻す：「ここに集めて整列」', '別のデスクトップに残った端末を、いまの場所に集めます');
  await point(picker.getByText('ここに集めて整列'), 1500);
  await page.evaluate(() => document.getElementById('ring').classList.remove('show'));
  await say(3, '移りたいデスクトップを選ぶ', '選ぶとすぐに移動が始まります');
  const first = picker.getByText('デスクトップ 1', { exact: true });
  await point(first, 900);
  await press(first);
  assert.deepEqual(await lastCall(), ['push-to-space-to', { targetSpaceId: 100 }]);
  await carry(3, 0);

  await say(4, '新しいデスクトップへ移る：「＋」を押す', 'デスクトップを 1 つ足して、そこへまとめて移ります');
  await point(add, 1300);
  await press(add);
  assert.equal((await lastCall())[0], 'push-to-new-space');
  await carry(4, 3, 0);
  await film(700);
  assert.deepEqual(errors, []);

  const list = shots.flatMap((s, i) => [`file '${s.file}'`, `duration ${((shots[i + 1]?.at ?? s.at + 1200) - s.at) / 1000}`]);
  list.push(`file '${shots.at(-1).file}'`);
  writeFileSync(join(frames, 'list.txt'), list.join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(frames, 'list.txt'), '-vf',
    'fps=10,scale=1160:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', OUT]);
  const sec = (shots.at(-1).at - shots[0].at) / 1000;
  console.log(`PASS: ‹ › 行き先 ＋ の命令を確認。${OUT} (${Math.round(statSync(OUT).size / 1024)} KB, 約 ${Math.round(sec)} 秒, ${shots.length} コマ)`);
} finally {
  await browser.close();
  rmSync(frames, { recursive: true, force: true });
}
