// lib/group-order.js のテスト
//
// 守りたいこと: TiN を押したあと端末を押したとき、端末を上げ直さない (上げるたびにカーソルが別の端末へ移る)。
// 上げるのは、他のアプリの窓に隠れた端末だけ。

const test = require('node:test');
const assert = require('node:assert');
const { planGroupOrder } = require('../lib/group-order');

const AREA = { x: 0, y: 0, width: 1200, height: 800 };
const W = (windowNumber, extra = {}) => ({ windowNumber, layer: 0, alpha: 1, x: 100, y: 100, width: 400, height: 300, ...extra });
const TIN = 900;
const plan = (zlist, snapped = [1, 2, 3], own = [TIN]) => planGroupOrder(zlist, { own, snapped, area: AREA });

test('TiN を押したあと端末 2 を押した: TiN をいちばん奥の端末の下へ入れるだけで、端末は 1 枚も上げない', () => {
  assert.deepStrictEqual(plan([W(2), W(TIN), W(1), W(3), W(50)]), { front: 2, anchor: 3, raise: [] });
});

test('40 枚でも上げ直さない', () => {
  const wns = Array.from({ length: 40 }, (_, i) => i + 1);
  const r = plan([W(7), W(TIN), ...wns.filter(n => n !== 7).map(n => W(n)), W(50)], wns);
  assert.deepStrictEqual(r, { front: 7, anchor: 40, raise: [] });
});

test('他のアプリの窓に隠れた端末だけを、奥から順に上げる', () => {
  assert.deepStrictEqual(plan([W(2), W(50), W(1), W(3), W(TIN)]), { front: 2, anchor: 2, raise: [3, 1] });
});

test('TiN に重ならない窓・端が掛かるだけの窓・浮いた窓・透明な窓・小さな窓は、隠しているとみなさない', () => {
  const noise = [W(50, { x: 2000 }), W(51, { x: 1190 }), W(52, { layer: 25 }), W(53, { alpha: 0 }), W(54, { width: 40 })];
  assert.deepStrictEqual(plan([W(2), ...noise, W(1), W(3), W(TIN)]), { front: 2, anchor: 3, raise: [] });
});

test('内蔵端末の窓は TiN の仲間として数える', () => {
  assert.deepStrictEqual(plan([W(2), W(TIN), W(901), W(1), W(3)], [1, 2, 3], [TIN, 901]), { front: 2, anchor: 3, raise: [] });
});

test('全部隠れているときは入れる先が無い (anchor 0) — 呼び手は今までの方法で上げる', () => {
  assert.deepStrictEqual(plan([W(50), W(1), W(2), W(3), W(TIN)]), { front: 1, anchor: 0, raise: [3, 2, 1] });
  assert.deepStrictEqual(plan([]), { front: 0, anchor: 0, raise: [] });
});
