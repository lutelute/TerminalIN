'use strict';
// TiN ごと、スナップした端末を別のデスクトップ (macOS の Space) へ運ぶ。
//
// なぜ「運ぶ」のか (2026-11-03, macOS 26.7.2 で実測):
//   他アプリの窓を Space 間で動かす private API は全部塞がれている —
//   SLSMoveWindowsToManagedSpace / 互換 ID の回避策 (yabai が SA 無しで使う手) /
//   SLSAddWindowsToSpaces+Remove のどれも効かず、yabai `window --space` は exit 0 の偽成功。
//   最小化→切替→最小化解除も元のデスクトップに戻る。他アプリの窓に sticky も付けられない。
//   Mission Control でアプリの山ごと移し、残りを個別にドラッグする。
//   TiN 自身の窓 (本体・内蔵端末) は自プロセスなので SLS で画面を切り替えずに送れる。
//
// 縮小表示だけでは判別できない外部端末の手順 (1 枚ごと):
//   元のデスクトップに居る → 端末を最前面へ → 掴む点の最前面が本当にその端末か確かめる →
//   押す・少し動かす → 切替キー → 行き先に着いたのを待つ → 離す → 窓の Space を確かめる →
//   (次の窓があれば) 元のデスクトップへ戻る。
//   全部終えたら TiN 本体と内蔵端末を送り、行き先に居ることを確かめる。

// isCurrent は全画面のうちキーボードの行き先 1 つだけ。操作と表示は TiN の画面に揃える。
function displaySpaces(spaces, spaceId) {
  const base = spaces.find(s => Number(s.id) === Number(spaceId));
  return base ? spaces.filter(s => s.display === base.display) : [];
}

function workspaceDesktops(spaces, tinSpaceId) {
  return displaySpaces(spaces, tinSpaceId).filter(s => Number(s.type) === 0).map((s, i) => ({
    index: i + 1, id: s.id, label: '', isCurrent: Number(s.id) === Number(tinSpaceId),
  }));
}

function visibleSpace(ax, onSameDisplayAs) {
  if (!ax.getSpacesList) return Number(ax.getActiveSpaceId());
  const spaces = displaySpaces(ax.getSpacesList(), onSameDisplayAs);
  return Number((spaces.find(s => s.isVisible) || spaces.find(s => s.isCurrent))?.id || 0);
}

// 別のデスクトップで AXRaise すると、画面がそこへ引き戻されることがある。
// TiN と同じ場所だと分かった窓だけを、呼び手が決めた順 (操作中の窓が最後) で返す。
function windowsOnTinSpace(ax, tinWn, infos) {
  if (!tinWn || !infos.length) return [];
  try {
    const spaces = new Map(ax.getSpaceForWindows([tinWn, ...infos.map(i => i.windowNumber)])
      .map(s => [s.wn, Number(s.spaceId)]));
    const here = spaces.get(tinWn);
    return here ? infos.filter(i => spaces.get(i.windowNumber) === here) : [];
  } catch { return []; }
}

// spaces: [{ id, index, type, display, isCurrent }] (getSpacesList、全ディスプレイ)
// 戻り値: { ok, source, target, steps, path } / { ok:false, reason }
//   path は source から target までに通る Space ID (両端を含む)。
//   切替キーは隣へ 1 つずつしか動けず、途中のフルスクリーンも 1 つと数える。
//   行き先にフルスクリーン (type 4) は選べない (窓を運び込めない)。端は折り返さない。
function planCarry(spaces, activeId, { direction, targetSpaceId } = {}) {
  const list0 = Array.isArray(spaces) ? spaces : [];
  const cur = list0.find(s => Number(s.id) === Number(activeId));
  if (!cur) return { ok: false, reason: 'no-active-space' };
  const list = displaySpaces(list0, activeId);
  const i = list.indexOf(cur);
  let j = -1;
  if (targetSpaceId != null) {
    j = list.findIndex(s => Number(s.id) === Number(targetSpaceId));
    if (j < 0) return { ok: false, reason: list0.some(s => Number(s.id) === Number(targetSpaceId)) ? 'other-display' : 'no-target' };
    if (j === i) return { ok: false, reason: 'same-space' };
    if (Number(list[j].type) !== 0) return { ok: false, reason: 'fullscreen-target' };
  } else {
    const d = Math.sign(Number(direction) || 0);
    if (!d) return { ok: false, reason: 'no-direction' };
    for (let k = i + d; k >= 0 && k < list.length; k += d) {
      if (Number(list[k].type) === 0) { j = k; break; }
    }
    if (j < 0) return { ok: false, reason: 'edge' };
  }
  const step = j > i ? 1 : -1;
  const path = [];
  for (let k = i; k !== j + step; k += step) path.push(Number(list[k].id));
  // barIndex / barCount: Mission Control のスペースバーでの行き先の位置と並びの数 (同じ画面、フルスクリーンも含む)
  return { ok: true, source: Number(cur.id), target: Number(list[j].id), steps: j - i, path, barIndex: j, barCount: list.length };
}

// 途中まで移った前回の残りも含めて、元のデスクトップごとにまとめる。
// ボタン操作は TiN のいる場所から開始。呼び寄せでは移動が不要なグループを作らない。
function groupCarry(spaces, externals, locations, target, source = null) {
  const byWindow = new Map(locations.map(s => [s.wn, Number(s.spaceId)]));
  const groups = new Map();
  if (source != null) groups.set(source, []);
  for (const e of externals) {
    const id = byWindow.get(e.wn) || 0;
    if (id === target) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(e);
  }
  return [...groups].map(([src, windows]) => {
    const origin = spaces.find(s => Number(s.id) === src);
    const plan = !origin ? { ok: false, reason: 'not-on-source' }
      : Number(origin.type) !== 0 ? { ok: false, reason: 'fullscreen-source' }
      : planCarry(spaces, src, { targetSpaceId: target });
    return { plan, externals: windows };
  });
}

// ── Mission Control でまとめて運ぶ ──
// Mission Control を 1 回開き、アプリの山ごとにスペースバーの行き先へ合成ドラッグで落とす。
// 画面は切り替わらない (切替キーで運ぶ方式は 1 枚ごとに元のデスクトップと行き来する)。
// 縮小表示は題名でしか見分けられないので、掴む点は「その点に重なる縮小表示が全部、運ぶ端末」の所に限る。
// こうすると重なりの手前がどれでも運ぶ端末のどれかを掴むことになり、関係ない窓を動かさない。
// 同じ題名の窓が運ぶ端末より多い題名 (関係ない窓と同名) は運ぶ端末と見なさない (切替キーの方式に回す)。

const inRect = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

// 縮小表示と窓を見比べるための題名。端末の題名は動いている間ずっと変わる:
//   claude の印 (◐◓◑◒ ✳ ✶ ⠂ …) が回り、前面の処理名も「— node ◂」「— caffeinate ◂」と入れ替わる。
//   Codex は承認待ちの間「[ ! ] Action Required」と「[ . ] Action Required」を 1 秒ごとに入れ替える。
// その部分を除いて比べる。除いた結果が同じになる窓どうしは見分けられない窓として扱う (安全側)。
function mcTitleKey(t) {
  return String(t || '')
    .replace(/[\u2800-\u28FF\u25D0-\u25D3\u2722-\u273D\u00B7\u2219\u22C5]/g, '')
    .replace(/\[\s*[!.]\s*\]/g, '')
    .replace(/—[^—◂]*◂/g, '—◂')
    .replace(/\s+/g, ' ')
    .trim();
}

// 縮小表示の中で掴む点の候補。真ん中から外へ向かう順 (細く覗いているだけの縁も拾えるよう細かく)
function mcGrabPoints(t) {
  const pts = [];
  const N = 12;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const fx = i / N, fy = j / N;
    pts.push({ x: Math.round(t.x + 2 + (t.w - 4) * fx), y: Math.round(t.y + 2 + (t.h - 4) * fy), d: (fx - 0.5) ** 2 + (fy - 0.5) ** 2 });
  }
  return pts.sort((a, b) => a.d - b.d);
}

