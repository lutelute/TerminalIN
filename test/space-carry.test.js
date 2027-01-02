// test/space-carry.test.js — TiN ごと端末を別デスクトップへ運ぶ手順 (lib/space-carry.js)
//
// 実機の要点 (2026-11-03 実測) をそのまま偽の ax で再現して、手順の組み立てを確かめる:
//   - 切替キーは隣のデスクトップへ 1 つずつ。フルスクリーンも 1 つと数える
//   - タイトルバーを掴んだまま切り替えた窓だけが付いてくる
//   - 掴む点に別の窓が被っていたら押さない
// 実行: npm test

const { test } = require('node:test');
const assert = require('node:assert');
const { planCarry, groupCarry, workspaceDesktops, pressDesktop, visibleSpace, windowsOnTinSpace, grabCandidates, carryToSpace, chooseMcGrab, chooseMcGroupGrab, planMcHide, mcClusters, mcIconPoint, pickMcDisplay, mcTitleKey } = require('../lib/space-carry');

const D = 'disp-1';
const SPACES = [
  { id: 3, index: 1, type: 0, display: D },
  { id: 10, index: 2, type: 0, display: D },
  { id: 375, index: 3, type: 4, display: D },   // フルスクリーンのアプリ
  { id: 20, index: 4, type: 0, display: D },
  { id: 99, index: 5, type: 0, display: 'disp-2' },
];

// ────────────────────────── planCarry ──────────────────────────

test('planCarry: 右隣のデスクトップへ 1 つ', () => {
  assert.deepStrictEqual(planCarry(SPACES, 3, { direction: 1 }),
    { ok: true, source: 3, target: 10, steps: 1, path: [3, 10], barIndex: 1, barCount: 4 });
});

test('planCarry: 方向指定はフルスクリーンを飛ばして次の通常デスクトップへ (通過は数える)', () => {
  assert.deepStrictEqual(planCarry(SPACES, 10, { direction: 1 }),
    { ok: true, source: 10, target: 20, steps: 2, path: [10, 375, 20], barIndex: 3, barCount: 4 });
});

test('planCarry: 左へも同じ', () => {
  assert.deepStrictEqual(planCarry(SPACES, 20, { direction: -1 }),
    { ok: true, source: 20, target: 10, steps: -2, path: [20, 375, 10], barIndex: 1, barCount: 4 });
});

test('planCarry: 端では折り返さない', () => {
  assert.strictEqual(planCarry(SPACES, 3, { direction: -1 }).reason, 'edge');
  assert.strictEqual(planCarry(SPACES, 20, { direction: 1 }).reason, 'edge');
});

test('planCarry: 行き先指定 — 離れたデスクトップは path に途中を全部含む', () => {
  assert.deepStrictEqual(planCarry(SPACES, 3, { targetSpaceId: 20 }),
    { ok: true, source: 3, target: 20, steps: 3, path: [3, 10, 375, 20], barIndex: 3, barCount: 4 });
});

test('planCarry: 行き先にフルスクリーン・今のデスクトップ・別ディスプレイは選べない', () => {
  assert.strictEqual(planCarry(SPACES, 3, { targetSpaceId: 375 }).reason, 'fullscreen-target');
  assert.strictEqual(planCarry(SPACES, 3, { targetSpaceId: 3 }).reason, 'same-space');
  assert.strictEqual(planCarry(SPACES, 3, { targetSpaceId: 99 }).reason, 'other-display');
  assert.strictEqual(planCarry(SPACES, 3, { targetSpaceId: 12345 }).reason, 'no-target');
  assert.strictEqual(planCarry(SPACES, 777, { direction: 1 }).reason, 'no-active-space');
});

// ────────────────────────── grabCandidates ──────────────────────────

test('grabCandidates: タイトルバーの高さで、信号機ボタンと右端を避ける', () => {
  const f = { x: 100, y: 200, width: 600, height: 400 };
  const pts = grabCandidates(f);
  assert.ok(pts.length >= 3);
  for (const p of pts) {
    assert.strictEqual(p.y, 210);
    assert.ok(p.x >= f.x + 78 && p.x <= f.x + f.width - 16, `x=${p.x}`);
  }
});

test('grabCandidates: 29 桁の狭い端末 (240px) でも候補が残る', () => {
  const pts = grabCandidates({ x: 259, y: 73, width: 240, height: 441 });
  assert.ok(pts.length >= 2, JSON.stringify(pts));
});

test('grabCandidates: 幅が取れない窓は候補なし', () => {
  assert.deepStrictEqual(grabCandidates(null), []);
  assert.deepStrictEqual(grabCandidates({ x: 0, y: 0, width: 0, height: 0 }), []);
});

// ────────────────────────── carryToSpace (偽の ax) ──────────────────────────

// 窓: { wn, pid, space, frame, carryable } / tin: 自分の窓 (SLS で送れる)
function fakeAx({ spaces = SPACES, active = 3, windows = [], own = [], covers = [], dropHotkeys = 0 } = {}) {
  const st = { active, held: null, mouseDown: false, cursor: { x: 5, y: 5 }, log: [] };
  const byWn = new Map(windows.map(w => [w.wn, { ...w }]));
  const ownSpace = new Map(own.map(w => [w, active]));
  const order = spaces.filter(s => s.display === D).map(s => s.id);
  const inFrame = (f, x, y) => x >= f.x && x < f.x + f.width && y >= f.y && y < f.y + f.height;
  let front = null;   // 最後に raise された窓
  const ax = {
    getActiveSpaceId: () => st.active,
    getSpaceForWindows: (wns) => wns.map(wn => ({ wn, spaceId: byWn.has(wn) ? byWn.get(wn).space : (ownSpace.get(wn) || 0) })),
    getWindowBounds: (wns) => wns.filter(wn => byWn.has(wn)).map(wn => ({ wn, ...byWn.get(wn).frame })),
    raiseWindows: (cmds) => { front = cmds[0].windowNumber; st.log.push(`raise ${front}`); return 1; },
    activateApp: () => true,
    hitTestPoint: (x, y) => {
      for (const c of covers) if (c.space === st.active && inFrame(c.frame, x, y)) return { wn: c.wn };
      const here = [...byWn.values()].filter(w => w.space === st.active && inFrame(w.frame, x, y));
      here.sort((a, b) => (b.wn === front) - (a.wn === front));
      return here[0] ? { wn: here[0].wn } : null;
    },
    postMouse: (kind, x, y) => {
      if (kind === 'drag' && st.held) {   // 掴んだ窓はカーソルに付いてくる
        const w = byWn.get(st.held);
        w.frame = { ...w.frame, x: w.frame.x + x - st.cursor.x };
      }
      st.cursor = { x, y };
      if (kind === 'down') {
        st.mouseDown = true;
        st.log.push('down');
        const hit = ax.hitTestPoint(x, y);
        const w = hit && byWn.get(hit.wn);
        st.held = w && w.carryable !== false && !(w.buttons || []).some(b => inFrame(b, x, y)) ? w.wn : null;
      }
      if (kind === 'up') { st.mouseDown = false; st.held = null; }
    },
    postHotkey: (keyCode) => {
      if (dropHotkeys > 0) { dropHotkeys--; st.log.push('dropped'); return; }   // 押下の取りこぼし
      const i = order.indexOf(st.active);
      const j = keyCode === 124 ? i + 1 : i - 1;
      if (j < 0 || j >= order.length) return;
      st.active = order[j];
      st.log.push(`switch ${st.active}`);
      if (st.held && !byWn.get(st.held).slips) byWn.get(st.held).space = st.active;   // slips: 切り替わりで手から離れる
    },
    getCursorPosition: () => ({ ...st.cursor }),
    warpCursor: (x, y) => { st.cursor = { x, y }; st.log.push('warp'); },
    moveWindowsToSpaceId: (wns, sid) => { for (const w of wns) if (ownSpace.has(w)) ownSpace.set(w, sid); return wns.length; },
    isMouseButtonDown: () => st.mouseDown,
  };
  return { ax, st, byWn, ownSpace };
}
const HK = { left: { keyCode: 123, modifiers: 0x840000 }, right: { keyCode: 124, modifiers: 0x840000 } };
const deps = (ax) => ({ ax, sleep: async () => {}, log: () => {} });
function fakeSleep(t) {
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  return async ms => { now += ms; };
}
const term = (wn, x, extra = {}) => ({ wn, pid: 500 + wn, space: 3, frame: { x, y: 100, width: 300, height: 300 }, ...extra });
const ext = (w) => ({ wn: w.wn, pid: w.pid, app: 'Terminal', title: `t${w.wn}` });

test('carryToSpace: 端末 2 枚 + TiN を右隣へ。途中で 1 回だけ戻り、最後は行き先に居る', async () => {
  const wins = [term(1, 0), term(2, 400)];
  const { ax, st, byWn, ownSpace } = fakeAx({ windows: wins, own: [900, 901] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900, 901] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(r.moved, [1, 2]);
  assert.strictEqual(byWn.get(1).space, 10);
  assert.strictEqual(byWn.get(2).space, 10);
  assert.strictEqual(ownSpace.get(900), 10);
  assert.strictEqual(r.endedOn, 10);
  // 行き(1) → 戻り → 行き(2) の 3 回だけ切り替える
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('switch')), ['switch 10', 'switch 3', 'switch 10']);
  assert.strictEqual(st.log[st.log.length - 1], 'warp');   // カーソルは元の位置へ
  assert.deepStrictEqual(st.cursor, { x: 5, y: 5 });
});

