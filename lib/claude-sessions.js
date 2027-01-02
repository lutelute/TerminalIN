'use strict';
// Claude Code が自分で書いている状態ファイル (~/.claude/sessions/<pid>.json) を読む。
//
// 端末の色分けは、画面の文字と hooks から状態を推測していた。Claude Code 2.1 系は
//   status: busy (処理中) / waiting (返事待ち、waitingFor に理由) / shell (裏で処理中) / idle (入力待ち)
// を状態が変わった瞬間に書くので、推測が要らない。Terminal に全タブの画面を聞く必要もなくなる。
//
// とくに shell は、返答は終わったが裏でコマンドが走っていて、終われば Claude が自分で再開する状態。
// 画面も hooks も「入力待ち」と区別できず、2027-01-02 の実測では黄色 13 枚のうち 12 枚がこれだった。
//
// 同じフォルダの *.key は読まない (セッション同士の通信の鍵)。
const fs = require('fs');
const path = require('path');

const SESSION_FILE_RE = /^\d+\.json$/;
// 裏の処理がこれより長く続くときは「入力待ち」に戻す。開発サーバーのように終わらないものを
// 裏で動かしたまま返事を待っている端末を、見落とさないため。
const BG_MAX_MS = 30 * 60 * 1000;

async function readSessions(dir) {
  let names;
  try { names = await fs.promises.readdir(dir); } catch { return []; }
  const read = async (f) => {
    try { return JSON.parse(await fs.promises.readFile(path.join(dir, f), 'utf8')); }
    catch { return null; }   // 書き込みの途中・直前に終わった。次の変化で読み直す
  };
  const all = await Promise.all(names.filter(f => SESSION_FILE_RE.test(f)).map(read));
  return all.filter(s => s && Number.isInteger(s.pid));
}

// 1 セッションの状態 → { state, label?, since }。知らない値は null (従来の推測に任せる)
function stateOf(s, now) {
  const since = Number(s.statusUpdatedAt) || 0;
  switch (s.status) {
    case 'busy': return { state: 'busy', since };
    case 'waiting':
      // 許可のほかに、選択肢の質問などもここに来る。どちらも Claude は止まっていて返事が要る
      return { state: 'perm', since, label: s.waitingFor === 'permission prompt' ? '許可待ち' : '返事待ち' };
    case 'shell': return { state: since && now - since > BG_MAX_MS ? 'input' : 'bg', since };
    case 'idle': return { state: 'input', since };
    default: return null;
  }
}

// procs: 端末に付いた claude のプロセス [{ pid, tty }]。ファイルの pid がここに無ければ使わない
// (終わったセッションの残り・pid の使い回しを避ける)。
// 同じ端末に 2 つあるとき (claude が子の claude を動かしている) は、人が見ている方 = 先に始まった方。
function stateByTty(sessions, procs, now = Date.now()) {
  const ttyOf = new Map(procs.map(p => [p.pid, p.tty]));
  const out = new Map(), started = new Map();
  for (const s of sessions) {
    const tty = ttyOf.get(s.pid);
    if (!tty) continue;
    const st = stateOf(s, now);
    const at = Number(s.startedAt) || 0;
    if (!st || (started.has(tty) && started.get(tty) <= at)) continue;
    started.set(tty, at);
    out.set(tty, st);
  }
  return out;
}

// 状態が変わったかを見るための短い文字列 (名前や時刻だけの書き換えでは変わらない)
function sessionsKey(sessions) {
  return sessions.map(s => `${s.pid}:${s.status}:${s.waitingFor || ''}`).sort().join(',');
}

module.exports = { readSessions, stateOf, stateByTty, sessionsKey, SESSION_FILE_RE, BG_MAX_MS };