// thumbs: mcSnapshot の windows (手前から奥)。ours: [{ wn, title }] (title は今の題名)
// hitOK(x, y): その点の最前面が Mission Control (Dock) か (KeyCastr などの浮いた窓を避ける)
// 戻り値: { thumb, x, y } / null
// 運ぶ端末と見なす縮小表示 → そのアプリ (題名で照合。同名の窓が運ぶ端末より多い題名は含めない)
// others: 同じ画面で見えている運ばない窓 [{ title }]。渡すと、題名が合わない縮小表示を消去法でも決める。
//   題名は読んでから開くまでの間にも変わる。1 枚合わないだけで山ごと運べず、16 枚で 21 秒かかった
//   (2026-12-27 実機)。運ばない窓の縮小表示が全部特定できていて、残りの縮小表示と残りの運ぶ端末が
//   同じ枚数のときだけ、残りを運ぶ端末とみなす。1 つでも合わなければ使わない。
function oursThumbs(thumbs, ours, others = null) {
  const count = (list) => {
    const m = new Map();
    for (const e of list) { const k = mcTitleKey(e.title); m.set(k, (m.get(k) || 0) + 1); }
    return m;
  };
  const ourCount = count(ours), thumbCount = count(thumbs);
  // 同名の別窓が見えていたら、AX が一部の縮小表示を返さなくても自分の窓とは断定しない。
  const shared = new Set((others || []).filter(w => !w.minimized).map(w => mcTitleKey(w.title)));
  const appsOf = (list) => new Set(list.map(e => e.app || ''));
  const out = new Map();
  for (const t of thumbs) {
    const k = mcTitleKey(t.title);
    if (k && !shared.has(k) && (ourCount.get(k) || 0) >= thumbCount.get(k)) out.set(t, appsOf(ours.filter(e => mcTitleKey(e.title) === k)));
  }
  if (others) {
    const otherCount = count(others);
    const known = [...otherCount].every(([k, n]) => k && thumbCount.get(k) === n + (ourCount.get(k) || 0));
    const strange = thumbs.filter(t => { const k = mcTitleKey(t.title); return !ourCount.has(k) && !otherCount.has(k); });
    // 同じ題名の端末 2 枚のうち 1 枚だけが改題した場合も、差は 1 枚。どちらが変わったかは
    // 分からないので、候補のアプリは両方残す。全体の枚数・運ばない窓・題名ごとの差が全部合う場合だけ。
    let missing = 0;
    const lostKeys = new Set();
    for (const [k, n] of ourCount) {
      const diff = n - (thumbCount.get(k) || 0);
      if (diff > 0) { missing += diff; lostKeys.add(k); }
    }
    if (known && strange.length && strange.length === missing && thumbs.length === ours.length + others.length) {
      const apps = appsOf(ours.filter(e => lostKeys.has(mcTitleKey(e.title))));
      for (const t of strange) out.set(t, apps);
    }
  }
  return out;
}

// 縮小表示を重なりでまとめる。「アプリごとにまとめる」設定では同じアプリの窓が 1 つの山になり、
// 山の下端の真ん中にアプリのアイコンが出る。このアイコンを掴んで落とすと、山の窓が全部いっしょに移る
// (2026-11-03 実機。最初の 1 回は偶然ここを掴んで 4 枚が一斉に移った)。
function mcClusters(thumbs) {
  const parent = thumbs.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (let i = 0; i < thumbs.length; i++) for (let j = i + 1; j < thumbs.length; j++) {
    if (overlap(thumbs[i], thumbs[j])) parent[find(i)] = find(j);
  }
  const groups = new Map();
  thumbs.forEach((t, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); });
  return [...groups.values()];
}
// 山のアイコンの中心 (実測: 外接矩形の下端の真ん中から 5〜6pt 上) と、その周り (掴むと山ごと動く範囲)
function mcIconPoint(cluster) {
  const x0 = Math.min(...cluster.map(t => t.x)), x1 = Math.max(...cluster.map(t => t.x + t.w));
  const y1 = Math.max(...cluster.map(t => t.y + t.h));
  return { x: Math.round((x0 + x1) / 2), y: Math.round(y1 - 6) };
}
// 避ける範囲は広めに取る。±26 では、端末が多いデスクトップ (縮小表示が小さい) で 1 枚ずつ掴んだつもりが
// アイコンに当たり、関係ない窓 4 枚ごと移したことがある (2026-11-03 実機)。
const MC_ICON_HALF = 40;
const inIconZone = (p, x, y) => Math.abs(x - p.x) <= MC_ICON_HALF && Math.abs(y - p.y) <= MC_ICON_HALF;

// 1 枚ずつ掴む点。アイコンの周りは避ける (関係ない窓も入った山ごと動かしてしまう)。
// 使える点のうち、いちばん近いアイコンから最も遠い点を選ぶ (アイコンは山の下端に出るので、縮小表示の上の方になる)。
function chooseMcGrab(thumbs, ours, hitOK = () => true, others = null) {
  const ours_ = oursThumbs(thumbs, ours, others);
  const icons = mcClusters(thumbs).map(mcIconPoint);
  const far = (x, y) => icons.length ? Math.min(...icons.map(p => Math.hypot(x - p.x, y - p.y))) : Infinity;
  for (const t of thumbs) {
    if (!ours_.has(t) || !(t.w > 8) || !(t.h > 8)) continue;
    const ok = mcGrabPoints(t)
      .filter(({ x, y }) => !thumbs.some(o => o !== t && !ours_.has(o) && inRect(o, x, y)))
      .filter(({ x, y }) => !icons.some(p => inIconZone(p, x, y)))
      .map(q => ({ ...q, far: far(q.x, q.y) }))
      .sort((a, b) => b.far - a.far || a.d - b.d);
    for (const { x, y, far: f } of ok) {
      if (!hitOK(x, y)) continue;
      return { thumb: t, x, y, iconDist: Math.round(f) };
    }
  }
  return null;
}

// 山ごと運ぶ: 縮小表示が全部運ぶ端末の山で、その窓のアプリの「今見えている窓」が全部運ぶ端末のとき
// (safeApps) だけ、山のアイコンを掴む点を返す。大きい山から。戻り値: { x, y, size } / null
// ours: [{ wn, title, app }]
function chooseMcGroupGrab(thumbs, ours, safeApps, hitOK = () => true, skipKeys = new Set(), others = null) {
  if (!safeApps || !safeApps.size) return null;
  const ours_ = oursThumbs(thumbs, ours, others);
  const clusters = mcClusters(thumbs)
    .filter(c => c.every(t => ours_.has(t)))
    .filter(c => c.every(t => [...ours_.get(t)].every(a => safeApps.has(a))))
    .sort((a, b) => b.length - a.length);
  for (const c of clusters) {
    const key = c.map(t => mcTitleKey(t.title)).sort().join('\n');
    if (skipKeys.has(key)) continue;
    const p = mcIconPoint(c);
    if (thumbs.some(o => !c.includes(o) && inRect(o, p.x, p.y))) continue;   // 別の山の縮小表示がアイコンに被っている
    if (!hitOK(p.x, p.y)) continue;
    return { x: p.x, y: p.y, size: c.length, title: c[0].title, key };
  }
  return null;
}