test('切替キーの方式: ボタンや検索欄を掴んで窓が動かなければ、切り替えずに別の点を掴み直す', async () => {
  // タイトルバーの右側 (候補の先頭 2 つ) が検索欄の窓。左側なら動かせる
  const w = term(1, 0, { frame: { x: 0, y: 100, width: 600, height: 300 }, buttons: [{ x: 400, y: 100, width: 200, height: 40 }] });
  const { ax, st, byWn } = fakeAx({ windows: [w], own: [900] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: [ext(w)], ownWns: [900] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(byWn.get(1).space, 10);
  assert.deepStrictEqual(st.log.filter(l => /down|switch/.test(l)), ['down', 'down', 'down', 'switch 10']);
});

test('切替キーの方式: どこを掴んでも動かない窓では、画面を切り替えない', async () => {
  const w = term(1, 0, { carryable: false });
  const { ax, st } = fakeAx({ windows: [w] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: [ext(w)], stayTogether: true, ownWns: [900] });
  assert.deepStrictEqual(r.failed.map(f => f.reason), ['not-carried']);
  assert.ok(!st.log.some(l => l.startsWith('switch')) , st.log.join(','));
  assert.strictEqual(st.mouseDown, false);
});

test('carryToSpace: フルスクリーンを挟んだ行き先でも、掴んだまま通過して着く', async () => {
  const wins = [term(1, 0, { space: 10 })];
  const { ax, byWn } = fakeAx({ active: 10, windows: wins, own: [900] });
  const plan = planCarry(SPACES, 10, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(byWn.get(1).space, 20);
  assert.strictEqual(r.endedOn, 20);
});

test('carryToSpace: 掴む点が別の窓に隠れていたら押さずに失敗として返す (他の窓は運ぶ)', async () => {
  const wins = [term(1, 0), term(2, 400)];
  // 端末 1 のタイトルバー全体を覆う、クリックを受け取る窓
  const covers = [{ wn: 77, space: 3, frame: { x: 0, y: 90, width: 320, height: 40 } }];
  const { ax, byWn } = fakeAx({ windows: wins, own: [900], covers });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.failed.map(f => [f.wn, f.reason]), [[1, 'covered']]);
  assert.strictEqual(byWn.get(1).space, 3);
  assert.strictEqual(byWn.get(2).space, 10);
  assert.strictEqual(r.endedOn, 10);
});

test('carryToSpace: 掴めない窓 (タイトルバー無し) は not-carried、最後は行き先へ移って終わる', async () => {
  const wins = [term(1, 0, { carryable: false })];
  const { ax, ownSpace } = fakeAx({ windows: wins, own: [900] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
  assert.deepStrictEqual(r.failed.map(f => f.reason), ['not-carried']);
  assert.strictEqual(ownSpace.get(900), 10);
  assert.strictEqual(r.endedOn, 10);
});

test('carryToSpace: 既に行き先に居る窓はそのまま成功扱い、元にも行き先にも無い窓は触らない', async () => {
  const wins = [term(1, 0, { space: 10 }), term(2, 400, { space: 20 })];
  const { ax, st } = fakeAx({ windows: wins, own: [900] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
  assert.deepStrictEqual(r.moved, [1]);
  assert.deepStrictEqual(r.failed.map(f => [f.wn, f.reason]), [[2, 'not-on-source']]);
  assert.ok(!st.log.some(l => l.startsWith('raise')), '触らない窓を raise していない');
});

test('carryToSpace: 切替キーの押下が落ちても、元の所に留まっていれば 1 回だけ押し直して運ぶ', async () => {
  const wins = [term(1, 0)];
  const { ax, st, byWn } = fakeAx({ windows: wins, own: [900], dropHotkeys: 1 });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const realSleep = { ax, sleep: async () => {}, log: () => {} };
  // waitActive は実時間で待つので、偽の時計を進めずに済むよう Date.now を早送りする
  const now0 = Date.now; let t = now0();
  Date.now = () => (t += 200);
  try {
    const r = await carryToSpace(realSleep, { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(byWn.get(1).space, 10);
    assert.deepStrictEqual(st.log.filter(l => l === 'dropped' || l.startsWith('switch')), ['dropped', 'switch 10']);
  } finally { Date.now = now0; }
});

// ────────────────────────── Mission Control でまとめて運ぶ ──────────────────────────
// 偽の Mission Control: 今のデスクトップの窓を縮小表示 (手前から奥) で出し、スペースバーは上端に
// カーソルが来ると広がる。縮小表示を押して、広がったスペースバーのデスクトップで離すとその窓が移る。
// デスクトップを押すと Mission Control が閉じてそこへ切り替わる。
function fakeMc(opts = {}) {
  const f = fakeAx(opts);
  const { ax, st, byWn } = f;
  const order = SPACES.filter(s => s.display === D).map(s => s.id);
  const mc = { open: false, expanded: false, held: null, toggles: 0, drops: 0, overlays: opts.overlays || [] };
  // thumbs: wn → 縮小表示の枠 (指定が無ければ横に並べる)。z は小さいほど手前
  const thumbOf = (w, i) => (opts.thumbs && opts.thumbs[w.wn]) || { x: 100 + i * 200, y: 300, w: 180, h: 120 };
  const barBtn = (k) => mc.expanded ? { x: 300 + k * 170, y: 46, w: 139, h: 90 } : { x: 500 + k * 120, y: -32, w: 88, h: 24 };
  const thumbs = () => [...byWn.values()].filter(w => w.space === st.active)
    .map((w, i) => ({ wn: w.wn, title: w.title || `t${w.wn}`, z: w.z || 0, ...thumbOf(w, i) }))
    .sort((a, b) => a.z - b.z);
  const inR = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  ax.mcToggle = () => { mc.open = !mc.open; mc.expanded = false; mc.toggles++; st.log.push(mc.open ? 'mc open' : 'mc close'); return true; };
  ax.mcSnapshot = () => mc.open ? [{ x: 0, y: 0, w: 1512, h: 982,
    windows: thumbs().map(({ title, x, y, w, h }) => ({ title, x, y, w, h })),
    spaces: order.map((id, k) => ({ title: `d${k + 1}`, ...barBtn(k) })) }] : null;
  ax.mcPressSpace = (di, k) => {
    if (!mc.open || di !== 0) return false;
    mc.open = false; st.active = order[k]; st.log.push(`press ${order[k]}`); return true;
  };
  const baseHit = ax.hitTestPoint;
  ax.hitTestPoint = (x, y, overMissionControl) => {
    assert.strictEqual(!!overMissionControl, mc.open, 'Dock を優先するのは MC が開いている間だけ');
    if (!mc.open) return baseHit(x, y);
    for (const o of mc.overlays) if (inR(o, x, y)) return { wn: 91, app: 'KeyCastr', layer: 1000 };
    return { wn: 20, app: 'Dock', layer: 20 };
  };
  // 最小化: しまった窓はどのデスクトップにも出ず (縮小表示にも出ない)、解除するとしまったデスクトップへ戻る。
  // stuckMinimize に挙げた窓はしまえない (しまう前のまま見えている)
  if (!opts.noMinimize) ax.setWindowsMinimized = (cmds, m) => {
    let n = 0;
    for (const c of cmds) {
      const w = byWn.get(c.windowNumber);
      if (!w || (opts.stuckMinimize || []).includes(w.wn)) continue;
      if (m && !w.minimized) { w.minimized = true; w.minSpace = w.space; w.space = 0; n++; }
      else if (!m && w.minimized) {
        w.minimized = false; w.space = w.minSpace; n++;
        // 実機: 別のデスクトップから解くと、窓は元のデスクトップへ戻り、画面もそこへ引き戻される
        if (!mc.open && st.active !== w.minSpace) { st.active = w.minSpace; st.log.push(`pulled back ${w.minSpace}`); }
      }
    }
    st.log.push(`${m ? 'hide' : 'unhide'} ${cmds.map(c => c.windowNumber).join('+')}`);
    return n;
  };
  const basePost = ax.postMouse;
  ax.postMouse = (kind, x, y) => {
    if (!mc.open) return basePost(kind, x, y);
    st.cursor = { x, y };
    if (kind === 'down') {
      // 山 (重なった縮小表示) の下端中央のアイコンを押すと山ごと掴む
      const ts = thumbs();
      const cl = mcClusters(ts).find(c => { const p = mcIconPoint(c); return Math.abs(p.x - x) <= 18 && Math.abs(p.y - y) <= 18; });
      if (cl) { mc.held = cl.map(t => t.wn); st.log.push(`grab group ${mc.held.join('+')}`); }
      else { const t = ts.find(t => inR(t, x, y)); mc.held = t ? [t.wn] : null; st.log.push(`grab ${t ? t.wn : null}`); }
    }
    if (kind === 'drag' && y < 20) mc.expanded = true;
    if (kind === 'up') {
      const k = order.findIndex((_, i) => inR(barBtn(i), x, y));
      if (mc.held && !opts.missDrops?.includes(mc.drops + 1) && k >= 0 && SPACES.find(s => s.id === order[k]).type === 0) {
        for (const wn of mc.held) byWn.get(wn).space = order[k];
        // 実機で起きた「1 枚のつもりが関係ない窓まで移った」の再現 (最初のドロップだけ)
        if (opts.strayOnDrop && !mc.strayDone) { mc.strayDone = true; for (const wn of opts.strayOnDrop) byWn.get(wn).space = order[k]; }
      }
      // 実機で起きた「落としたあと (並べ直しの途中に背景を押して) Mission Control が閉じる」の再現
      mc.drops++;
      if (opts.closeAfterDrops?.includes(mc.drops)) { mc.open = false; st.log.push('mc closed by itself'); }
      mc.held = null;
    }
  };
  return { ...f, mc };
}
const liveFrom = (byWn) => () => new Map([...byWn.values()].map(w => [w.wn, w.title || `t${w.wn}`]));
// 元のデスクトップで今見えている窓 (main の axHelper.listWindows に相当)
const visibleFrom = (byWn, st) => () => [...byWn.values()].filter(w => w.space === st.active).map(w => ({ windowNumber: w.wn, pid: w.pid, app: w.app || 'Terminal', title: w.title || `t${w.wn}`, x: w.frame.x, y: w.frame.y, width: w.frame.width, height: w.frame.height }));
const STACK = { 1: { x: 400, y: 200, w: 130, h: 120 }, 2: { x: 404, y: 204, w: 130, h: 120 }, 3: { x: 408, y: 208, w: 130, h: 120 } };

test('Mission Control: 3 枚を画面を切り替えずに運び、TiN を送ってから行き先を押して終わる', async () => {
  const wins = [term(1, 0), term(2, 400), term(3, 800)];
  const { ax, st, byWn, ownSpace, mc } = fakeMc({ windows: wins, own: [900] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn) }, { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual([1, 2, 3].map(w => byWn.get(w).space), [10, 10, 10]);
  assert.strictEqual(ownSpace.get(900), 10);
  assert.strictEqual(st.active, 10);
  assert.ok(!st.log.some(l => l.startsWith('switch')), '切替キーを使っていない: ' + st.log.join(','));
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('mc') || l.startsWith('press')), ['mc open', 'press 10']);
  assert.strictEqual(mc.open, false);
});

test('Mission Control: 関係ない窓と同じ題名の端末は運ばず、切替キーの方式に回す (関係ない窓は動かない)', async () => {
  const wins = [term(1, 0, { title: '-zsh' }), term(2, 400, { title: 'mine' }), term(7, 800, { title: '-zsh' })];   // 7 は TiN に繋いでいない
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [900] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const exts = [{ wn: 1, pid: 501, app: 'Terminal', title: '-zsh' }, { wn: 2, pid: 502, app: 'Terminal', title: 'mine' }];
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn) }, { plan, hotkeys: HK, externals: exts, ownWns: [900] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(byWn.get(1).space, 10);
  assert.strictEqual(byWn.get(2).space, 10);
  assert.strictEqual(byWn.get(7).space, 3, '同名の関係ない窓は元のまま');
  assert.ok(st.log.includes('mc close'), 'Mission Control を閉じてから切替キーで運んだ');
  assert.ok(st.log.some(l => l.startsWith('switch')));
});

test('Mission Control: 重なった縮小表示は、運ぶ端末だけが重なる点を掴む', async () => {
  // 7 (関係ない窓) が手前で 1 と半分重なる。1 の右半分は 7 に掛からない
  const wins = [term(1, 0), term(7, 400, { z: -1 })];
  const thumbs = { 1: { x: 100, y: 300, w: 180, h: 120 }, 7: { x: 20, y: 300, w: 170, h: 120 } };
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [], thumbs });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn) }, { plan, hotkeys: HK, externals: [ext(wins[0])], ownWns: [] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(byWn.get(1).space, 10);
  assert.strictEqual(byWn.get(7).space, 3);
  assert.ok(!st.log.includes('grab 7'), st.log.join(','));
});

test('Mission Control: KeyCastr などの浮いた窓が被った点は避ける', async () => {
  const wins = [term(1, 0)];
  const { ax, byWn } = fakeMc({ windows: wins, own: [], overlays: [{ x: 100, y: 300, w: 120, h: 120 }] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn) }, { plan, hotkeys: HK, externals: [ext(wins[0])], ownWns: [] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(byWn.get(1).space, 10);
});

test('Mission Control: 開いたまま残っていたら閉じてから運ぶ', async () => {
  const wins = [term(1, 0)];
  const { ax, st, byWn, mc } = fakeMc({ windows: wins, own: [] });
  mc.open = true;
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn) }, { plan, hotkeys: HK, externals: [ext(wins[0])], ownWns: [] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('mc')), ['mc close', 'mc open']);
  assert.strictEqual(mc.open, false);
});

test('Mission Control: 行き先を押しても閉じなかったら閉じる', async () => {
  const wins = [term(1, 0)];
  const { ax, st, byWn, mc } = fakeMc({ windows: wins, own: [] });
  const press = ax.mcPressSpace;
  ax.mcPressSpace = (di, k) => { const ok = press(di, k); mc.open = true; return ok; };   // 切り替わったが開いたまま
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const now0 = Date.now; let t = now0();
  Date.now = () => (t += 100);
  try {
    const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn) }, { plan, hotkeys: HK, externals: [ext(wins[0])], ownWns: [] });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
  } finally { Date.now = now0; }
  assert.strictEqual(mc.open, false, st.log.join(','));
  assert.strictEqual(st.active, 10);
});

