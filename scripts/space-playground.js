#!/usr/bin/env node
// デスクトップ移動を、テスト用の TiN と窓だけで試す場所を作る (macOS)。普段の TiN・端末には触らない。
//
//   node scripts/space-playground.js           自動で › ‹ ＋ とメニュー、運べないときの動きを確かめ、片付けて終わる (約 1 分)
//   node scripts/space-playground.js --keep    確かめたあとも開いたままにする。手で触り、テスト用 TiN を閉じると片付く
//   node scripts/space-playground.js --manual  自動の確認をせず、すぐ手で触る
//   node scripts/space-playground.js --many    端末 16 枚だけを snap し、› ‹ を 2 往復して速さを見る
//
// メインの画面に検証用のデスクトップを 2 枚足し、その中に次の窓を用意する。終わったら足した分だけ消す。
//   snap する: ターミナル 3 枚 (うち 1 枚は Codex のように題名が 1 秒ごとに変わる)・Finder・Chrome (試験専用のプロファイル)
//   snap しない: ターミナル 1 枚 (運ぶときに巻き込まれないかを見る)
// 移動の間は Mission Control が開き、合成のマウスで窓を運ぶ。マウスとキーボードに触らないこと。
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const REPO = path.join(__dirname, '..');
const ax = require(path.join(REPO, 'build', 'Release', 'ax_helper.node'));
const { pressDesktop } = require(path.join(REPO, 'lib', 'space-carry.js'));
const KEEP = process.argv.includes('--keep') || process.argv.includes('--manual');
const AUTO = !process.argv.includes('--manual');
const MANY = process.argv.includes('--many');
const USERDATA = path.join(REPO, '.tin-test-userdata-play');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tin-play-'));
const SHOTS = process.env.TIN_PLAY_SHOTS || TMP;
const STOP = path.join(TMP, 'stop');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const osa = (script, ...args) => execFileSync('osascript', ['-', ...args], { input: script, timeout: 20000 }).toString().trim();
const jxa = code => execFileSync('osascript', ['-l', 'JavaScript', '-e', code], { timeout: 10000 }).toString().trim();
const spaceOf = wn => Number((ax.getSpaceForWindows([wn])[0] || {}).spaceId || 0);

const main = JSON.parse(jxa(`ObjC.import('CoreGraphics'); ObjC.import('ColorSync');
  const d = $.CGMainDisplayID(), b = $.CGDisplayBounds(d);
  JSON.stringify({ x: b.origin.x, y: b.origin.y, width: b.size.width, height: b.size.height,
    id: ObjC.unwrap(ObjC.castRefToObject($.CFUUIDCreateString(null, $.CGDisplayCreateUUIDFromDisplayID(d)))) })`));
const desks = () => ax.getSpacesList().filter(s => s.display === main.id);
const shown = () => desks().find(s => s.isVisible)?.id;
const mc = target => pressDesktop({ ax, sleep }, { source: shown(), displayFrame: main, target });
const goTo = async id => {
  for (let i = 0; i < 2 && shown() !== id; i++) {
    const r = await mc(id);
    if (r.ok) return true;
    log(`デスクトップ ${id} へ切り替えられなかった (${i + 1} 回目): ${r.reason} いま ${shown()}`);
    await sleep(800);
  }
  return shown() === id;
};

// 足したデスクトップを消す。Mission Control を開き、メインの画面の並びでの位置を指定して消す
async function removeDesktop(id) {
  if (!desks().some(s => s.id === id)) return true;
  if (!ax.mcSnapshot()) ax.mcToggle();
  await sleep(900);
  const pos = desks().findIndex(s => s.id === id) + 1;
  try {
    osa(`on run argv
  tell application "System Events" to tell process "Dock"
    repeat with g in (every group of group 1)
      if position of g is {${main.x}, ${main.y}} then
        perform action "AXRemoveDesktop" of button ((item 1 of argv) as integer) of list 1 of group 2 of g
        return "ok"
      end if
    end repeat
  end tell
end run`, String(pos));
  } catch (e) { log('デスクトップを消せなかった', String(e.stderr || e.message).trim()); }
  for (let i = 0; i < 40 && desks().some(s => s.id === id); i++) await sleep(50);
  if (ax.mcSnapshot()) { ax.mcToggle(); for (let i = 0; i < 40 && ax.mcSnapshot(); i++) await sleep(50); }
  await sleep(300);
  return !desks().some(s => s.id === id);
}
// 人が操作している間は始めない
const idle = () => Math.min(...jxa('ObjC.import("CoreGraphics"); [1,3,5,6,10,22].map(t => $.CGEventSourceSecondsSinceLastEventType(1, t)).join(",")').split(',').map(Number));