// 山ごと運ぶために一時的に最小化する窓を決める。
// vis: 元のデスクトップ (運ぶ画面) で見えている窓 [{ windowNumber, pid, app, title }]
// ours: まだ運んでいない端末 [{ wn, app, title }]
// 実測 (2026-12-27): ドラッグは 0.8〜1.1 秒。まとめて動く方を優先して長い側で見積もる。
//   関係ない 2 枚をしまう 1.5 秒 + 戻す 1.1 + 1.2 秒 = 3.8 秒 (1.9 秒/枚)、最後の切替は 1.3 秒。
//   同名で切替キーが必要ならさらに約 1.7 秒/枚を省ける (2026-11-03)。
//   2 枚以上を一斉に運べるなら、余分にかかる時間をアプリごとに 2.5 秒まで許す。2+1 は +2.1 秒、
//   3+1 は +1.0 秒で山ごと。2+4 は +7.8 秒で個別。1 枚だけなら一斉に動く利点はない。
// 戻り値: { wins: [vis の要素], apps: Set(app) }
const MC_MS_PER_DRAG = 1100, MC_MS_HOTKEY_EXTRA = 1700, MC_MS_PER_HIDE = 1900, MC_MS_HIDE_FIXED = 1300;
const MC_GROUP_EXTRA_MS = 2500;
const MC_HIDE_MAX = 8;
const MAC_TERMINAL_APPS = new Set([
  'Terminal', 'iTerm2', 'iTerm', 'Alacritty', 'Hyper', 'WezTerm', 'Kitty', 'ターミナル', 'Warp',
]);
// apps: しまってよいアプリ (Set)。実際にしまうのはターミナル系だけ。Finder は最小化した窓の
//   AX が不安定で、戻すのが数秒遅れて効いたり効かなかったりする (2026-11-03 実機)。遅れて効くと、行き先へ
//   切り替えたあとに画面が元のデスクトップへ引き戻される。確かめていないアプリはしまわず 1 枚ずつ運ぶ。
function planMcHide(vis, ours, { ignoreWns = [], enabled = true, apps = null } = {}) {
  const out = { wins: [], apps: new Set() };
  if (!enabled || !Array.isArray(vis) || !vis.length) return out;
  const ourWns = new Set(ours.map(e => e.wn));
  const ignore = new Set(ignoreWns || []);
  for (const a of new Set(ours.map(e => e.app).filter(Boolean))) {
    if (apps && !apps.has(a)) continue;
    const mine = ours.filter(e => e.app === a);
    const theirs = vis.filter(w => w.app === a && !ourWns.has(w.windowNumber) && !ignore.has(w.windowNumber) && w.pid > 0);
    if (!theirs.length || theirs.length > MC_HIDE_MAX) continue;
    const theirKeys = new Set(theirs.map(w => mcTitleKey(w.title)));
    const ambiguous = mine.filter(e => theirKeys.has(mcTitleKey(e.title))).length;
    const saved = (mine.length - 1) * MC_MS_PER_DRAG + ambiguous * MC_MS_HOTKEY_EXTRA;
    const cost = theirs.length * MC_MS_PER_HIDE + MC_MS_HIDE_FIXED;
    if (cost - saved > (mine.length >= 2 ? MC_GROUP_EXTRA_MS : 0)) continue;
    out.wins.push(...theirs);
    out.apps.add(a);
  }
  return out;
}

// frame があるときは枚数だけで別画面に決めない (画面の抜き差しや Dock の表示途中)。
function pickMcDisplay(snapshot, displayFrame, barCount) {
  if (!Array.isArray(snapshot) || !snapshot.length) return null;
  if (displayFrame) {
    return snapshot.find(s => Math.abs(s.x - displayFrame.x) < 4 && Math.abs(s.y - displayFrame.y) < 4
      && Math.abs(s.w - displayFrame.width) < 4 && Math.abs(s.h - displayFrame.height) < 4) || null;
  }
  if (snapshot.length === 1) return snapshot[0];
  const byCount = snapshot.filter(s => (s.spaces || []).length === barCount);
  return byCount.length === 1 ? byCount[0] : null;
}

// 追加と、切替キーが無効なときの直接選択。押下は一度だけ行い、結果を OS から読み戻す。
async function pressDesktop({ ax, sleep }, { source, displayFrame, target = null }) {
  const adding = target == null;
  const error = reason => ({ ok: false, reason });
  if (!ax.getSpacesList || !ax.mcSnapshot || !ax.mcToggle || !(adding ? ax.mcAddSpace : ax.mcPressSpace)) return error('no-native');
  const before = ax.getSpacesList();
  const list = displaySpaces(before, source);
  if (!list.length || !displayFrame) return error('no-tin-space');
  if (ax.mcSnapshot() || ax.isMouseButtonDown?.()) return error('busy');
  if (!ax.mcToggle()) return error('mc-unavailable');
  try {
    await sleep(380);
    let snapshot, display;
    for (let i = 0; i < 30; i++) {
      snapshot = ax.mcSnapshot();
      display = pickMcDisplay(snapshot, displayFrame);
      if (display && display.spaces.length === list.length) break;
      await sleep(50);
    }
    const current = displaySpaces(ax.getSpacesList(), source);
    if (!display || display.spaces.length !== list.length || current.length !== list.length ||
        current.some((s, i) => s.id !== list[i].id)) return error('display-changed');
    const di = snapshot.indexOf(display);
    if (adding) {
      if (!ax.mcAddSpace(di)) return error('cannot-add');
    } else {
      const si = current.findIndex(s => s.id === target && Number(s.type) === 0);
      if (si < 0 || !ax.mcPressSpace(di, si)) return error('switch-timeout');
    }
    for (let i = 0; i < 50; i++) {
      await sleep(50);
      if (adding) {
        const added = displaySpaces(ax.getSpacesList(), source)
          .filter(s => Number(s.type) === 0 && !before.some(b => b.id === s.id));
        if (added.length > 1) return error('display-changed');
        if (added.length === 1) {
          await sleep(350);
          return { ok: true, target: added[0].id };
        }
      } else if (visibleSpace(ax, source) === target && !ax.mcSnapshot()) {
        return { ok: true, target };
      }
    }
    return error(adding ? 'cannot-add' : 'switch-timeout');
  } finally {
    if (ax.mcSnapshot()) {
      ax.mcToggle();
      for (let i = 0; i < 30 && ax.mcSnapshot(); i++) await sleep(50);
    }
    await sleep(250);
  }
}