test('chooseMcGrab: 運ぶ端末でない縮小表示に掛かる点は選ばない・候補が無ければ null', () => {
  const thumbs = [{ title: 'other', x: 0, y: 0, w: 100, h: 100 }, { title: 'mine', x: 0, y: 0, w: 100, h: 100 }];
  assert.strictEqual(chooseMcGrab(thumbs, [{ wn: 1, title: 'mine' }]), null, '完全に覆われていたら掴まない');
  const p = chooseMcGrab([{ title: 'mine', x: 0, y: 0, w: 100, h: 100 }, { title: 'other', x: 60, y: 0, w: 100, h: 100 }], [{ wn: 1, title: 'mine' }]);
  assert.ok(p && p.x < 60, JSON.stringify(p));
});

test('pickMcDisplay: 1 画面ならそれ、複数なら frame、無ければスペースバーの数で選ぶ', () => {
  const a = { x: 0, y: 0, w: 1512, h: 982, spaces: [1, 2, 3] }, b = { x: 1512, y: 0, w: 1920, h: 1080, spaces: [1, 2] };
  assert.strictEqual(pickMcDisplay([a], null, 9), a);
  assert.strictEqual(pickMcDisplay([a, b], { x: 1512, y: 0, width: 1920, height: 1080 }, 3), b);
  assert.strictEqual(pickMcDisplay([a, b], null, 2), b);
  assert.strictEqual(pickMcDisplay([a, b], null, 5), null);
  assert.strictEqual(pickMcDisplay(null, null, 2), null);
});

test('mcTitleKey: claude の印と前面の処理名の入れ替わりを無視する', () => {
  const a = 'proj-a — ◑ some task — caffeinate ◂ claude — 43×33';
  const b = 'proj-a — ✳ some task — node ◂ claude — 43×33';
  assert.strictEqual(mcTitleKey(a), mcTitleKey(b));
  assert.notStrictEqual(mcTitleKey(a), mcTitleKey('proj-b — ✳ other task — node ◂ claude — 43×33'));
  assert.strictEqual(mcTitleKey('⠂ build — -zsh'), mcTitleKey('⠐ build — -zsh'));
});

test('chooseMcGrab: 題名の印が変わっていても運ぶ端末と分かる・重なりの細い縁でも掴める', () => {
  const thumbs = [
    { title: 'other — -zsh', x: 0, y: 0, w: 100, h: 100 },                       // 手前の関係ない窓
    { title: 'proj — ◑ task — caffeinate ◂ claude', x: 3, y: 3, w: 100, h: 100 },  // 右と下に 3px だけ覗く
  ];
  const p = chooseMcGrab(thumbs, [{ wn: 1, title: 'proj — ✳ task — node ◂ claude' }]);
  assert.ok(p && (p.x > 100 || p.y > 100), JSON.stringify(p));
  assert.strictEqual(p.thumb, thumbs[1]);
});

test('Mission Control: 山の窓が全部 TiN の端末なら、アイコンを掴んで山ごと 1 回で運ぶ', async () => {
  const wins = [term(1, 0), term(2, 400), term(3, 800)];
  const { ax, st, byWn, ownSpace } = fakeMc({ windows: wins, own: [900], thumbs: STACK });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual([1, 2, 3].map(w => byWn.get(w).space), [10, 10, 10]);
  assert.strictEqual(ownSpace.get(900), 10);
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('grab')), ['grab group 1+2+3'], st.log.join(','));
});

test('Mission Control: (最小化できないとき) 山に TiN に繋いでいない窓があれば山ごとは使わず、アイコンも掴まない (関係ない窓は動かない)', async () => {
  const wins = [term(1, 0), term(2, 400), term(7, 800, { title: 'not-mine' })];
  const thumbs = { 1: STACK[1], 2: STACK[2], 7: STACK[3] };
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [], thumbs, noMinimize: true });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: [ext(wins[0]), ext(wins[1])], ownWns: [] });
  assert.strictEqual(byWn.get(7).space, 3, '関係ない窓は元のまま: ' + st.log.join(','));
  assert.ok(!st.log.some(l => l.startsWith('grab group')), st.log.join(','));
  assert.ok(!r.failed.some(f => f.reason === 'stray'));
});

test('Mission Control: (最小化できないとき) 同じアプリの見えている窓に関係ない窓があれば (山が別でも) 山ごとは使わない', async () => {
  const wins = [term(1, 0), term(2, 400), term(7, 800, { title: 'not-mine' })];   // 7 は離れた所に居る
  const thumbs = { 1: STACK[1], 2: STACK[2], 7: { x: 1000, y: 600, w: 130, h: 120 } };
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [], thumbs, noMinimize: true });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: [ext(wins[0]), ext(wins[1])], ownWns: [] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(!st.log.some(l => l.startsWith('grab group')), st.log.join(','));
  assert.strictEqual(byWn.get(7).space, 3);
});

