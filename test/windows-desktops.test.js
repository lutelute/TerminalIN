const { test } = require('node:test');
const assert = require('node:assert/strict');
const { moveWindowsWorkspace } = require('../lib/windows-desktops');

function desktops(stuck = [], noSwitch = false) {
  const positions = new Map([[10, 1], [11, 1], [12, 1], [13, 1]]);
  let current = 1;
  const ax = {
    getSpacesList: () => [0, 1, 2].map(id => ({ id, isCurrent: current === id })),
    moveWindowsToSpaceId(ids, target) {
      for (const id of ids) if (!stuck.includes(id)) positions.set(id, target);
      return ids.length;
    },
    getSpaceForWindows: ids => ids.map(wn => ({ wn, spaceId: positions.get(wn) })),
    goToSpace(id) { if (!noSwitch) current = id; },
  };
  const move = request => moveWindowsWorkspace(ax, { ownWns: [10, 11], externals: [{ wn: 12 }], ...request }, async () => {});
  return { move, positions };
}

test('Windows: ピッカーで ID 0 へ、矢印で右へ。本体・内蔵・外部だけが一緒に移る', async () => {
  const { positions, move } = desktops();
  const r = await move({ targetSpaceId: 0 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.endedOn, 0);
  assert.deepStrictEqual([...positions.values()], [0, 0, 0, 1]);
  assert.strictEqual((await move({ direction: -1 })).ok, false);
  assert.strictEqual((await move({ direction: 1 })).endedOn, 1);
  assert.deepStrictEqual([...positions.values()], [1, 1, 1, 1]);
});

test('Windows: DLL が成功を返しても、残った窓や切替失敗を見逃さない', async () => {
  const r = await desktops([12]).move({ direction: 1 });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.failed[0].wn, 12);
  assert.strictEqual((await desktops([10]).move({ direction: 1 })).endedOn, 1);
  assert.strictEqual((await desktops([], true).move({ direction: 1 })).ok, false);
});
