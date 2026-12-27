// scripts/space-playground.js が起動するテスト用の TiN。普段の TiN とは別の userData で動く。
// 渡された窓を snap し、上部バーの本物のボタン (› ‹ ＋ とメニュー) を押して結果を確かめる。
// TIN_PLAY_KEEP=1 なら確かめたあとも開いたままにする (手で触る用。窓を閉じると終わる)。
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
app.setPath('userData', path.join(__dirname, '.tin-test-userdata-play'));
const ax = require(path.join(__dirname, 'build', 'Release', 'ax_helper.node'));
const JOB = JSON.parse(process.env.TIN_PLAY_JOB);   // { snap:[wn], others:[wn], bounds, shots, auto }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => console.log('[PLAY]', ...a);
// main.js の記録を読み、窓がまとめて 1 回で動いたか (1 枚ずつになっていないか) を見る
const lines = [];
const print = console.log;
console.log = (...a) => { lines.push(a.map(String).join(' ')); print(...a); };
let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; say(ok ? 'PASS' : 'FAIL', name, detail); };
const spaceOf = wn => Number((ax.getSpaceForWindows([wn])[0] || {}).spaceId || 0);
const visible = id => !!ax.getSpacesList().find(s => s.id === id)?.isVisible;
const findWs = () => BrowserWindow.getAllWindows().find(w => { try { return w.webContents.getURL().includes('workspace.html'); } catch { return false; } });

app.whenReady().then(async () => {
  let ws;
  for (let i = 0; i < 60 && !(ws = findWs()); i++) await sleep(200);
  await sleep(1500);
  const js = code => ws.webContents.executeJavaScript(code, true);
  ws.setBounds(JOB.bounds);
  await js(`ipcRenderer.send('rename-workspace', { name: 'テスト用 TiN' })`);
  await js(`ipcRenderer.invoke('set-grid-size', ${JOB.many ? '{ cols: 4, rows: 4 }' : '{ cols: 3, rows: 2 }'})`);
  await sleep(400);
  const all = ax.listWindowsAllSpaces();
  for (const wn of JOB.snap) {
    const w = all.find(x => x.windowNumber === wn);
    const r = w && await js(`ipcRenderer.invoke('snap-external', ${JSON.stringify({ windowNumber: wn, pid: w.pid, app: w.app, title: w.title || '', x: w.x, y: w.y, width: w.width, height: w.height, windowIndex: w.windowIndex || 0 })})`);
    check(`snap ${w ? w.app : wn}`, r && r.ok, r ? `slot=${r.slot ?? ''} ${r.reason || ''}` : '');
    await sleep(250);
  }
  await sleep(1200);
  const wid = ax.getWindowIdFromHandle(ws.getNativeWindowHandle().readBigUInt64LE(0));

  // 本物のボタンを押し、終わるまで待って、TiN・snap した窓・関係ない窓の居場所を読み戻す
  const press = async (label, click, expect, shot, together = true) => {
    const mark = lines.length, from = spaceOf(wid), stay = JOB.others.map(spaceOf), t0 = Date.now();
    app.focus({ steal: true }); ws.focus(); await sleep(250);
    const started = Date.now();
    await js(`(() => { ${click} })()`);
    if (shot) setTimeout(() => ws.webContents.capturePage().then(i => fs.writeFileSync(path.join(JOB.shots, shot), i.toPNG())).catch(() => {}), 900);
    await sleep(300);
    while (Date.now() - t0 < 45000 && await js('spaceBusy()')) await sleep(80);
    const ms = Date.now() - started;
    await sleep(700);
    const to = spaceOf(wid);
    const want = typeof expect === 'function' ? expect(from, to) : to === expect;
    check(`${label}: TiN が行き先に居て、画面もそこ`, want && visible(to), `${from}→${to} ${ms}ms`);
    const left = JOB.snap.filter(wn => spaceOf(wn) !== to);
    check(`${label}: snap した ${JOB.snap.length} 枚が全部そろう`, !left.length, left.length ? `残り ${left}` : '');
    const moved = JOB.others.filter((wn, i) => spaceOf(wn) !== stay[i]);
    check(`${label}: 関係ない窓は動かない`, !moved.length, moved.length ? `動いた ${moved}` : '');
    if (together) {
      const terms = JOB.snap.filter(wn => all.find(w => w.windowNumber === wn)?.app === all.find(w => w.windowNumber === JOB.snap[0])?.app);
      const log = lines.slice(mark).join('\n');
      check(`${label}: 端末 ${terms.length} 枚が一斉に動く`, terms.every(wn => log.includes(`wn=${wn} OK (group of ${terms.length})`)));
    }
    check(`${label}: 上部バーの番号`, await js(`document.getElementById('space-label-btn').textContent.trim()`).then(t => { say('  表示', t); return !/移動中|追加中/.test(t); }));
    return to;
  };
  if (JOB.auto && JOB.many) {
    const home = spaceOf(wid);
    for (const n of [1, 2]) {
      await press(`› 右へ (${n} 回目)`, `document.getElementById('space-next-btn').click()`, (a, b) => b && b !== a);
      await press(`‹ 左へ (${n} 回目)`, `document.getElementById('space-prev-btn').click()`, home);
    }
    say(`DONE ${total - failed}/${total}`);
  } else if (JOB.auto) {
    const home = spaceOf(wid);
    const right = await press('› 右へ', `document.getElementById('space-next-btn').click()`, (a, b) => b && b !== a, 'moving.png');
    await press('‹ 左へ', `document.getElementById('space-prev-btn').click()`, home);
    const known = new Set(ax.getSpacesList().map(s => s.id));
    await press('＋ 新しいデスクトップへ', `document.getElementById('space-add-btn').click()`, (a, b) => b && !known.has(b), 'adding.png');
    const n = await js(`ipcRenderer.invoke('get-spaces').then(l => l.findIndex(s => s.id === ${home}) + 1)`);
    await js(`toggleSpacePicker()`);
    await press('メニューで行き先を選ぶ', `[...document.querySelectorAll('#space-picker button')].find(b => b.textContent === 'デスクトップ ${n}').click()`, home);
    // わざと全部の窓を「覆われている」ことにする。TiN だけが行って離ればなれにならないこと
    const real = ax.hitTestPoint;
    ax.hitTestPoint = () => ({ wn: 1, pid: 1, layer: 21, app: 'テスト用の覆い' });
    try {
      await press('運べないとき', `document.getElementById('space-next-btn').click()`, home, 'refused.png', false);
    } finally { ax.hitTestPoint = real; }
    await press('運べなかったあとの ›', `document.getElementById('space-next-btn').click()`, right);
    // Mission Control の縮小表示を掴めないことにする。予備の方法 (タイトルバーを掴んで切り替える) で 1 枚ずつ運ぶ
    ax.hitTestPoint = (x, y, overMC) => overMC ? { wn: 1, pid: 1, layer: 21, app: 'テスト用の覆い' } : real(x, y);
    try {
      await press('予備の方法で ‹', `document.getElementById('space-prev-btn').click()`, home, undefined, false);
    } finally { ax.hitTestPoint = real; }
    say(`DONE ${total - failed}/${total}`);
  }
  if (!process.env.TIN_PLAY_KEEP) setTimeout(() => app.quit(), 300);
  else { say('READY 手で試せます。テスト用 TiN の窓を閉じると片付けます'); ws.on('closed', () => app.quit()); }
}).catch(e => { say('ERROR', e && (e.stack || e)); setTimeout(() => app.quit(), 300); });

require(path.join(__dirname, 'main.js'));