test('chooseMcGroupGrab / mcIconPoint: アイコンは山の外接矩形の下端中央', () => {
  const c = [{ title: 'a', x: 100, y: 100, w: 100, h: 100 }, { title: 'b', x: 110, y: 110, w: 100, h: 100 }];
  assert.deepStrictEqual(mcIconPoint(c), { x: 155, y: 204 });
  assert.strictEqual(mcClusters([...c, { title: 'z', x: 500, y: 500, w: 50, h: 50 }]).length, 2);
  const ours = [{ wn: 1, title: 'a', app: 'Terminal' }, { wn: 2, title: 'b', app: 'Terminal' }];
  assert.deepStrictEqual(chooseMcGroupGrab(c, ours, new Set(['Terminal'])), { x: 155, y: 204, size: 2, title: 'a', key: 'a\nb' });
  assert.strictEqual(chooseMcGroupGrab(c, ours, new Set(['Terminal']), () => true, new Set(['a\nb'])), null, '動かなかった山は飛ばす');
  assert.strictEqual(chooseMcGroupGrab(c, ours, new Set()), null, '安全なアプリが無ければ使わない');
  assert.strictEqual(chooseMcGroupGrab(c, ours.slice(0, 1), new Set(['Terminal'])), null, '山に関係ない窓がある');
});

test('Mission Control: アプリが 2 つ (Terminal と iTerm) なら山ごとを 2 回で、10 枚超でも 2 回のドラッグで運ぶ', async () => {
  const wins = [], thumbs = {};
  for (let i = 1; i <= 12; i++) {
    const iterm = i > 7;
    wins.push(term(i, 0, { app: iterm ? 'iTerm2' : 'Terminal' }));
    thumbs[i] = iterm ? { x: 900 + i * 3, y: 300 + i * 3, w: 130, h: 120 } : { x: 300 + i * 3, y: 300 + i * 3, w: 130, h: 120 };
  }
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [900], thumbs });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: wins.map(w => ({ ...ext(w), app: w.app })), ownWns: [900] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(wins.every(w => byWn.get(w.wn).space === 10));
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('grab')).map(l => l.split(' ').slice(0, 2).join(' ')), ['grab group', 'grab group'], st.log.join(','));
});

test('Mission Control: 次の山は新しい配置を 380ms 空けて再確認。古い配置や動いている間は掴まない', async t => {
  const sleep = fakeSleep(t);
  for (const mode of ['stable', 'late', 'unstable']) {
    const wins = [term(1, 0), term(2, 400), term(3, 800, { app: 'iTerm2' }), term(4, 900, { app: 'iTerm2' })];
    const thumbs = { ...STACK, 3: { ...STACK[1], x: 800 }, 4: { ...STACK[2], x: 804 } };
    const { ax, st, mc, byWn } = fakeMc({ windows: wins, thumbs });
    const snap = ax.mcSnapshot, post = ax.postMouse;
    let original, up, nextMove, reads = 0;
    ax.mcSnapshot = () => {
      const d = snap();
      if (d && !mc.drops) original = d;
      if (d && mc.drops === 1 && !nextMove) {
        reads++;
        if (mode === 'late' && reads === 1) return original;   // 所属だけ先に反映された
        if (mode === 'unstable' || (mode === 'late' && reads === 2)) {
          d[0].windows.forEach(w => { w.x += 50 + reads; });
        }
      }
      return d;
    };
    ax.postMouse = (kind, x, y) => {
      if (mc.open && kind === 'move' && mc.drops === 1) nextMove = Date.now();
      if (mc.open && kind === 'up' && !mc.drops) up = Date.now();
      post(kind, x, y);
    };
    const r = await carryToSpace({ ax, sleep, sourceWindows: visibleFrom(byWn, st) },
      { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.map(w => ({ ...ext(w), app: w.app || 'Terminal' })) });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    if (mode === 'unstable') {
      assert.strictEqual(nextMove, undefined, '時間切れの枠では押さない');
      assert.strictEqual(mc.drops, 1);
    } else {
      assert.strictEqual(nextMove - up, mode === 'stable' ? 500 : 120 + 60 + 380 + 380);
      assert.deepStrictEqual(st.log.filter(l => l.startsWith('grab')), ['grab group 1+2', 'grab group 3+4']);
    }
  }
});

test('Mission Control: 山が動かなければ 1 回だけ山ごと再試行。2 度失敗したら個別に運ぶ', async t => {
  const sleep = fakeSleep(t);
  for (const missDrops of [[1], [1, 2]]) {
    const wins = [term(1, 0), term(2, 400)];
    const { ax, st, byWn } = fakeMc({ windows: wins, thumbs: STACK, missDrops });
    const r = await carryToSpace({ ax, sleep, sourceWindows: visibleFrom(byWn, st) },
      { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.map(ext) });
    assert.strictEqual(r.ok, true);
    const grabs = st.log.filter(l => l.startsWith('grab'));
    assert.deepStrictEqual(grabs.slice(0, 2), ['grab group 1+2', 'grab group 1+2']);
    assert.strictEqual(grabs.length, missDrops.length === 1 ? 2 : 4);
    if (missDrops.length > 1) assert.match(grabs[2], /^grab [12]$/);
  }
});

test('Mission Control: 行き先を押す API がなくても山を運び、閉じて切替キーで移る', async () => {
  const wins = [term(1, 0), term(2, 400)];
  const { ax, st, byWn } = fakeMc({ windows: wins, thumbs: STACK });
  delete ax.mcPressSpace;
  const r = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.map(ext) });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(st.log, ['mc open', 'grab group 1+2', 'mc close', 'switch 10', 'warp']);
});

test('Mission Control: 行き先を押せず切替キーも無効なら、行けない場所へ山だけを送らない', async () => {
  const wins = [term(1, 0), term(2, 400)];
  const { ax, st, byWn, mc, ownSpace } = fakeMc({ windows: wins, own: [900], thumbs: STACK });
  delete ax.mcPressSpace;
  const r = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: {}, externals: wins.map(ext), ownWns: [900], stayTogether: true });
  assert.strictEqual(r.stayed, true);
  assert.strictEqual(ownSpace.get(900), 3);
  assert.strictEqual(mc.drops, 0);
});

// ── 題名が動く窓が混ざっているとき (2026-12-27 実機) ──
// 16 枚の山の 1 枚が Codex の承認待ちで、題名の「[ ! ]」と「[ . ]」が 1 秒ごとに入れ替わっていた。
// 縮小表示の題名と合わず、山全体が 1 枚ずつに落ちて 21 秒かかり、その 1 枚は運べなかった。
const PILE16 = (title16) => {
  const wins = [], thumbs = {};
  for (let i = 1; i <= 16; i++) {
    wins.push(term(i, 0, { title: i === 16 ? title16 : `proj-${i} — ✳ task — node ◂ claude` }));
    thumbs[i] = { x: 300 + i * 3, y: 300 + i * 3, w: 130, h: 120 };
  }
  return { wins, thumbs };
};
const carryPile = async (f, wins, staleTitle, extra = {}) => {
  const { ax, st, byWn } = f;
  const stale = (list) => list.map(w => w.windowNumber === 16 ? { ...w, title: staleTitle } : w);
  return carryToSpace({ ...deps(ax), liveTitles: () => new Map([...liveFrom(byWn)()].map(([wn, t]) => [wn, wn === 16 ? staleTitle : t])),
    sourceWindows: () => stale(visibleFrom(byWn, st)()) },
  { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.map(ext), ownWns: [900], ...extra });
};

test('mcTitleKey: Codex の点滅する印 ([ ! ] / [ . ]) を無視する', () => {
  assert.strictEqual(mcTitleKey('p — [ ! ] Action Required | q — codex'), mcTitleKey('p — [ . ] Action Required | q — codex'));
  assert.notStrictEqual(mcTitleKey('p — [1] a'), mcTitleKey('p — [2] a'), '番号などの括弧は残す');
});

for (const [name, shown, stale] of [
  ['Codex の印が点滅していても', 'p — [ ! ] Action Required | q — codex', 'p — [ . ] Action Required | q — codex'],
  ['1 枚の題名がまるごと変わっていても (消去法)', 'p — vim notes.md', 'p — -zsh'],
]) test(`Mission Control: ${name}、16 枚を山ごと 1 回で運ぶ`, async () => {
  const { wins, thumbs } = PILE16(shown);
  const f = fakeMc({ windows: wins, own: [900], thumbs });
  const r = await carryPile(f, wins, stale);
  assert.strictEqual(r.ok, true, JSON.stringify(r.failed));
  assert.ok(wins.every(w => f.byWn.get(w.wn).space === 10));
  assert.strictEqual(f.st.log.filter(l => l.startsWith('grab')).length, 1, f.st.log.join(','));
});