// deps: { ax: { mcToggle, mcSnapshot, mcPressSpace, postMouse, getSpaceForWindows, hitTestPoint },
//         sleep, log, liveTitles() → Map(wn → 今の題名), onProgress? }
// job: { plan (barIndex/barCount 付き), externals: [{ wn, title, app }], displayFrame?, beforePress?() }
// すべて運べたら beforePress() のあと行き先のデスクトップを押して Mission Control を閉じる (= 行き先へ切り替わる)。
// 残りがあれば Mission Control を閉じて元のデスクトップに留まる (残りは呼び手が切替キーの方式で運ぶ)。
// 戻り値: { used, moved: [wn], rest: [external], pressed }
async function carryViaMissionControl(deps, job) {
  const { ax, sleep, log = () => {}, onProgress = () => {}, liveTitles = () => new Map() } = deps;
  const { plan, externals = [], displayFrame = null, beforePress = null } = job;
  const out = { used: false, moved: [], rest: [...externals], pressed: false, strays: [] };
  if (!ax.mcToggle || !ax.mcSnapshot || plan.barIndex == null) return out;
  const spaceOf = (wn) => Number((ax.getSpaceForWindows([wn])[0] || {}).spaceId || 0);
  const remaining = new Map(), elsewhere = [];
  for (const e of externals) {
    const id = spaceOf(e.wn);
    if (id === plan.target) out.moved.push(e.wn);
    else if (id === plan.source) remaining.set(e.wn, e);
    else elsewhere.push(e);
  }
  out.rest = [...remaining.values(), ...elsewhere];
  if (!remaining.size) return out;
  // 開いたまま残っている Mission Control (前の運搬の名残など) は閉じてから始める。
  // 利用者が開いている間は呼び手 (main の追従) が閉じるのを待ってから呼ぶ。
  if (ax.mcSnapshot()) {
    // デスクトップを切り替えた直後は Dock が一瞬 Mission Control の要素を出すことがある。まず消えるのを待つ
    const tw = Date.now();
    while (ax.mcSnapshot() && Date.now() - tw < 800) await sleep(40);
  }
  if (ax.mcSnapshot()) {
    log('[space-carry/mc] Mission Control was open — close first');
    ax.mcToggle();
    const t0 = Date.now();
    while (ax.mcSnapshot() && Date.now() - t0 < 1500) await sleep(40);
    if (ax.mcSnapshot()) { log('[space-carry/mc] could not close Mission Control — skip'); return out; }
    await sleep(300);
  }

  const display = () => {
    const d = pickMcDisplay(ax.mcSnapshot(), displayFrame, plan.barCount);
    return d?.spaces?.length === plan.barCount ? d : null;
  };
  const targetMatches = () => !ax.getSpacesList ||
    Number(displaySpaces(ax.getSpacesList(), plan.source)[plan.barIndex]?.id) === plan.target;
  const rectsKey = (d) => d ? d.windows.map(w => `${Math.round(w.x)},${Math.round(w.y)},${Math.round(w.w)},${Math.round(w.h)}`).join('|') : '';
  // AX の枠は見た目より先に最終位置になる。並べ直しの途中で押すと背景を押して MC が閉じるため、
  // 新しい配置を最初に読んでから、開いた直後と同じ 380ms を空けて同じ配置か確かめる。
  // 以前の 120+60 → 380+60ms の二重待ちを 120+380ms にし、再び変わったらそこから待ち直す。
  const layoutMs = 380;
  const settled = async (minMs, timeoutMs, before = null, moved = false) => {
    const t0 = Date.now();
    await sleep(minMs);
    let prev = null;
    while (Date.now() - t0 < timeoutMs) {
      const d = display();
      const key = rectsKey(d);
      // 移った窓がまだ元の位置に出ている間や、安定を確認できないまま時間切れになったときは掴まない。
      if (key && key === prev && !(moved && key === before)) return d;
      prev = key;
      await sleep(before !== null && key && key !== before ? layoutMs : 60);
    }
    return null;
  };
  const dragTo = async (from, to, steps, ms) => {
    for (let i = 1; i <= steps; i++) {
      ax.postMouse('drag', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
      await sleep(ms);
    }
  };
  const hitOK = (x, y) => { const h = ax.hitTestPoint(x, y, true); return !!h && h.app === 'Dock'; };

  // 山ごと運んでよいアプリ: 元のデスクトップで今見えているそのアプリの窓が、全部運ぶ端末のもの
  // (deps.sourceWindows が無ければ山ごとは使わない)。関係ない窓 (others) が一緒に移っていないかも後で確かめる。
  const extWns = new Set(externals.map(e => e.wn));
  // 縮小表示の山は画面ごと。運ぶ画面の窓だけを見る (中心がその画面にある窓)
  const onDisplay = (w) => !displayFrame || inRect({ x: displayFrame.x, y: displayFrame.y, w: displayFrame.width, h: displayFrame.height },
    Number(w.x) + Number(w.width || 0) / 2, Number(w.y) + Number(w.height || 0) / 2);
  const readSource = async () => {
    try {
      return ((await deps.sourceWindows?.()) || []).filter(w => w && w.windowNumber && onDisplay(w));
    } catch (err) { log(`[space-carry/mc] sourceWindows: ${err && err.message}`); }
    return [];
  };
  let vis = await readSource();
  // listWindows は AX の題名で補完済み。保存時からアプリの表示名や題名が変わっていても窓番号で照合する。
  const sourceByWn = new Map(vis.map(w => [w.windowNumber, w]));
  for (const [wn, e] of remaining) {
    const w = sourceByWn.get(wn);
    if (w && w.pid === e.pid) remaining.set(wn, { ...e, app: w.app || e.app, title: w.title || e.title });
  }
  // 同じアプリの関係ない窓が見えていると山ごとは運べない (その窓まで移る) し、1 枚ずつだと 1 枚 1 秒近くかかる。
  // その窓を一時的に最小化して山を運ぶ端末だけにし、運び終えたら元のデスクトップで戻す。
  const hide = planMcHide(vis, [...remaining.values()], {
    ignoreWns: job.ignoreWns, enabled: job.hideOthers !== false && !!ax.setWindowsMinimized,
    apps: job.hideApps ? new Set([...MAC_TERMINAL_APPS].filter(a => job.hideApps.has(a))) : MAC_TERMINAL_APPS,
  });
  let hidden = [];
  const restoreHidden = () => {
    if (!hidden.length) return;
    const list = hidden; hidden = [];
    try {
      const n = ax.setWindowsMinimized(list.map(w => ({ windowNumber: w.windowNumber, pid: w.pid })), false);
      log(`[space-carry/mc] restored ${n}/${list.length} hidden window(s)`);
    } catch (err) { log(`[space-carry/mc] restore hidden: ${err && err.message}`); }
  };
  const checkStrays = () => {
    const others = [...sourceByWn.keys()].filter(wn => !extWns.has(wn) && !(job.ignoreWns || []).includes(wn));
    if (!others.length) return;
    for (const r of ax.getSpaceForWindows(others)) {
      if (Number(r.spaceId) === plan.target && !out.strays.includes(r.wn)) {
        out.strays.push(r.wn);
        const w = sourceByWn.get(r.wn) || {};
        (out.strayInfo = out.strayInfo || []).push({ wn: r.wn, pid: w.pid, app: w.app, title: w.title || '', windowIndex: w.windowIndex || 0 });
        log(`[space-carry/mc] STRAY wn=${r.wn} moved with the carried windows`);
      }
    }
  };

  // しまった窓は、元のデスクトップに居るうちに Mission Control を閉じてから戻す (2026-11-03 実機):
  //   行き先へ切り替えてから戻すと、窓は元のデスクトップへ戻るが画面まで引き戻される。
  //   Mission Control を開いたまま戻すと、Mission Control が閉じて行き先を押せない。
  // なので、しまった窓があるときは押さずに閉じて戻し、pressed=false で返す (行き先へは呼び手が切替キーで移る)。
  const hideOthers = async () => {
    const t0 = Date.now();
    // detail 対応の addon は窓ごとの AX 結果を返す。別アプリで 1 枚失敗しても、成功した山は運べる。
    let result = 0;
    try { result = ax.setWindowsMinimized(hide.wins.map(w => ({ windowNumber: w.windowNumber, pid: w.pid })), true, true); }
    catch (err) { log(`[space-carry/mc] hide: ${err && err.message}`); }
    hidden = hide.wins;   // しまえなかった窓も含めて戻す (しまっていない窓に「戻す」は何もしない)
    const n = Array.isArray(result) ? result.filter(code => code === 0).length : result;
    // しまう動きが終わるまで待つ (途中は縮小表示に出てしまい、山に混ざる)
    const wns = new Set(hide.wins.map(w => w.windowNumber));
    let still;
    // 同じアプリの窓は 1 枚ずつ順にしまわれる。Mac が混んでいると 1 枚 1 秒近くかかり、4 秒の上限では 6 枚中 2 枚が
    // 残って 1 枚ずつの運搬 (22 枚で 50 秒) に落ちた (2027-01-02)。しまい終えればすぐ抜けるので上限は長めでよい
    const waitMs = Math.min(9000, 700 + 1200 * hide.wins.length);
    // AX の書き込みだけで待ち時間を使い切っても、必ず 1 回は読み直す。空の一覧は成功の証拠にならない。
    for (;;) {
      vis = await readSource();
      still = vis.filter(w => wns.has(w.windowNumber));
      if (!still.length || Date.now() - t0 >= waitMs) break;
      await sleep(50);
    }
    // 最小化の成功と一覧からの消失の両方を確認する。同名でもしまった窓は直接照合を妨げない。
    hidden.forEach((w, i) => {
      const ok = Array.isArray(result) ? result[i] === 0 : n === hidden.length;
      if (ok && vis.length && !still.some(s => s.windowNumber === w.windowNumber)) {
        sourceByWn.set(w.windowNumber, { ...w, minimized: true });
      }
    });
    for (const w of vis) sourceByWn.set(w.windowNumber, w);
    log(`[space-carry/mc] hid ${n}/${hide.wins.length} window(s) of [${[...hide.apps]}] in ${Date.now() - t0}ms${still.length ? ` (${still.length} still visible)` : ''}`);
  };

  // 閉じるまで待つ。行き先を押したあとは自然に閉じるはずだが、落とした窓の動きの途中で押すと
  // 「Mission Control のままそのデスクトップを表示」になることがある (実機) ので、残っていたら閉じる。
  // 開いているかは AX (Dock の縮小表示) と、それとは別の経路 (画面の窓の一覧に Dock の窓が出ているか) の両方で見る。
  // AX の読み取りが失敗すると「閉じた」に見え、開いたまま次へ進んで画面を塞いだことがある (2026-11-04 実機)
  const dockWindowUp = () => { try { return !!(ax.listWindows && (ax.listWindows() || []).some(w => w.app === 'Dock')); } catch { return false; } };
  // AX が閉じたと言っても、閉じる動きの途中は Dock の窓がしばらく残る。そこで切り替えると開き直してしまうので、
  // 消えるのを少し待ち、それでも残るときだけ「開いたまま」とみなす
  const stillOpen = async () => {
    if (ax.mcSnapshot()) return true;
    const t = Date.now();
    while (dockWindowUp() && Date.now() - t < 900) await sleep(60);
    return dockWindowUp();
  };
  const close = async (graceMs = 0) => {
    const t0 = Date.now();
    while (ax.mcSnapshot() && Date.now() - t0 < graceMs) await sleep(40);
    for (let k = 0; k < 2; k++) {
      if (!await stillOpen()) break;
      if (k) log('[space-carry/mc] still open after close — toggle again');
      ax.mcToggle();
      const t1 = Date.now();
      while (ax.mcSnapshot() && Date.now() - t1 < 1500) await sleep(40);
    }
    await sleep(250);   // 閉じるアニメーションの間は窓の位置が揺れる
  };
  let pressedAt = 0;
  try {
    if (hide.wins.length) await hideOthers();
    // しまえなかった窓、しまう間に増えた別の窓、読み取れなかった対象があればその山は掴まない。
    const pending = [...remaining.values()];
    const apps = new Set(pending.map(e => e.app).filter(Boolean));
    const safeApps = new Set([...apps].filter(app => {
      const shown = vis.filter(w => w.app === app);
      const mine = pending.filter(e => e.app === app);
      if (hidden.some(w => w.app === app && !sourceByWn.get(w.windowNumber)?.minimized)) return false;
      return shown.length === mine.length && shown.every(w => remaining.get(w.windowNumber)?.app === app);
    }));
    if (ax.mcToggle() === false) return out;
    out.used = true;
    let d = await settled(layoutMs, 2500);
    if ((!d || !d.spaces || !d.spaces[plan.barIndex]) && visibleSpace(ax, plan.source) === plan.source) {
      // 混んでいると、開く合図が窓をしまう動きに飲まれて開かない・開くのが遅いことがある。ここで諦めると
      // 1 枚ずつ切替キーで運ぶことになる (22 枚で 50 秒) ので、1 回だけ待ち直す。本当に開いていないときだけ押し直す
      const open = !!ax.mcSnapshot() || dockWindowUp();
      log(`[space-carry/mc] Mission Control ${open ? 'is slow to open — wait' : 'did not open — toggle again'}`);
      if (!open) ax.mcToggle();
      d = await settled(layoutMs, 4000);
    }
    if (!d || !d.spaces || !d.spaces[plan.barIndex]) {
      log(`[space-carry/mc] no display/bar (displays=${(ax.mcSnapshot() || []).length})`);
      return out;
    }
    const total = remaining.size;
    let tries = 0;
    const groupRetried = new Set(), groupFailed = new Set();
    // 消去法で使う運ばない窓。しまった窓と、最前面のときの TiN 自身は縮小表示に出ないので、出ているときだけ数える
    const bystanders = [...sourceByWn.values()].filter(w => !extWns.has(w.windowNumber));
    const maybeUnseen = new Set([...(job.ignoreWns || []), ...hidden.map(w => w.windowNumber)]);
    let eliminate = !!vis.length, explained = false;
    const failedTitle = new Map();
    let reopens = 0;
    while (remaining.size && tries < total * 2 + 2) {
      tries++;
      if (!targetMatches() || ax.isMouseButtonDown?.()) break;
      const titles = liveTitles();
      const ours = [...remaining.values()]
        .filter(e => spaceOf(e.wn) === plan.source)
        .map(e => ({ wn: e.wn, title: titles.get(e.wn) || sourceByWn.get(e.wn)?.title || e.title || '', app: e.app || '' }))
        .filter(e => (failedTitle.get(mcTitleKey(e.title)) || 0) < 2);
      // まず山ごと (アイコン)。アプリが複数なら山も複数 (アプリごとに 1 回ずつ)。
      let pick = null;
      const shown = new Set(d.windows.map(t => mcTitleKey(t.title)));
      const others = eliminate ? bystanders.filter(w => !maybeUnseen.has(w.windowNumber) || shown.has(mcTitleKey(w.title))) : null;
      const g = chooseMcGroupGrab(d.windows, ours, safeApps, hitOK, groupFailed, others);
      if (g) pick = { x: g.x, y: g.y, thumb: { title: g.title }, group: g.size, key: g.key };
      if (!pick && !explained && ours.length > 1) {
        // 山ごと運べないと 1 枚 1 秒以上かかる。あとから理由が分かるように 1 回だけ残す
        explained = true;
        const mine = oursThumbs(d.windows, ours, others);
        const unknown = d.windows.filter(t => !mine.has(t)).map(t => String(t.title).slice(0, 60));
        log(`[space-carry/mc] one by one: ours=${ours.length} thumbs=${d.windows.length} safeApps=[${[...(safeApps || [])]}] not ours=${JSON.stringify(unknown.slice(0, 8))}`);
      }
      if (!pick) pick = chooseMcGrab(d.windows, ours, hitOK, others);
      if (!pick) { log(`[space-carry/mc] no safe grab point for ${remaining.size} window(s)`); break; }
      onProgress({ done: total - remaining.size, total, title: pick.thumb.title });

      const layoutBefore = rectsKey(d);
      const p = { x: pick.x, y: pick.y };
      ax.postMouse('move', p.x, p.y); await sleep(40);
      const btn = d.spaces[plan.barIndex];
      // AX は画面ごとの相対座標ではなくグローバル座標。上に置いた画面では y が負になる。
      const lift = { x: btn.x + btn.w / 2, y: d.y + 3 };
      if (!inRect(d, lift.x, lift.y) || !inRect(d, p.x, p.y)) break;
      let release = p;
      ax.postMouse('down', p.x, p.y);
      try {
        await sleep(100);
        await dragTo(p, lift, 6, 12);
        // 画面内で広がったボタンを確認できなければ元の点で離し、個別移動に回す。
        let drop = null;
        for (let i = 0; i < 24; i++) {
          const b = display()?.spaces[plan.barIndex];
          if (b && b.y >= d.y && b.h >= 30 && b.w > 0) {
            drop = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
            break;
          }
          await sleep(50);
        }
        if (!drop || !inRect(d, drop.x, drop.y) || !targetMatches()) {
          await dragTo(lift, p, 5, 14);
          break;
        }
        await dragTo(lift, drop, 5, 14);
        await sleep(150);
        release = drop;
      } finally {
        ax.postMouse('up', release.x, release.y);
      }

      // どれが着いたか (手前の重なりのどれを掴んだかは分からないので、残り全部を見る)
      let got = [];
      const t1 = Date.now();
      const candidates = [...remaining.keys()];
      // 25 枚の山でも一度のドロップで移るが、各窓の所属は順に反映される。
      // 最初の数枚だけで判定を終えると、すでに動いた窓の縮小表示を探しに戻ってしまう。
      const expected = Math.min(pick.group || 1, candidates.length);
      while (Date.now() - t1 < 1000) {
        got = ax.getSpaceForWindows(candidates).filter(s => Number(s.spaceId) === plan.target).map(s => s.wn);
        if (got.length >= expected) break;
        await sleep(50);
      }
      const straysBefore = out.strays.length;
      checkStrays();
      if (out.strays.length > straysBefore) {
        // 関係ない窓まで移った。掴む点の見立てが外れているので、この運搬ではもう Mission Control で掴まない
        // (残りは切替キーの方式、移ってしまった窓は呼び手が元のデスクトップへ戻す)
        log(`[space-carry/mc] stray after grab at (${pick.x},${pick.y})${pick.group ? ' group' : ` iconDist=${pick.iconDist}`} — stop using Mission Control`);
        for (const wn of got) { remaining.delete(wn); out.moved.push(wn); log(`[space-carry/mc] wn=${wn} OK`); }
        break;
      }
      if (got.length) {
        for (const wn of got) { remaining.delete(wn); out.moved.push(wn); log(`[space-carry/mc] wn=${wn} OK${pick.group ? ` (group of ${pick.group})` : ''}`); }
      } else if (pick.group > 1 && !groupRetried.has(pick.key)) {
        // 1 回の空振りで山を崩さない。座標は使い回さず、次の周で所属・配置・題名・覆いを再判定する。
        groupRetried.add(pick.key);
        log(`[space-carry/mc] group drop did not move (${pick.group} windows) — retry`);
      } else if (pick.group) {
        groupFailed.add(pick.key);
        log(`[space-carry/mc] group drop did not move (${pick.group} windows) — one by one`);
      } else {
        const fk = mcTitleKey(pick.thumb.title);
        failedTitle.set(fk, (failedTitle.get(fk) || 0) + 1);
        if (!ours.some(e => mcTitleKey(e.title) === fk)) eliminate = false;   // 消去法で選んだ窓が動かなかった
        log(`[space-carry/mc] drop did not move "${String(pick.thumb.title).slice(0, 40)}"`);
      }
      if (!remaining.size) break;
      d = await settled(120, 1500, layoutBefore, got.length > 0);
      if (!d || !d.spaces || !d.spaces[plan.barIndex]) {
        // 途中で閉じた (縮小表示ではなく背景を押した等)。元のデスクトップのままなら開き直して続ける
        if (reopens < 2 && visibleSpace(ax, plan.source) === plan.source && !ax.mcSnapshot()) {
          reopens++;
          log(`[space-carry/mc] Mission Control closed with ${remaining.size} left — reopen (${reopens})`);
          ax.mcToggle();
          d = await settled(layoutMs, 2500);
          if (d && d.spaces && d.spaces[plan.barIndex]) continue;
        }
        break;
      }
    }
    out.rest = [...remaining.values(), ...elsewhere];
    if (!remaining.size && hidden.length) {
      log('[space-carry/mc] all moved — close here, restore hidden, then switch by hotkey');
    } else if (!remaining.size && ax.mcPressSpace) {
      if (beforePress) { try { await beforePress(); } catch (err) { log(`[space-carry/mc] beforePress: ${err && err.message}`); } }
      await sleep(250);   // 最後に落とした窓が吸い込まれるのを待つ。元の画面にはもう窓がないこともある。
      const snap = ax.mcSnapshot() || [];
      const target = pickMcDisplay(snap, displayFrame, plan.barCount);
      const idx = target ? snap.indexOf(target) : -1;
      if (idx >= 0 && target.spaces.length === plan.barCount && targetMatches() && ax.mcPressSpace(idx, plan.barIndex)) {
        out.pressed = true;
        pressedAt = Date.now();
        while (visibleSpace(ax, plan.source) !== plan.target && Date.now() - pressedAt < 2000) await sleep(40);
      }
    }
    return out;
  } finally {
    // 押さずに閉じたときは元のデスクトップに居るので、ここで戻す。戻り切るのを待ってから返す
    // (戻る途中で切り替えると、その窓がどこへ行くか分からない)。
    // 押したあとに残っているのは途中で例外が出たときだけ (画面が引き戻されても窓をしまったままにはしない)
    const back = new Set(hidden.map(w => w.windowNumber));
    try {
      if (out.used) await close(pressedAt ? 1200 : 0);
    } finally {
      restoreHidden();
    }
    if (back.size && !pressedAt && deps.sourceWindows) {
      const t0 = Date.now();
      const missing = async () => {
        const v = new Set((await readSource()).map(w => w.windowNumber));
        return [...back].filter(wn => !v.has(wn));
      };
      let left = await missing(), retried = false;
      const waitMs = Math.min(4000, 700 + 600 * back.size), retryAt = 300 + 500 * back.size;   // 戻すのも 1 枚ずつ順に
      while (left.length && Date.now() - t0 < waitMs) {
        if (!retried && Date.now() - t0 >= retryAt) {
          // 戻すのが効かなかった窓は 1 回だけやり直す
          retried = true;
          const again = hide.wins.filter(w => left.includes(w.windowNumber));
          try { ax.setWindowsMinimized(again.map(w => ({ windowNumber: w.windowNumber, pid: w.pid })), false); } catch {}
          log(`[space-carry/mc] restore retry for [${left}]`);
        }
        await sleep(50);
        left = await missing();
      }
      log(`[space-carry/mc] hidden windows back in ${Date.now() - t0}ms${left.length ? ` — still hidden [${left}]` : ''}`);
      if (left.length) out.stillHidden = left;
    }
    out.hidden = hide.wins.map(w => w.windowNumber);
  }
}

// 切替キーの方式で、掴めたかを見るために動かす幅
const GRAB_PX = 6;
// 掴む点の候補 (タイトルバー上)。左の信号機ボタン (〜70px) と右端は避ける。
// 狭い窓 (29 桁の端末で 240px 前後) でも 2 点以上は残るようにする。
function grabCandidates(frame) {
  if (!frame || !(frame.width > 0)) return [];
  const y = Math.round(frame.y + 10);
  const minX = frame.x + 78, maxX = frame.x + frame.width - 16;
  const out = [];
  for (const r of [0.85, 0.7, 0.55, 0.4, 0.3]) {
    const x = Math.round(frame.x + frame.width * r);
    if (x >= minX && x <= maxX && !out.some(p => Math.abs(p.x - x) < 8)) out.push({ x, y });
  }
  if (!out.length && maxX >= minX) out.push({ x: Math.round((minX + maxX) / 2), y });
  return out;
}

const REASON_TEXT = {
  'covered': '掴む場所が別の窓に隠れていた',
  'no-frame': '窓の位置が取れなかった',
  'not-on-source': '元のデスクトップに居なかった',
  'fullscreen-source': 'フルスクリーンを解除してから再試行してください',
  'not-carried': '掴めなかった (タイトルバーの無い窓など)',
  'switch-timeout': 'デスクトップの切り替えが終わらなかった',
  'lost-source': '元のデスクトップに戻れなかった',
  'mouse-busy': 'マウスのボタンが押されていた',
  'hotkey-disabled': 'システム設定の Mission Control で左右の操作スペースに移動するショートカットを有効にしてください',
  'still-hidden': '一時的に最小化した窓を復元できませんでした',
  'not-arrived': '移動先にありません。メニューの「ここに集めて整列」で再試行できます',
  'stray': 'TiN に繋いでいない窓が一緒に移ってしまった',
};

// deps: {
//   ax: { getActiveSpaceId, getSpaceForWindows, getWindowBounds, hitTestPoint, raiseWindows,
//         activateApp, postMouse, postHotkey, getCursorPosition, warpCursor,
//         moveWindowsToSpaceId, isMouseButtonDown },
//   sleep(ms), log(msg), onProgress?({ done, total, title })
// }
// job: { plan, hotkeys:{left,right}, externals:[{ wn, pid, app, title, windowIndex }], ownWns:[wid] }
// 戻り値: { ok, target, moved:[wn], failed:[{ wn, title, reason }], tinMoved, endedOn }
async function carryToSpace(deps, job) {
  const { ax, sleep, log = () => {}, onProgress = () => {} } = deps;
  const { plan, hotkeys, externals = [], ownWns = [] } = job;
  const fwd = plan.steps > 0 ? hotkeys.right : hotkeys.left;
  const back = plan.steps > 0 ? hotkeys.left : hotkeys.right;
  const path = plan.path;
  const spaceOf = (wn) => Number((ax.getSpaceForWindows([wn])[0] || {}).spaceId || 0);
  const active = () => visibleSpace(ax, plan.source);
  const canSend = hk => hk && hk.enabled !== false && Number.isInteger(hk.keyCode);

  const waitActive = async (id, timeoutMs) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      if (active() === id) return true;
      await sleep(25);
    }
    return active() === id;
  };
  // path に沿って 1 つずつ切り替える (切替キーは隣へしか動けない)
  // fast: 窓を掴んでいないとき (行き先へ移る・元へ戻る) は、残りの段数ぶんの切替キーを続けて送る。
  //   1 段ずつ着くのを待つと 1 段 1 秒、続けて送ると 2 段でも 1.2 秒 (2026-11-03 実機。今の Space の番号は
  //   切替の動きが終わってから変わる)。押下が落ちて途中で止まったら、そこから 1 段ずつ進める。
  //   窓を掴んだまま通過するときは 1 段ずつ (実績のある手順のまま)。
  const walk = async (toEnd, { fast = false } = {}) => {
    const ids = toEnd ? path : [...path].reverse();
    const hk = toEnd ? fwd : back;
    let at = ids.indexOf(active());
    // 別画面がアクティブなときは、そちらに切替キーを送らず対象画面の一覧から直接選ぶ。
    if (fast && (!canSend(hk) || at < 0 || Number(ax.getActiveSpaceId()) !== ids[at])) {
      const r = await pressDesktop(deps, { source: plan.source, displayFrame: job.displayFrame, target: ids.at(-1) });
      return r.ok;
    }
    if (at < 0) return false;
    if (!canSend(hk)) return false;
    const left = ids.length - 1 - at;
    if (fast && left > 1) {
      for (let k = 0; k < left; k++) { ax.postHotkey(hk.keyCode, hk.modifiers); await sleep(60); }
      if (await waitActive(ids[ids.length - 1], 1200 + 400 * left)) return true;
      at = ids.indexOf(active());
      if (at < 0) return false;
      log(`[space-carry] fast walk stopped at ${ids[at]} — step by step`);
    }
    for (let k = at + 1; k < ids.length; k++) {
      ax.postHotkey(hk.keyCode, hk.modifiers);
      if (await waitActive(ids[k], 1500)) continue;
      // 押下が落ちることがある (切替の直後など)。元の所に留まっているときだけ 1 回押し直す。
      // 予定外の所へ動いていたら押し直さない (行き過ぎる)。
      if (active() !== ids[k - 1]) return false;
      log(`[space-carry] hotkey dropped at ${ids[k - 1]} — retry`);
      ax.postHotkey(hk.keyCode, hk.modifiers);
      if (!await waitActive(ids[k], 1500)) return false;
    }
    return true;
  };

  const moved = [], failed = [];
  // 複数のデスクトップから運ぶ場合、最後の山の移動元と TiN 本体の移動元は別の場合がある。
  const together = job.stayTogether && externals.length > 0 && ownWns.length > 0;
  const original = together ? ax.getSpaceForWindows(ownWns) : [];
  const home = Number(original.find(s => s.wn === ownWns[0])?.spaceId || 0);
  const cursor = ax.getCursorPosition();
  // TiN 本体と内蔵端末 (自分の窓) は画面を切り替えずに送れる。Mission Control で全部運べたときは
  // 行き先へ切り替える前に送る (着いたときに TiN が先に居るように)。
  let ownDone = false;
  const moveOwn = () => {
    if (ownDone) return;
    ownDone = true;
    if (!ownWns.length) return;
    try { ax.moveWindowsToSpaceId(ownWns, plan.target); } catch (err) { log(`[space-carry] own move failed: ${err && err.message}`); }
  };
  try {
    // まず Mission Control でまとめて運ぶ (画面を行き来しない)。残りだけ切替キーの方式で 1 枚ずつ運ぶ。
    let list = externals;
    const strayInfo = [];
    if (job.useMissionControl !== false && ax.mcToggle && externals.length) {
      let atSource = active() === plan.source;
      if (!atSource) { atSource = await walk(false, { fast: true }); if (atSource) await sleep(120); }
      // 行き先を押せなくても、同じ画面に切替キーを送れるなら山のドラッグを使える。
      if (atSource && (ax.mcPressSpace || (canSend(fwd) && Number(ax.getActiveSpaceId()) === plan.source))) {
        const mc = await carryViaMissionControl(
          { ax, sleep, log, onProgress, liveTitles: deps.liveTitles, sourceWindows: deps.sourceWindows },
          { plan, externals, displayFrame: job.displayFrame, beforePress: moveOwn, ignoreWns: ownWns,
            hideApps: job.hideApps, hideOthers: job.hideOthers });
        if (mc.used || mc.moved.length || mc.stillHidden?.length) {
          moved.push(...mc.moved);
          list = mc.rest;
          // 一緒に移ってしまった関係ない窓 (起きないはずだが、起きたら知らせる)
          const titles = deps.liveTitles ? deps.liveTitles() : new Map();
          for (const wn of mc.strays || []) failed.push({ wn, title: titles.get(wn) || '', reason: 'stray' });
          for (const wn of mc.stillHidden || []) failed.push({ wn, title: titles.get(wn) || '', reason: 'still-hidden' });
          strayInfo.push(...(mc.strayInfo || []));
          log(`[space-carry/mc] moved=${mc.moved.length} rest=${mc.rest.length} pressed=${mc.pressed}`);
        }
      }
    }
    // 切替キーの方式は Mission Control の上では掴めない (Dock の窓が手前に来る)。開いていたら閉じる
    if (list.length && ax.mcSnapshot && ax.mcSnapshot()) {
      ax.mcToggle();
      const t0 = Date.now();
      while (ax.mcSnapshot() && Date.now() - t0 < 1500) await sleep(40);
      await sleep(300);
    }
    for (let n = 0; n < list.length; n++) {
      const e = list[n];
      const fail = (reason, by) => {
        failed.push({ wn: e.wn, title: e.title || e.app || '', reason, ...(by ? { by: by.app || String(by.wn) } : {}) });
        log(`[space-carry] wn=${e.wn} FAIL ${reason}`);
      };
      onProgress({ done: moved.length, total: externals.length, title: e.title || e.app || '' });

      const where = spaceOf(e.wn);
      if (where === plan.target) { moved.push(e.wn); continue; }
      if (where !== plan.source) { fail('not-on-source'); continue; }
      if (!canSend(fwd)) { fail('hotkey-disabled'); continue; }
      if (active() !== plan.source) {
        if (!await walk(false, { fast: true })) {
          for (const r of list.slice(n)) failed.push({ wn: r.wn, title: r.title || r.app || '', reason: 'lost-source' });
          log('[space-carry] could not return to source — stop');
          break;
        }
        await sleep(120);   // 切替アニメーションの名残で窓の位置が揺れるのを待つ
      }
      if (ax.isMouseButtonDown && ax.isMouseButtonDown()) { fail('mouse-busy'); continue; }

      // 最前面へ。TiN の上部バーや他の端末がタイトルバーに被っていると、そちらを掴んでしまう。
      // デスクトップを切り替えた直後は前面化が遅れて効くことがあるので、被っていたら上げ直して 1 回だけ待つ。
      let points = [], frame = null, blocker = null;
      for (let attempt = 0; attempt < 2 && !points.length; attempt++) {
        try { ax.raiseWindows([{ windowNumber: e.wn, pid: e.pid, app: e.app, title: e.title || '', windowIndex: e.windowIndex || 0 }]); } catch {}
        try { ax.activateApp(e.pid); } catch {}
        await sleep(attempt ? 350 : 160);
        frame = (ax.getWindowBounds([e.wn]) || [])[0];
        if (!frame) break;
        for (const c of grabCandidates(frame)) {
          const hit = ax.hitTestPoint(c.x, c.y);
          if (hit && Number(hit.wn) === e.wn) points.push(c);
          else if (!blocker && hit) blocker = hit;
        }
      }
      if (!frame) { fail('no-frame'); continue; }
      if (!points.length) {
        if (blocker) log(`[space-carry] wn=${e.wn} covered by wn=${blocker.wn} app=${blocker.app || '?'} layer=${blocker.layer}`);
        fail('covered', blocker);
        continue;
      }

      // 掴んで数 px 動かし、窓が付いてきたのを見てから切り替える。検索欄やボタンの上では窓は動かない。
      // 動かないまま切り替えると、画面だけが行き先へ移って窓は残り、戻るぶんの 2 秒も無駄になる。
      let arrived = false, held = false;
      for (const p of points) {
        const x0 = ((ax.getWindowBounds([e.wn]) || [])[0] || frame).x;
        ax.postMouse('move', p.x, p.y); await sleep(40);
        let at = p.x;
        ax.postMouse('down', p.x, p.y);
        try {
          await sleep(90);
          for (let i = 1; i <= GRAB_PX; i++) { at = p.x + i; ax.postMouse('drag', at, p.y); await sleep(18); }
          for (let i = 0; i < 6 && !held; i++) {
            const b = (ax.getWindowBounds([e.wn]) || [])[0];
            held = !!b && Math.abs(b.x - x0) >= 1;
            if (!held) await sleep(25);
          }
          if (held) {
            arrived = await walk(true);
            await sleep(150);   // 着いた直後に離すと元のデスクトップに置いていかれることがある
          } else {
            at = p.x;
            ax.postMouse('drag', at, p.y);
          }
        } finally {
          ax.postMouse('up', at, p.y);
        }
        await sleep(80);
        if (held) break;
        log(`[space-carry] wn=${e.wn} did not follow at +${Math.round(p.x - frame.x)},${Math.round(p.y - frame.y)}`);
      }

      if (spaceOf(e.wn) === plan.target) { moved.push(e.wn); log(`[space-carry] wn=${e.wn} OK`); }
      else fail(arrived || !held ? 'not-carried' : 'switch-timeout');
    }

    // 1 枚も運べなかったら TiN だけを送らない。巻き込んだ窓があれば先に回収する。
    const stay = together && !moved.length;
    // まだ何も移していないときは画面の切替に成功してから本体を送る。失敗時に TiN が消えない。
    if (moved.length) moveOwn();
    if ((!stay || strayInfo.length) && active() !== plan.target && !await walk(true, { fast: true }) &&
        canSend(fwd) && active() === plan.source && ax.getActiveSpaceId() === plan.source) {
      await pressDesktop(deps, { source: plan.source, displayFrame: job.displayFrame, target: plan.target });
    }
    if (!stay && active() === plan.target) moveOwn();
    // 一緒に移ってしまった関係ない窓は、切替キーの方式 (タイトルバーを掴んで切り替える) で元のデスクトップへ戻し、
    // 行き先へ帰ってくる。戻せた窓は失敗の一覧から外す。
    if (strayInfo.length && job.returnStrays !== false && active() === plan.target) {
      // 帰り道は行き道を逆にたどる (切替キーの方式だけで運ぶので、スペースバーの位置は要らない)
      const backPlan = { ok: true, source: plan.target, target: plan.source, steps: -plan.steps, path: [...plan.path].reverse() };
      {
        log(`[space-carry] return ${strayInfo.length} stray window(s) to ${plan.source}`);
        const r2 = await carryToSpace({ ...deps, onProgress: () => {} },
          { plan: backPlan, hotkeys, externals: strayInfo, ownWns: [], displayFrame: job.displayFrame, useMissionControl: false, returnStrays: false });
        for (const wn of r2.moved) {
          const i = failed.findIndex(f => f.wn === wn && f.reason === 'stray');
          if (i >= 0) failed.splice(i, 1);
          log(`[space-carry] stray wn=${wn} returned`);
        }
        if (!stay && active() !== plan.target) await walk(true, { fast: true });
      }
    }
    onProgress({ done: externals.length, total: externals.length, title: '' });
    // 山ごとのドロップ直後には所属が一時的に変わる。画面の切り替え後に全枚数を照合する。
    const arrived = new Set(ax.getSpaceForWindows(moved)
      .filter(s => Number(s.spaceId) === plan.target).map(s => s.wn));
    for (const e of externals) {
      if (!arrived.has(e.wn) && !failed.some(f => f.wn === e.wn)) {
        failed.push({ wn: e.wn, title: e.title || e.app || '', reason: 'not-arrived' });
      }
    }
    if (together && !arrived.size) {
      // ドロップ直後は着いていた端末が全て戻った場合も、先に送った TiN を残さない。
      if (ownDone) {
        for (const id of new Set(original.map(s => s.spaceId).filter(Boolean))) {
          const ids = original.filter(s => s.spaceId === id).map(s => s.wn);
          try { ax.moveWindowsToSpaceId(ids, id); } catch (err) { log(`[space-carry] own return failed: ${err.message}`); }
        }
      }
      if (home && active() !== home) {
        if (home === plan.source) await walk(false, { fast: true });
        else await pressDesktop(deps, { source: plan.source, displayFrame: job.displayFrame, target: home });
      }
      const endedOn = active();
      const stayed = !!home && endedOn === home && spaceOf(ownWns[0]) === home;
      log(`[space-carry] nothing arrived — stayed=${stayed} home=${home} endedOn=${endedOn}`);
      return { ok: false, stayed, target: plan.target, moved: [], failed,
        tinMoved: ownWns.filter(w => spaceOf(w) === plan.target).length, endedOn };
    }
    const endedOn = active();
    const tinMoved = ownWns.filter(w => spaceOf(w) === plan.target).length;
    return { ok: endedOn === plan.target && failed.length === 0 && tinMoved === ownWns.length,
      target: plan.target, moved: moved.filter(wn => arrived.has(wn)), failed, tinMoved, endedOn };
  } finally {
    // 合成マウスで動かしたカーソルを、ボタンを押したときの位置へ戻す
    try { if (cursor) ax.warpCursor(cursor.x, cursor.y); } catch {}
  }
}

module.exports = {
  planCarry, groupCarry, workspaceDesktops, visibleSpace, windowsOnTinSpace, pressDesktop, grabCandidates, carryToSpace,
  carryViaMissionControl, chooseMcGrab, chooseMcGroupGrab, planMcHide, mcClusters, mcIconPoint,
  pickMcDisplay, mcTitleKey, MAC_TERMINAL_APPS, REASON_TEXT,
};
