'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { tabName } = require('../lib/tab-name');

test('ホームで起動した端末は利用者名を外し、仕事の名前を先頭にする', () => {
  assert.equal(tabName('taro — ◑ power-flow-up0102 — caffeinate ◂ claude', 'taro'), 'power-flow-up0102 — caffeinate ◂ claude');
  assert.equal(tabName('taro — -zsh — 80×24', 'taro'), '-zsh — 80×24');
});
test('ほかのフォルダの名前は残し、状態の記号だけ外す', () => {
  assert.equal(tabName('AtelierX — ✳ 画面の調整 — node ◂ claude', 'taro'), 'AtelierX — 画面の調整 — node ◂ claude');
  assert.equal(tabName('market — ⠏ 解析する', 'taro'), 'market — 解析する');
});
test('名前が利用者名だけのとき・空・記号だけのときは消さない', () => {
  assert.equal(tabName('taro', 'taro'), 'taro');
  assert.equal(tabName('', 'taro'), '');
  assert.equal(tabName('✳', 'taro'), '✳');
  assert.equal(tabName('taro2 — x', 'taro'), 'taro2 — x');
});
