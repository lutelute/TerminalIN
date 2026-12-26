'use strict';

// VirtualDesktopAccessor はデスクトップ番号が 0 始まり。移動要求の戻り値ではなく
// 各 HWND の所属と、表示中のデスクトップを読み直して判定する。
async function moveWindowsWorkspace(ax, { ownWns, externals, direction, targetSpaceId }, sleep) {
  const spaces = ax.getSpacesList();
  const i = spaces.findIndex(s => s.isCurrent);
  const dest = targetSpaceId != null
    ? spaces.find(s => s.id === targetSpaceId)
    : spaces[i + Math.sign(direction)];
  if (i < 0 || !ownWns.length) return { ok: false, message: '現在のデスクトップを確認できませんでした' };
  if (!dest || dest.isCurrent) return { ok: false, message: '移動できるデスクトップがありません' };

  const target = dest.id;
  const ids = [...new Set([...ownWns, ...externals.map(e => e.wn)])];
  const locations = () => new Map(ax.getSpaceForWindows(ids).map(s => [s.wn, s.spaceId]));
  ax.moveWindowsToSpaceId(ids, target);
  let actual = locations();
  for (let n = 0; n < 15 && ids.some(id => actual.get(id) !== target); n++) {
    await sleep(50);
    actual = locations();
  }
  // 本体が残った場合は画面を切り替えない。再試行で残った窓も移せるようにする。
  if (actual.get(ownWns[0]) === target) ax.goToSpace(target);
  let endedOn;
  for (let n = 0; n < 25; n++) {
    endedOn = ax.getSpacesList().find(s => s.isCurrent)?.id;
    if (endedOn === target || actual.get(ownWns[0]) !== target) break;
    await sleep(50);
  }
  actual = locations();
  const tinMoved = ownWns.filter(wn => actual.get(wn) === target).length;
  const moved = [], failed = [];
  for (const e of externals) {
    if (actual.get(e.wn) === target) moved.push(e.wn);
    else failed.push({ wn: e.wn, title: e.title || e.app, reasonText: '移動先を確認できませんでした' });
  }
  const message = tinMoved !== ownWns.length ? 'TiN または内蔵端末を移動できませんでした'
    : endedOn !== target ? 'デスクトップを切り替えられませんでした' : '';
  return { ok: !failed.length && !message, target, endedOn, moved, failed, tinMoved, message };
}

module.exports = { moveWindowsWorkspace };