test('消去法: 関係ない窓を特定しきれないときは使わない (その窓を運ぶ窓と取り違えない)', () => {
  const at = (title, i) => ({ title, x: 100 + i * 5, y: 100 + i * 5, w: 100, h: 100 });
  const ours = [{ wn: 1, title: 'a', app: 'Terminal' }, { wn: 2, title: 'b', app: 'Terminal' }];
  const safe = new Set(['Terminal']);
  const pick = (thumbs, others) => chooseMcGroupGrab(thumbs, ours, safe, () => true, new Set(), others);
  assert.strictEqual(pick([at('a', 0), at('b2', 1)], [])?.size, 2, '残りが 1 対 1 なら運ぶ窓');
  assert.strictEqual(pick([at('a', 0), at('b2', 1)], null), null, '関係ない窓の一覧が無ければ使わない');
  assert.strictEqual(pick([at('a', 0), at('x', 1)], [{ title: 'x' }]), null, '関係ない窓の題名と一致');
  assert.strictEqual(pick([at('a', 0), at('b', 1)], [{ title: 'a' }]), null, '同名の別窓があり、縮小表示が 1 枚足りない');
  assert.strictEqual(pick([at('a', 0), at('x2', 1)], [{ title: 'x' }]), null, '関係ない窓の題名も変わっている');
  assert.strictEqual(pick([at('a', 0), at('b2', 1)], [{ title: '' }]), null, '関係ない窓に題名が無い');
  assert.strictEqual(pick([at('a', 0), at('b2', 1), at('c', 2)], []), null, '正体の分からない縮小表示が多い');
});

test('消去法: 同じ題名の端末のうち 1 枚だけが改題。枚数とアプリの安全を確認できたときだけ山ごと運ぶ', () => {
  const thumbs = [{ ...STACK[1], title: 'shell' }, { ...STACK[2], title: 'editor' }];
  const ours = [1, 2].map(wn => ({ wn, title: 'shell', app: 'Terminal' }));
  const pick = others => chooseMcGroupGrab(thumbs, ours, new Set(['Terminal']), () => true, new Set(), others);
  assert.strictEqual(pick([])?.size, 2);
  assert.strictEqual(pick([{ title: 'editor' }]), null);
  assert.strictEqual(pick([{ title: 'other' }]), null);
  ours[1].app = 'Finder';
  assert.strictEqual(pick([]), null, 'どちらが改題したか分からないので、片方でも安全でなければ掴まない');
});

// ── 同じアプリの関係ない窓が混ざっているとき: 一時的にしまって山ごと運ぶ ──
// 7 枚の山に関係ない窓 1 枚が混ざっている (利用者の実際の画面でよくある形)
const MIXED = () => {
  const wins = [], thumbs = {};
  for (let i = 1; i <= 7; i++) { wins.push(term(i, 0)); thumbs[i] = { x: 300 + i * 3, y: 300 + i * 3, w: 130, h: 120 }; }
  wins.push(term(8, 0, { title: 'not-mine' })); thumbs[8] = { x: 312, y: 312, w: 130, h: 120 };
  return { wins, thumbs, ours: wins.slice(0, 7) };
};

test('Mission Control: 山に関係ない窓が混ざっていたら一時的にしまい、山ごと 1 回で運んでから元のデスクトップへ戻す', async () => {
  const { wins, thumbs, ours } = MIXED();
  const { ax, st, byWn, ownSpace } = fakeMc({ windows: wins, own: [900], thumbs });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: ours.map(ext), ownWns: [900] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(ours.every(w => byWn.get(w.wn).space === 10));
  assert.strictEqual(ownSpace.get(900), 10);
  const w8 = byWn.get(8);
  assert.strictEqual(w8.space, 3, '関係ない窓は元のデスクトップ: ' + st.log.join(','));
  assert.strictEqual(w8.minimized, false, 'しまった窓は戻す');
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('grab')), ['grab group 1+2+3+4+5+6+7'], st.log.join(','));
  assert.ok(st.log.indexOf('hide 8') < st.log.indexOf('mc open'), 'しまってから開く: ' + st.log.join(','));
  // 戻すのは Mission Control を閉じたあと、元のデスクトップで。そのあと切替キーで行き先へ (押すと画面が引き戻される)
  assert.ok(st.log.lastIndexOf('mc close') < st.log.indexOf('unhide 8'), st.log.join(','));
  assert.ok(st.log.indexOf('unhide 8') < st.log.indexOf('switch 10'), st.log.join(','));
  assert.ok(!st.log.some(l => l.startsWith('press') || l.startsWith('pulled')), st.log.join(','));
  assert.strictEqual(st.active, 10);
});

test('Mission Control: 片方のアプリで最小化に失敗しても、成功したアプリは一斉に運ぶ', async t => {
  const wins = Array.from({ length: 7 }, (_, i) => term(i + 1, 0, { app: i < 4 ? 'Terminal' : 'iTerm2' }));
  const thumbs = { ...STACK, 4: STACK[1], 5: { ...STACK[1], x: 800 }, 6: { ...STACK[2], x: 804 }, 7: { ...STACK[3], x: 1100 } };
  const { ax, st, byWn } = fakeMc({ windows: wins, thumbs, stuckMinimize: [7] });
  const set = ax.setWindowsMinimized;
  ax.setWindowsMinimized = (cmds, m, detail) => {
    const n = set(cmds, m);
    return detail ? cmds.map(c => c.windowNumber === 7 ? -2 : 0) : n;
  };
  const externals = wins.filter(w => w.wn !== 4 && w.wn !== 7).map(w => ({ ...ext(w), app: w.app }));
  const r = await carryToSpace({ ax, sleep: fakeSleep(t), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('grab group')), ['grab group 1+2+3']);
  assert.deepStrictEqual([4, 7].map(wn => byWn.get(wn).space), [3, 3]);
});

test('Mission Control: しまえなかった窓があれば山ごとは使わず 1 枚ずつ (関係ない窓は動かない・しまった窓は戻す)', async t => {
  const { wins, thumbs, ours } = MIXED();
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [], thumbs: { ...thumbs, 8: { x: 1000, y: 600, w: 130, h: 120 } }, stuckMinimize: [8] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ax, sleep: fakeSleep(t), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: ours.map(ext), ownWns: [] });
  assert.strictEqual(byWn.get(8).space, 3, st.log.join(','));
  assert.ok(!st.log.some(l => l.startsWith('grab group')), st.log.join(','));
  assert.ok(st.log.includes('unhide 8'));
  assert.ok(!r.failed.some(f => f.reason === 'stray'));
});

test('Mission Control: 運び切れずに元のデスクトップに留まるときも、しまった窓は戻す', async () => {
  const { wins, thumbs, ours } = MIXED();
  // 運ぶ端末の題名が全部同じで山にもならず、縮小表示に掴める点も無い (= Mission Control では運べない)
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [], thumbs: { ...thumbs }, overlays: [{ x: 0, y: 0, w: 1512, h: 982 }] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: ours.map(ext), ownWns: [] });
  const w8 = byWn.get(8);
  assert.strictEqual(w8.minimized, false, st.log.join(','));
  assert.strictEqual(w8.space, 3);
  assert.ok(st.log.indexOf('unhide 8') > st.log.lastIndexOf('mc close'), 'Mission Control を閉じてから戻す: ' + st.log.join(','));
});

test('planMcHide: 2 枚以上なら少し遅くても一斉に。許したアプリだけをしまう', () => {
  const vis = (list) => list.map(([wn, app, title]) => ({ windowNumber: wn, pid: 100 + wn, app, title }));
  const ours = (list) => list.map(([wn, app, title]) => ({ wn, app, title }));
  const n = (k, app = 'T') => Array.from({ length: k }, (_, i) => [i + 1, app, `t${i + 1}`]);
  const four = ours(n(4));
  let h = planMcHide(vis([...n(4), [8, 'T', 'x'], [9, 'Safari', 'y']]), four);
  assert.deepStrictEqual(h.wins.map(w => w.windowNumber), [8], '4 枚 + 関係ない 1 枚はしまう。別のアプリの窓はしまわない');
  assert.deepStrictEqual([...h.apps], ['T']);
  for (const k of [2, 3]) {
    assert.deepStrictEqual(planMcHide(vis([...n(k), [8, 'T', 'x']]), ours(n(k))).wins.map(w => w.windowNumber),
      [8], k + ' 枚 + 1 枚は 2.5 秒の許容内なので山ごと');
  }
  assert.deepStrictEqual(planMcHide(vis([...n(1), [8, 'T', 't1']]), ours(n(1))).wins, [], '1 枚では一斉に運ぶ利点がない');
  assert.deepStrictEqual(planMcHide(vis([...n(2), [8, 'T', 'x'], [9, 'T', 'y']]), ours(n(2))).wins, [], '2 枚 + 2 枚は許容外');
  assert.deepStrictEqual(planMcHide(vis([...n(2), [8, 'T', 'x'], [9, 'T', 'y'], [10, 'T', 'z'], [11, 'T', 'w']]), ours(n(2))).wins, [],
    '2 枚 + 関係ない 4 枚はしまわない (しまうほうが遅い)');
  h = planMcHide(vis([...n(2), [8, 'T', 't1']]), ours(n(2)));
  assert.deepStrictEqual(h.wins.map(w => w.windowNumber), [8], '同名の窓も、しまってから山ごと運ぶ');
  assert.strictEqual(planMcHide(vis([...n(2), [8, 'T', 't1'], [9, 'T', 'y']]), ours(n(2))).wins.length, 2,
    '2 枚 + 2 枚でも、同名の窓を切替キーで運ぶ時間を差し引くと許容内');
  assert.strictEqual(planMcHide(vis([...n(7), [20, 'T', 'a'], [21, 'T', 'b'], [22, 'T', 'c'], [23, 'T', 'd']]), ours(n(7))).wins.length, 4, '7 枚なら 4 枚までしまう');
  assert.deepStrictEqual(planMcHide(vis([...n(7), ...Array.from({ length: 5 }, (_, i) => [20 + i, 'T', 'z'])]), ours(n(7))).wins, [], '7 枚 + 5 枚はしまわない');
  assert.deepStrictEqual(planMcHide(vis([...n(13), ...Array.from({ length: 9 }, (_, i) => [30 + i, 'T', 'z'])]), ours(n(13))).wins, [], '多すぎる (MC_HIDE_MAX 超)');
  assert.deepStrictEqual(planMcHide(vis([...n(4), [8, 'T', 'x']]), four, { ignoreWns: [8] }).wins, [], 'TiN 自身の窓は触らない');
  assert.deepStrictEqual(planMcHide(vis([...n(4), [8, 'T', 'x']]), four, { enabled: false }).wins, []);
  const mixed = vis([...n(4), [8, 'T', 'x'], ...n(4, 'Finder').map(([wn, a, t]) => [wn + 10, a, `f${t}`]), [19, 'Finder', 'fz']]);
  const oursMixed = [...four, ...ours(n(4, 'Finder').map(([wn, a, t]) => [wn + 10, a, `f${t}`]))];
  h = planMcHide(mixed, oursMixed, { apps: new Set(['T']) });
  assert.deepStrictEqual(h.wins.map(w => w.windowNumber), [8], '許したアプリ (ターミナル系) だけしまう。Finder は 1 枚ずつ');
});

