'use strict';
// 端末と TiN の重ね順 [端末] > [TiN] > [他のアプリ] を、端末にできるだけ触らずに作るための判断 (mac)。
//
// 以前は端末を 1 枚ずつ AXRaise で全部上げ直していた。AXRaise は窓を上げるたびにキーボードの行き先を
// その窓へ移すので、端末が多いと (24 枚で 0.05〜0.6 秒) 打った文字が別の端末に入ったり、その間に押した
// 別の端末から最初の端末へ引き戻されたりした (2027-01-02 のユーザー報告)。
// 動かすのは TiN の 1 枚だけにし (いちばん奥の端末のすぐ下へ入れる)、端末を上げるのは、他のアプリの窓の
// 下に隠れているものだけにする。

const MIN_SIZE = 50;      // これより小さい窓は数えない (ほかの一覧と同じ)
const MIN_OVERLAP = 20;   // 端が少し掛かるだけの窓は「覆っている」とみなさない

function overlaps(w, area) {
  const dx = Math.min(w.x + w.width, area.x + area.width) - Math.max(w.x, area.x);
  const dy = Math.min(w.y + w.height, area.y + area.height) - Math.max(w.y, area.y);
  return dx > MIN_OVERLAP && dy > MIN_OVERLAP;
}

// zlist: 今見えている窓 (手前→奥) [{ windowNumber, layer, alpha, x, y, width, height }]
// own: TiN 本体と内蔵端末の窓番号 / snapped: 繋いだ端末の窓番号 / area: TiN の枠
// 戻り値:
//   front:  いちばん手前の端末 (0 = 無い)
//   anchor: 他のアプリに隠れていない端末のうち、いちばん奥の 1 枚。TiN はこのすぐ下へ入れる (0 = 無い)
//   raise:  他のアプリの窓より奥にある端末。上げる順 (奥→手前) に並べ、互いの重なりを保つ
function planGroupOrder(zlist, { own, snapped, area }) {
  const ownSet = new Set(own), snapSet = new Set(snapped);
  const shown = [], hidden = [];
  let foreign = false;
  for (const w of zlist || []) {
    if (snapSet.has(w.windowNumber)) { (foreign ? hidden : shown).push(w.windowNumber); continue; }
    if (foreign || ownSet.has(w.windowNumber)) continue;
    if (w.layer !== 0 || w.alpha === 0 || w.width <= MIN_SIZE || w.height <= MIN_SIZE) continue;
    if (overlaps(w, area)) foreign = true;
  }
  return { front: shown[0] || hidden[0] || 0, anchor: shown[shown.length - 1] || 0, raise: hidden.reverse() };
}

module.exports = { planGroupOrder };
