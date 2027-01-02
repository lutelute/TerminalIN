'use strict';
// 窓の題名から、タブやカードに出す名前を作る。
// Terminal の題名は「フォルダ — ✳ 仕事の名前 — コマンド — 桁×行」の形。ホームで起動した端末は先頭が
// どれも同じ利用者名になり、幅の狭いタブでは全部同じ文字になって見分けられなかった。
// 状態の記号 (✳ ◐ など) は色つきの印で出しているので、名前からは外す。
const GLYPHS = /^[\s✳✶✻✴✽✢✦◐◑◒◓◴◵◶◷⠀-⣿]+/;

function tabName(title, home) {
  const raw = String(title || '');
  const segs = raw.split(' — ').map(s => s.replace(GLYPHS, '').trim()).filter(Boolean);
  if (home && segs.length > 1 && segs[0] === home) segs.shift();
  return segs.join(' — ') || raw;
}
module.exports = { tabName };