test('Mission Control: 最小化ができない環境 (古い addon) では今まで通り 1 枚ずつ運ぶ', async () => {
  const { wins, thumbs, ours } = MIXED();
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [], thumbs: { ...thumbs, 8: { x: 1000, y: 600, w: 130, h: 120 } }, noMinimize: true });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: ours.map(ext), ownWns: [] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(!st.log.some(l => l.startsWith('grab group')));
  assert.strictEqual(byWn.get(8).space, 3);
});

for (const count of [2, 3]) test(`Mission Control: ${count} 枚 + 1 枚は少し遅くても山ごと 1 回。元の画面で戻してから切り替える`, async () => {
  const ours = [term(1, 0), term(2, 400), term(3, 800)].slice(0, count);
  const wins = [...ours, term(7, 800, { title: 'not-mine' })];
  const { ax, st, mc, byWn, ownSpace } = fakeMc({ windows: wins, own: [900], thumbs: { ...STACK, 7: STACK[3] } });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: async () => visibleFrom(byWn, st)() },
    { plan, hotkeys: HK, externals: ours.map(ext), ownWns: [900], stayTogether: true });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(mc.drops, 1);
  assert.deepStrictEqual(st.log, ['hide 7', 'mc open', 'grab group ' + ours.map(w => w.wn).join('+'),
    'mc close', 'unhide 7', 'switch 10', 'warp']);
  assert.strictEqual(ownSpace.get(900), 10);
  assert.ok(ours.every(w => byWn.get(w.wn).space === 10));
  assert.strictEqual(byWn.get(7).minimized, false);
  assert.strictEqual(byWn.get(7).space, 3);
});

test('Mission Control: 保存時のアプリ名が古くても窓番号と PID で現在のターミナルの山を運ぶ', async () => {
  const wins = [1, 2, 3].map(wn => term(wn, 0, { app: 'ターミナル' }));
  const { ax, st, byWn } = fakeMc({ windows: wins, thumbs: STACK });
  const r = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.slice(0, 2).map(ext) });
  assert.ok(r.ok);
  assert.ok(st.log.includes('grab group 1+2'));
  assert.strictEqual(byWn.get(3).space, 3);
});

test('Mission Control: 同名の別窓をしまえたときだけ、残った 2 枚をまとめて運ぶ', async () => {
  const wins = [term(1, 0), term(2, 400), term(3, 800, { title: 't1' })];
  const { ax, st, byWn } = fakeMc({ windows: wins, thumbs: STACK });
  const r = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.slice(0, 2).map(ext) });
  assert.ok(r.ok);
  assert.ok(st.log.includes('grab group 1+2'));
  assert.strictEqual(byWn.get(3).space, 3);
});

test('Mission Control: 2+4、Finder、最小化を無効にした場合はしまわず、関係ない窓を残す', async () => {
  for (const [app, count, hideOthers] of [['Terminal', 4, true], ['Finder', 1, true], ['Terminal', 1, false]]) {
    const wins = Array.from({ length: 2 + count }, (_, i) => term(i + 1, 0, { app }));
    const { ax, st, byWn } = fakeMc({ windows: wins, thumbs: { 1: STACK[1], 2: STACK[2] } });
    const r = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
      { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.slice(0, 2).map(w => ({ ...ext(w), app })), hideOthers });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(!st.log.some(l => l.startsWith('hide') || l.startsWith('grab group')), st.log.join(','));
    assert.ok(wins.slice(2).every(w => byWn.get(w.wn).space === 3));
  }
});

test('Mission Control: 最小化のあとに一覧が取れない、別の窓が増えた、時間切れでも残っている場合は山を掴まない', async t => {
  const sleep = fakeSleep(t);
  for (const mode of ['error', 'empty', 'new', 'timeout', 'unconfirmed']) {
    const wins = [term(1, 0), term(2, 400), term(7, 800)];
    const { ax, st, byWn } = fakeMc({ windows: wins, thumbs: { 1: STACK[1], 2: STACK[2] },
      stuckMinimize: mode === 'timeout' ? [7] : [] });
    const set = ax.setWindowsMinimized;
    ax.setWindowsMinimized = (cmds, m) => {
      if (mode === 'timeout' && m) sleep(2000);
      if (mode === 'new' && m) byWn.set(8, term(8, 1000));
      if (mode === 'unconfirmed' && m) { set(cmds, m); return 0; }
      return set(cmds, m);
    };
    const sourceWindows = () => {
      if (byWn.get(7).minimized && mode === 'error') throw new Error('list failed');
      if (byWn.get(7).minimized && mode === 'empty') return [];
      return visibleFrom(byWn, st)();
    };
    const r = await carryToSpace({ ax, sleep, sourceWindows },
      { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.slice(0, 2).map(ext) });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(!st.log.some(l => l.startsWith('grab group')), mode + ': ' + st.log.join(','));
    assert.strictEqual(byWn.get(7).space, 3);
    if (mode === 'new') assert.strictEqual(byWn.get(8).space, 3);
  }
});

test('Mission Control: 開く処理で例外が出ても、しまった窓は元のデスクトップで戻す', async () => {
  const wins = [term(1, 0), term(2, 400), term(3, 800)];
  const { ax, st, byWn } = fakeMc({ windows: wins, thumbs: STACK });
  ax.mcToggle = () => { throw new Error('toggle failed'); };
  await assert.rejects(carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.slice(0, 2).map(ext) }), /toggle failed/);
  assert.deepStrictEqual(st.log, ['hide 3', 'unhide 3', 'warp']);
  assert.strictEqual(byWn.get(3).space, 3);
});

test('Mission Control: 開く合図が飲まれて開かなくても、1 回押し直して山ごと運ぶ (1 枚ずつに落ちない)', async () => {
  const wins = [term(1, 0), term(2, 400), term(3, 800)];
  const { ax, st, byWn, mc } = fakeMc({ windows: wins, thumbs: STACK });
  const toggle = ax.mcToggle;
  let swallowed = 0;
  ax.mcToggle = () => { if (!swallowed) { swallowed++; st.log.push('mc swallowed'); return true; } return toggle(); };
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.map(ext) });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(wins.every(w => byWn.get(w.wn).space === 10), st.log.join(','));
  assert.deepStrictEqual(st.log.filter(l => l.startsWith('grab')), ['grab group 1+2+3'], st.log.join(','));
  assert.strictEqual(mc.open, false, '開いたまま残さない');
});

test('Mission Control: 2 回とも開かなければ諦めて切替キーで運ぶ (押し続けない)', async () => {
  const wins = [term(1, 0), term(2, 400)];
  const { ax, byWn, st } = fakeMc({ windows: wins, thumbs: STACK });
  let toggles = 0;
  ax.mcToggle = () => { toggles++; return true; };
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.map(ext) });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(toggles, 2, st.log.join(','));
  assert.ok(wins.every(w => byWn.get(w.wn).space === 10), st.log.join(','));
});

test('Mission Control: しまうのが効かなかった窓は 1 回だけやり直して戻す', async () => {
  const { wins, thumbs, ours } = MIXED();
  const f = fakeMc({ windows: wins, own: [], thumbs });
  const { ax, st, byWn } = f;
  // 1 回目の「戻す」は効かない (実機の Finder のように)
  const set0 = ax.setWindowsMinimized; let restores = 0;
  ax.setWindowsMinimized = (cmds, m) => { if (!m && restores++ === 0) { st.log.push('unhide ignored'); return 0; } return set0(cmds, m); };
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const now0 = Date.now; let t = now0();
  Date.now = () => (t += 60);
  try {
    const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
      { plan, hotkeys: HK, externals: ours.map(ext), ownWns: [] });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
  } finally { Date.now = now0; }
  assert.strictEqual(byWn.get(8).minimized, false, st.log.join(','));
  assert.strictEqual(byWn.get(8).space, 3);
  assert.ok(st.log.indexOf('unhide 8') < st.log.indexOf('switch 10'), '戻ってから切り替える: ' + st.log.join(','));
});

test('chooseMcGrab: 1 枚ずつ掴む点は山のアイコンから最も遠い所 (縮小表示の上の方)', () => {
  const thumbs = [{ title: 'other', x: 100, y: 100, w: 200, h: 150 }, { title: 'mine', x: 104, y: 104, w: 200, h: 150 }];
  const p = chooseMcGrab(thumbs, [{ wn: 1, title: 'mine' }]);
  const icon = mcIconPoint(thumbs);
  assert.ok(p, 'mine の右と下の縁は掴める');
  assert.ok(Math.hypot(p.x - icon.x, p.y - icon.y) > 40, JSON.stringify({ p, icon }));
  const solo = chooseMcGrab([{ title: 'mine', x: 100, y: 100, w: 200, h: 150 }], [{ wn: 1, title: 'mine' }]);
  assert.ok(solo.y < 100 + 150 / 2, '上の方を掴む: ' + JSON.stringify(solo));
});

