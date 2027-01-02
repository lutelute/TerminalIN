'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readSessions, stateByTty, sessionsKey, BG_MAX_MS } = require('../lib/claude-sessions');

const NOW = 1_800_000_000_000;
const ses = (pid, status, extra = {}) => ({ pid, status, startedAt: 1, statusUpdatedAt: NOW - 1000, ...extra });
const one = (s) => stateByTty([s], [{ pid: s.pid, tty: 'ttys001' }], NOW).get('ttys001');

test('4 つの状態を色の種類に直す', () => {
  assert.equal(one(ses(1, 'busy')).state, 'busy');
  assert.equal(one(ses(1, 'idle')).state, 'input');
  assert.equal(one(ses(1, 'shell')).state, 'bg');
  assert.equal(one(ses(1, 'waiting')).state, 'perm');
});

test('待っている理由で言葉を変える', () => {
  assert.equal(one(ses(1, 'waiting', { waitingFor: 'permission prompt' })).label, '許可待ち');
  assert.equal(one(ses(1, 'waiting', { waitingFor: 'something else' })).label, '返事待ち');
});

test('裏の処理が長すぎるときは入力待ちに戻す', () => {
  assert.equal(one(ses(1, 'shell', { statusUpdatedAt: NOW - BG_MAX_MS })).state, 'bg');
  assert.equal(one(ses(1, 'shell', { statusUpdatedAt: NOW - BG_MAX_MS - 1 })).state, 'input');
});

test('知らない状態は答えない (従来の推測に任せる)', () => {
  assert.equal(one(ses(1, 'dreaming')), undefined);
  assert.equal(one(ses(1, undefined)), undefined);
});

test('動いていない pid のファイルは使わない', () => {
  assert.equal(stateByTty([ses(1, 'busy')], [{ pid: 2, tty: 'ttys001' }], NOW).size, 0);
});

test('同じ端末に 2 つあるときは先に始まった方 (ファイルの順に関係なく)', () => {
  const procs = [{ pid: 1, tty: 'ttys001' }, { pid: 2, tty: 'ttys001' }];
  const parent = ses(1, 'busy', { startedAt: 10 }), child = ses(2, 'idle', { startedAt: 20 });
  assert.equal(stateByTty([parent, child], procs, NOW).get('ttys001').state, 'busy');
  assert.equal(stateByTty([child, parent], procs, NOW).get('ttys001').state, 'busy');
});

test('変化の判定は状態だけを見る', () => {
  const a = [ses(1, 'busy'), ses(2, 'idle')];
  assert.equal(sessionsKey(a), sessionsKey([ses(2, 'idle', { name: 'x' }), ses(1, 'busy', { updatedAt: 5 })]));
  assert.notEqual(sessionsKey(a), sessionsKey([ses(1, 'idle'), ses(2, 'idle')]));
});

test('壊れたファイル・鍵のファイルは飛ばす。フォルダが無ければ空', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tin-ses-'));
  try {
    fs.writeFileSync(path.join(dir, '11.json'), JSON.stringify(ses(11, 'busy')));
    fs.writeFileSync(path.join(dir, '12.json'), '{"pid":12,"sta');
    fs.writeFileSync(path.join(dir, '11.abc.key'), JSON.stringify(ses(99, 'busy')));
    assert.deepEqual((await readSessions(dir)).map(s => s.pid), [11]);
    assert.deepEqual(await readSessions(path.join(dir, 'none')), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