(async () => {
  const home = shown(), added = [], terms = [];
  let chrome = null, chr = 0, finder = 0, code = 1;
  try {
    if (!home || !ax.isAXTrusted()) throw new Error(home ? 'アクセシビリティの許可がありません' : 'メインの画面のデスクトップが分かりません');
    for (let i = 0; i < Number(process.env.TIN_PLAY_WAIT || 45) * 2 && idle() < 5; i++) { if (!i) log('マウスとキーボードが 5 秒止まるのを待っています'); await sleep(500); }
    if (idle() < 5) throw new Error('操作が続いているので始めませんでした');
    for (let i = 0; i < 2; i++) {
      const r = await mc(null);
      if (!r.ok) throw new Error('検証用のデスクトップを足せませんでした: ' + r.reason);
      added.push(r.target);
    }
    const [A] = added;
    if (!await goTo(A)) throw new Error('検証用のデスクトップへ移れませんでした');
    log(`メインの画面 ${main.width}×${main.height}、元 ${home}、検証用 ${added}`);

    const wait = async (name, pick) => { for (let i = 0; i < 60; i++) { const w = ax.listWindowsAllSpaces().find(pick); if (w) return w; await sleep(200); } throw new Error(name + ' の窓が出ませんでした'); };
    // AppleScript の bounds は画面の並びによって原点がずれる (上に別の画面があると、そちらへ出る) ので、AX で置く
    const place = async (wn, i, width = 420, height = 260) => {
      const w = await wait('試験用', x => x.windowNumber === wn);
      ax.moveWindows([{ ...w, x: main.x + 80 + i * 60, y: main.y + 120 + i * 40, width, height }], false);
    };
    const blink = `while [ ! -e '${STOP}' ]; do printf '\\\\033]0;[ ! ] Action Required | TINPLAY-codex\\\\007'; sleep 1; printf '\\\\033]0;[ . ] Action Required | TINPLAY-codex\\\\007'; sleep 1; done; exit`;
    // --many: 普段の使い方に近い構成 (端末 16 枚だけ、全部 snap)。速さと、山ごと 1 回で動くかを見る
    const cmds = [`echo TINPLAY 端末 1`, `clear; echo '題名が 1 秒ごとに変わる端末 (Codex の再現)'; ${blink}`, `echo TINPLAY 端末 3`, `echo 'snap しない端末 (動かないはず)'`];
    if (MANY) cmds.splice(2, 2, ...Array.from({ length: 14 }, (_, k) => `echo TINPLAY 端末 ${k + 3}`));
    for (const [i, cmd] of cmds.entries()) {
      const id = Number(/window id (\d+)/.exec(osa(`tell application "Terminal" to do script "${cmd}"`))[1]);
      terms.push(id);
      if (i !== 1) osa(`tell application "Terminal"
  set title displays custom title of selected tab of window id ${id} to true
  set custom title of selected tab of window id ${id} to "TINPLAY-${!MANY && i === 3 ? 'other' : i + 1}"
end tell`);
      await place(id, i % 8);
    }
    if (!MANY) {
      const dir = path.join(TMP, 'TINPLAY-finder');
      fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'これはテスト用.txt'), 'TiN のテスト用フォルダ\n');
      finder = Number(osa(`tell application "Finder"
  set w to make new Finder window to (POSIX file "${dir}" as alias)
  return id of w
end tell`));
      await place(finder, 4, 520, 320);
      chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [`--user-data-dir=${TMP}/chrome`, '--no-first-run', '--no-default-browser-check',
        `--window-position=${main.x + 200},${main.y + 160}`, '--window-size=620,460', 'data:text/html,<meta charset=utf-8><title>TINPLAY-chrome</title><h1>テスト用 Chrome</h1>'], { stdio: 'ignore' });
      chr = (await wait('Chrome', w => w.pid === chrome.pid && /TINPLAY-chrome/.test(w.title || ''))).windowNumber;
    }
    if (!await goTo(A)) throw new Error('検証用のデスクトップへ戻れませんでした');
    const snap = MANY ? [...terms] : [terms[0], terms[1], terms[2], finder, chr], others = MANY ? [] : [terms[3]];
    // 窓は最初に別の画面へ出ることがある。検証用のデスクトップに着くまで待つ
    const astray = () => [...snap, ...others].filter(wn => spaceOf(wn) !== A);
    for (let i = 0; i < 20 && astray().length; i++) await sleep(150);
    log(`用意した窓 snap=${snap} snap しない=${others}${astray().length ? ` 検証用の外に出た窓=${astray().map(wn => wn + '@' + spaceOf(wn))}` : ''}`);
    if (others.some(wn => spaceOf(wn) !== A)) throw new Error('snap しない窓を検証用のデスクトップに置けませんでした');

    fs.rmSync(USERDATA, { recursive: true, force: true });
    const env = { ...process.env, TIN_REST_PORT: '37199', TIN_PLAY_KEEP: KEEP ? '1' : '',
      TIN_PLAY_JOB: JSON.stringify({ snap, others, shots: SHOTS, auto: AUTO, many: MANY, bounds: { x: main.x + 40, y: main.y + 60, width: main.width - 80, height: main.height - 160 } }) };
    let out = '';
    await new Promise(resolve => {
      const p = spawn(path.join(REPO, 'node_modules', '.bin', 'electron'), ['.tin-test-wrapper-play.js'], { cwd: REPO, env });
      const timer = KEEP ? null : setTimeout(() => { log('時間切れ'); p.kill(); }, 150000);
      const onData = d => {
        out += d;
        for (const l of String(d).split('\n')) {
          const made = /space-carry\(create\) \d+→(\d+)/.exec(l);
          if (made) added.push(Number(made[1]));
          if (/\[PLAY\]|space-carry\(|refused|one by one|space-carry.*(FAIL|error|did not follow)/.test(l)) console.log('  ' + l.slice(0, 300));
        }
      };
      p.stdout.on('data', onData); p.stderr.on('data', onData);
      p.on('exit', () => { clearTimeout(timer); resolve(); });
    });
    fs.writeFileSync(path.join(SHOTS, 'play.log'), out);
    code = !AUTO || (/\[PLAY\] DONE/.test(out) && !/\[PLAY\] (FAIL|ERROR)/.test(out)) ? 0 : 1;
  } catch (e) { log('ERROR', e.message); }
  finally {
    fs.writeFileSync(STOP, '');
    if (chrome) chrome.kill();
    await sleep(2200);   // 題名を変え続ける端末が自分で終わるのを待つ (動いたまま閉じると確認が出る)
    for (const id of terms) try { osa(`tell application "Terminal" to close (every window whose id is ${id}) saving no`); } catch {}
    if (finder) try { osa(`tell application "Finder" to close Finder window id ${finder}`); } catch {}
    await goTo(home);
    let left = 0;
    for (const id of [...new Set(added)].reverse()) if (!await removeDesktop(id)) left++;
    fs.rmSync(USERDATA, { recursive: true, force: true });
    if (SHOTS !== TMP) fs.rmSync(path.join(TMP, 'chrome'), { recursive: true, force: true });
    fs.rmSync(TMP, { recursive: true, force: true });
    // 閉じた Finder の窓は見えない抜け殻が全デスクトップの一覧に残ることがあるので、見えている窓だけを数える
    const mine = new Set([...terms, finder, chr]);
    const rest = ax.listWindows().map(w => w.windowNumber).filter(wn => mine.has(wn));
    log(`片付け: デスクトップ ${desks().map(s => s.id)} (元 ${home}、いま ${shown()})、消せなかった ${left}、残った試験窓 ${rest.length ? rest : 'なし'}`);
    process.exit(code || left || rest.length ? 1 : 0);
  }
})();