test('Mission Control: 関係ない窓まで移ったら Mission Control をやめ、残りは切替キーで運び、移った窓は元へ戻す', async () => {
  const wins = [term(1, 0), term(2, 400), term(7, 800, { title: 'not-mine' })];
  const thumbs = { 1: { x: 100, y: 300, w: 180, h: 120 }, 2: { x: 500, y: 300, w: 180, h: 120 }, 7: { x: 900, y: 300, w: 180, h: 120 } };
  const { ax, st, byWn } = fakeMc({ windows: wins, own: [], thumbs, noMinimize: true, strayOnDrop: [7] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: [ext(wins[0]), ext(wins[1])], ownWns: [] });
  assert.deepStrictEqual([1, 2].map(w => byWn.get(w).space), [10, 10], st.log.join(','));
  assert.strictEqual(byWn.get(7).space, 3, '移ってしまった窓は元のデスクトップへ戻す: ' + st.log.join(','));
  assert.strictEqual(st.active, 10);
  assert.strictEqual(st.log.filter(l => l.startsWith('grab ') && !l.startsWith('grab group')).length, 1, 'MC で掴むのは 1 回だけ: ' + st.log.join(','));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
});

test('stayTogether: 関係ない窓だけが移った場合も、回収してから元のデスクトップに留まる', async t => {
  const wins = [term(1, 0), term(7, 800)];
  const { ax, st, byWn, ownSpace, mc } = fakeMc({ windows: wins, own: [900], strayOnDrop: [7],
    covers: [{ wn: 84, space: 3, frame: { x: 0, y: 90, width: 320, height: 40 } }] });
  const post = ax.postMouse;
  ax.postMouse = (kind, x, y) => {
    post(kind, x, y);
    if (mc.open && kind === 'up') byWn.get(1).space = 3;
  };
  const r = await carryToSpace({ ax, sleep: fakeSleep(t), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: [ext(wins[0])], ownWns: [900], stayTogether: true });
  assert.strictEqual(r.stayed, true);
  assert.deepStrictEqual(r.failed.map(f => f.reason), ['covered']);
  assert.ok(st.log.includes('raise 7'));
  assert.strictEqual(byWn.get(7).space, 3);
  assert.strictEqual(ownSpace.get(900), 3);
});

test('Mission Control: 途中で Mission Control が閉じたら開き直して続ける (切替キーの方式に回さない)', async () => {
  const wins = [term(1, 0), term(2, 400), term(3, 800)];
  const { ax, st, byWn, ownSpace } = fakeMc({ windows: wins, own: [900], closeAfterDrops: [1] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace({ ...deps(ax), liveTitles: liveFrom(byWn) }, { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900] });
  assert.strictEqual(r.ok, true, JSON.stringify(r) + ' ' + st.log.join(','));
  assert.deepStrictEqual([1, 2, 3].map(w => byWn.get(w).space), [10, 10, 10]);
  assert.strictEqual(ownSpace.get(900), 10);
  assert.ok(st.log.includes('mc closed by itself'));
  assert.strictEqual(st.log.filter(l => l === 'mc open').length, 2, '開き直しは 1 回: ' + st.log.join(','));
  assert.ok(!st.log.some(l => l.startsWith('raise')), '切替キーの方式は使わない: ' + st.log.join(','));
});

const upper = { x: -976, y: -1440, width: 3440, height: 1440 };
const multiDisplay = () => [
  { id: 30, type: 0, display: 'main', isVisible: true, isCurrent: true },
  { id: 40, type: 0, display: 'upper', isVisible: true, isCurrent: false },
  { id: 41, type: 4, display: 'upper', isVisible: false, isCurrent: false },
];

test('別の画面にフォーカスがあっても、TiN の画面の通常デスクトップだけを数える', () => {
  const spaces = multiDisplay();
  assert.deepStrictEqual(workspaceDesktops(spaces, 40), [{ id: 40, index: 1, isCurrent: true, label: '' }]);
  assert.deepStrictEqual(workspaceDesktops(spaces, 0), []);
  spaces.push({ id: 42, type: 0, display: 'upper' });
  assert.strictEqual(workspaceDesktops(spaces, 42)[1].isCurrent, true);
  assert.strictEqual(visibleSpace({ getSpacesList: () => spaces }, 42), 40);
  assert.strictEqual(planCarry(spaces, 40, { direction: 1 }).barIndex, 2);
});

function desktopDock() {
  const spaces = multiDisplay();
  const state = { open: false, added: [], selected: [] };
  const ax = {
    getSpacesList: () => [...spaces],
    getActiveSpaceId: () => 30,
    mcToggle() { state.open = !state.open; return true; },
    mcSnapshot: () => !state.open ? null : [
      { x: 0, y: 0, w: 1512, h: 982, spaces: [{}] },
      { x: upper.x, y: upper.y, w: upper.width, h: upper.height, spaces: spaces.filter(s => s.display === 'upper') },
    ],
    mcAddSpace(i) {
      state.added.push(i);
      spaces.splice(2, 0, { id: 90, type: 0, display: 'upper', isVisible: false });
      return true;
    },
    mcPressSpace(i, k) {
      state.selected.push([i, k]);
      spaces.filter(s => s.display === 'upper').forEach((s, j) => { s.isVisible = j === k; });
      state.open = false;
      return true;
    },
  };
  return { ax, spaces, state };
}

test('追加は TiN 側の＋を 1 度だけ押す。末尾が全画面でも、新しい ID を読み直して選ぶ', async () => {
  const { ax, spaces, state } = desktopDock();
  const job = { source: 40, displayFrame: upper };
  const result = await pressDesktop(deps(ax), job);
  assert.deepStrictEqual(result, { ok: true, target: 90 });
  assert.deepStrictEqual(state.added, [1]);
  assert.strictEqual(state.open, false);
  assert.strictEqual(planCarry(spaces, 40, { targetSpaceId: result.target }).barIndex, 1);
  assert.deepStrictEqual(await pressDesktop(deps(ax), { ...job, target: 90 }), result);
  assert.deepStrictEqual(state.selected, [[1, 1]]);
  assert.strictEqual(state.open, false);
  assert.strictEqual(visibleSpace(ax, 40), 90);
  assert.strictEqual(visibleSpace(ax, 30), 30);
});

test('追加できない・別画面で増えた場合や画面が抜けた場合は移動せず、Mission Control も閉じる', async () => {
  const { ax, spaces, state } = desktopDock();
  const job = { source: 40, displayFrame: upper };
  assert.strictEqual((await pressDesktop(deps(ax), { ...job, displayFrame: { ...upper, y: 0 } })).reason, 'display-changed');
  assert.deepStrictEqual(state.added, []);
  ax.mcAddSpace = () => false;
  assert.strictEqual((await pressDesktop(deps(ax), job)).reason, 'cannot-add');
  ax.mcAddSpace = () => { spaces.push({ id: 99, display: 'main', type: 0 }); return true; };
  assert.strictEqual((await pressDesktop(deps(ax), job)).reason, 'cannot-add');
  assert.strictEqual(state.open, false);
  state.open = true;
  assert.strictEqual((await pressDesktop(deps(ax), job)).reason, 'busy');
  assert.strictEqual(state.open, true, '利用者が開いていた Mission Control は操作しない');
});

test('別画面がアクティブで切替キーが無効でも、内蔵端末と TiN を対象画面の指定先へ送る', async () => {
  const { ax, spaces, state } = desktopDock();
  spaces.push({ id: 90, type: 0, display: 'upper', isVisible: false });
  const f = fakeAx({ active: 40, own: [900, 901] });
  Object.assign(f.ax, ax);
  const plan = planCarry(spaces, 40, { direction: 1 });
  const r = await carryToSpace(deps(f.ax), { plan, displayFrame: upper, hotkeys: { right: { enabled: false } }, ownWns: [900, 901] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.endedOn, 90);
  assert.deepStrictEqual(state.selected, [[1, 2]]);
  assert.strictEqual(f.ownSpace.get(900), 90);
  assert.strictEqual(f.ownSpace.get(901), 90);
  assert.ok(!f.st.log.some(l => l.startsWith('switch')));
});

test('1 枚も運べなかったら TiN も送らず、元のデスクトップに留まる (一部でも運べたら TiN も行く)', async () => {
  const wins = [term(1, 0), term(2, 400)];
  const all = [{ wn: 84, space: 3, frame: { x: 0, y: 0, width: 1512, height: 982 } }];
  const one = [{ wn: 77, space: 3, frame: { x: 0, y: 90, width: 320, height: 40 } }];
  const plan = planCarry(SPACES, 3, { direction: 1 });
  for (const [covers, space, stayed] of [[all, 3, true], [one, 10, undefined]]) {
    const { ax, ownSpace } = fakeAx({ windows: wins.map(w => ({ ...w })), own: [900], covers });
    const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900], stayTogether: true });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.stayed, stayed);
    assert.strictEqual(r.endedOn, space);
    assert.strictEqual(ownSpace.get(900), space);
  }
});

test('group-raise: 窓の所属が別・不明・取得失敗なら上げない。TiN と同じ場所の窓の順序を保つ', () => {
  const { ax, ownSpace } = fakeAx({ windows: [term(1, 0), term(2, 0, { space: 10 }), term(3, 0)], own: [900] });
  const infos = [3, 4, 2, 1].map(windowNumber => ({ windowNumber }));
  const pick = () => windowsOnTinSpace(ax, 900, infos).map(i => i.windowNumber);
  assert.deepStrictEqual(pick(), [3, 1]);
  ownSpace.set(900, 0);
  assert.deepStrictEqual(pick(), []);
  ax.getSpaceForWindows = () => { throw new Error('cannot read'); };
  assert.deepStrictEqual(pick(), []);
});

test('stayTogether: 切替後に 1 枚も着いていなければ、先に送った TiN と内蔵端末も戻す', async () => {
  const wins = [term(1, 0), term(2, 400)];
  const { ax, st, byWn, ownSpace } = fakeMc({ windows: wins, own: [900, 901, 902], thumbs: STACK });
  ownSpace.set(902, 20);   // 元々別の場所にある内蔵端末は復帰時にそこへ戻す
  const press = ax.mcPressSpace;
  ax.mcPressSpace = (...args) => {
    assert.strictEqual(ownSpace.get(900), 10, '通常通り切替前に TiN は到着している');
    for (const w of byWn.values()) w.space = 3;
    return press(...args);
  };
  const r = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
    { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: HK, externals: wins.map(ext), ownWns: [900, 901, 902], stayTogether: true });
  assert.strictEqual(r.stayed, true);
  assert.strictEqual(r.endedOn, 3);
  assert.strictEqual(r.tinMoved, 0);
  assert.deepStrictEqual(r.failed.map(f => f.reason), ['not-arrived', 'not-arrived']);
  assert.deepStrictEqual([...ownSpace.values()], [3, 3, 20]);
});

test('stayTogether: 最後の運搬元が TiN の元の場所と違っても、全滅時は TiN の画面に戻る', async () => {
  const wins = [term(1, 0, { space: 10 })];
  const { ax, ownSpace, st } = fakeMc({ windows: wins, active: 10, own: [900, 901],
    covers: [{ wn: 84, space: 10, frame: { x: 0, y: 0, width: 1512, height: 982 } }] });
  ownSpace.set(900, 3);
  ax.getSpacesList = () => SPACES.map(s => ({ ...s, isVisible: s.id === st.active }));
  const r = await carryToSpace(deps(ax), { plan: planCarry(SPACES, 10, { direction: 1 }), hotkeys: HK,
    externals: wins.map(ext), ownWns: [900, 901], stayTogether: true, useMissionControl: false,
    displayFrame: { x: 0, y: 0, width: 1512, height: 982 } });
  assert.strictEqual(r.stayed, true);
  assert.strictEqual(r.endedOn, 3);
  assert.deepStrictEqual([...ownSpace.values()], [3, 10], '元々離れていた内蔵端末も動かさない');
});

test('stayTogether: 切り替わりで手から離れて画面だけが移り、戻れないときは留まれたと報告しない', async () => {
  const wins = [term(1, 0, { slips: true })];
  const { ax, ownSpace } = fakeAx({ windows: wins, own: [900] });
  const r = await carryToSpace(deps(ax), { plan: planCarry(SPACES, 3, { direction: 1 }), hotkeys: { right: HK.right },
    externals: wins.map(ext), ownWns: [900], stayTogether: true });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.stayed, false);
  assert.strictEqual(r.endedOn, 10);
  assert.strictEqual(ownSpace.get(900), 3);
});

test('切替失敗は成功にせず、まだ移動していない本体を見えない場所へ送らない', async () => {
  const { ax, ownSpace } = fakeAx({ own: [900] });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const r = await carryToSpace(deps(ax), { plan, hotkeys: { right: { enabled: false } }, ownWns: [900] });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.endedOn, 3);
  assert.strictEqual(ownSpace.get(900), 3);
});

test('Mission Control: 上下の外部ディスプレイの上端までドラッグし、その画面の中で離す', async () => {
  for (const y of [-1440, 982]) {
    const wins = [term(1, 0)];
    const { ax, st, mc } = fakeMc({ windows: wins, own: [900] });
    const snapshot = ax.mcSnapshot, post = ax.postMouse;
    const offset = r => ({ ...r, y: r.y + y });
    ax.mcSnapshot = () => snapshot()?.map(d => ({ ...offset(d), spaces: d.spaces.map(offset), windows: d.windows.map(offset) })) || null;
    ax.postMouse = (kind, x, py) => {
      assert.ok(py >= y && py < y + 982, '他画面に飛び出した: ' + py);
      post(kind, x, py - y);
    };
    const plan = planCarry(SPACES, 3, { direction: 1 });
    const r = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext), ownWns: [900],
      displayFrame: { x: 0, y, width: 1512, height: 982 } });
    assert.strictEqual(r.ok, true);
    assert.strictEqual(mc.drops, 1);
    assert.ok(st.log.includes('press 10'));
  }
});

test('ドラッグ中に例外が出てもマウスの押下を解除して元の位置に戻す', async () => {
  for (const create of [fakeMc, fakeAx]) {
    const wins = [term(1, 0)];
    const { ax, st, mc } = create({ windows: wins });
    const post = ax.postMouse;
    ax.postMouse = (kind, x, y) => {
      if (kind === 'drag') throw new Error('drag failed');
      post(kind, x, y);
    };
    const plan = planCarry(SPACES, 3, { direction: 1 });
    await assert.rejects(carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext) }), /drag failed/);
    assert.strictEqual(st.mouseDown, false);
    assert.strictEqual(mc ? mc.held : st.held, null);
    assert.deepStrictEqual(st.cursor, { x: 5, y: 5 });
  }
});

test('ターミナル 25 枚を 1 回のドラッグで移動し、内蔵端末も到着。同じアプリの未接続の窓は元に戻る', async () => {
  const app = 'ターミナル';
  const wins = Array.from({ length: 26 }, (_, i) => term(i + 1, 0, { app, title: 'shell-' + i }));
  const thumbs = Object.fromEntries(wins.map(({ wn }) => [wn, { x: 420 + wn * 2, y: 205 + wn, w: 125, h: 110 }]));
  const { ax, st, mc, byWn, ownSpace } = fakeMc({ windows: wins, own: [900, 901], thumbs });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const result = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) }, {
    plan, hotkeys: HK, hideApps: new Set([app]), ownWns: [900, 901],
    externals: wins.slice(0, 25).map(w => ({ ...ext(w), app, title: 'old' })),
  });
  assert.strictEqual(result.ok, true, JSON.stringify(result));
  assert.strictEqual(result.moved.length, 25);
  assert.strictEqual(result.endedOn, plan.target);
  assert.strictEqual(mc.drops, 1);
  assert.strictEqual(st.log.filter(l => l.startsWith('grab group')).length, 1);
  assert.ok(wins.slice(0, 25).every(w => byWn.get(w.wn).space === plan.target));
  assert.deepStrictEqual([...ownSpace.values()], [plan.target, plan.target]);
  assert.strictEqual(byWn.get(26).space, plan.source);
  assert.strictEqual(byWn.get(26).minimized, false);
});

test('ドロップ直後に移った窓が切替時に元へ戻ったら成功枚数から外す', async () => {
  const wins = [term(1, 0)];
  const { ax, byWn } = fakeMc({ windows: wins });
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const press = ax.mcPressSpace;
  ax.mcPressSpace = (di, k) => { byWn.get(1).space = plan.source; return press(di, k); };
  const result = await carryToSpace(deps(ax), { plan, hotkeys: HK, externals: wins.map(ext) });
  assert.strictEqual(result.ok, false);
  assert.deepStrictEqual(result.moved, []);
  assert.strictEqual(result.failed[0].reason, 'not-arrived');
});

test('複数のデスクトップに端末が散っていても、同じ移動先へまとめて呼び寄せる', () => {
  const ext = [1, 2, 3, 4, 5, 6].map(wn => ({ wn }));
  const locations = [10, 3, 20, 10, 99, 375].map((spaceId, i) => ({ wn: i + 1, spaceId }));
  const groups = groupCarry(SPACES, ext, locations, 20, 3);
  assert.deepStrictEqual(groups.map(g => [g.plan.source || g.plan.reason, g.externals.map(e => e.wn)]), [
    [3, [2]], [10, [1, 4]], ['other-display', [5]], ['fullscreen-source', [6]],
  ]);
  assert.ok(groups.filter(g => g.plan.ok).every(g => g.plan.target === 20));
  assert.deepStrictEqual(groupCarry(SPACES, [], [], 20), []);
  assert.strictEqual(groupCarry(SPACES, [], [], 20, 3)[0].plan.target, 20);
});

test('山の一部の所属が遅れて反映されても、掴み直さず行き先を押す', async () => {
  const wins = [term(1, 0), term(2, 0), term(3, 0)];
  const { ax, st, mc, byWn } = fakeMc({ windows: wins, thumbs: STACK });
  const read = ax.getSpaceForWindows;
  let pending = true;
  ax.getSpaceForWindows = ids => {
    const result = read(ids);
    if (mc.drops === 1 && pending && ids.includes(3)) {
      pending = false;
      result.find(s => s.wn === 3).spaceId = 3;
    }
    return result;
  };
  const plan = planCarry(SPACES, 3, { direction: 1 });
  const result = await carryToSpace({ ...deps(ax), sourceWindows: visibleFrom(byWn, st) },
    { plan, hotkeys: HK, externals: wins.map(ext) });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(mc.drops, 1);
  assert.ok(st.log.includes('press 10'));
  assert.ok(!st.log.some(s => s.startsWith('switch')));
});
