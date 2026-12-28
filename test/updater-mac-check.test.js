// test/updater-mac-check.test.js — 更新の確認の流れ (electron と GitHub は偽物、ダウンロードは手元のサーバー)
//
// 「あとで」で通知を閉じたあと、設定の「更新を確認」が「確認中…」のまま止まり、
// TiN を起動し直すまで更新を入れられなかった (v1.16.0)。同じことを繰り返さないための試験。

const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const fs = require('fs');
const http = require('http');
const https = require('https');
const Module = require('module');
const os = require('os');
const path = require('path');
const { initMacAutoUpdate } = require('../lib/updater-mac');

const macOnly = { skip: process.platform !== 'darwin' ? 'macOS 専用' : false };
const ZIP = Buffer.from('new version');

// v9.9.9 が公開されている状態で TiN 1.0.0 の更新係を動かす
async function start(t, { withMacZip = true } = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'tin-upd-check-'));
  let downloads = 0;
  const server = http.createServer((_req, res) => {
    downloads++;
    res.writeHead(200, { 'content-length': ZIP.length });
    res.end(ZIP);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(userData, { recursive: true, force: true }); });

  const release = {
    tag_name: 'v9.9.9',
    assets: withMacZip ? [{
      name: 'TiN-9.9.9-arm64-mac.zip',
      browser_download_url: `http://127.0.0.1:${server.address().port}/TiN-9.9.9-arm64-mac.zip`,
      size: ZIP.length,
      digest: 'sha256:' + crypto.createHash('sha256').update(ZIP).digest('hex'),
    }] : [],
  };
  t.mock.method(https, 'request', (_opts, cb) => {
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.destroy = () => {};
    req.end = () => setImmediate(() => {
      const res = new EventEmitter();
      res.statusCode = 200;
      cb(res);
      res.emit('data', JSON.stringify(release));
      res.emit('end');
    });
    return req;
  });
  t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

  const sent = [];
  const handlers = {};
  const electron = {
    app: { isPackaged: true, getPath: () => userData, getVersion: () => '1.0.0', on() {} },
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
  };
  const load = Module._load;
  t.mock.method(Module, '_load', function (id, ...rest) {
    return id === 'electron' ? electron : load.call(this, id, ...rest);
  });
  initMacAutoUpdate(() => ({ isDestroyed: () => false, webContents: { send: (_ch, s) => sent.push(s) } }));

  // 状態 state が届くまで待ち、そこまでに届いた状態の名前を返す
  const until = async (state) => {
    for (let i = 0; i < 20000 && !sent.some((s) => s.state === state); i++) await new Promise(setImmediate);
    const got = sent.splice(0);
    assert.ok(got.some((s) => s.state === state), `「${state}」が届かない: ${JSON.stringify(got)}`);
    return got;
  };
  const settle = async () => { for (let i = 0; i < 200; i++) await new Promise(setImmediate); };
  return { sent, until, settle, userData, downloads: () => downloads, press: () => handlers['update-check-now'](), tick: (ms) => t.mock.timers.tick(ms) };
}

test('更新の確認: 通知を閉じたあと「更新を確認」を押すと、落とし直さずに通知が出直す', macOnly, async (t) => {
  const u = await start(t);
  u.tick(8000);   // 起動直後の確認
  await u.until('downloaded');
  await u.settle();

  u.press();
  assert.deepStrictEqual(await u.until('downloaded'), [{ state: 'downloaded', version: '9.9.9' }]);
  assert.strictEqual(u.downloads(), 1);
});

test('更新の確認: 6 時間ごとの確認では、閉じた通知を出し直さない', macOnly, async (t) => {
  const u = await start(t);
  u.tick(8000);
  await u.until('downloaded');
  await u.settle();

  u.tick(6 * 60 * 60 * 1000);
  await u.settle();
  assert.deepStrictEqual(u.sent, []);
});

test('更新の確認: 落とした zip が消えていたら、落とし直す', macOnly, async (t) => {
  const u = await start(t);
  u.press();
  await u.until('downloaded');
  await u.settle();

  fs.rmSync(path.join(u.userData, 'updates'), { recursive: true });
  u.press();
  await u.until('downloaded');
  assert.strictEqual(u.downloads(), 2);
});

test('更新の確認: mac 版がまだ無い Release なら、「確認中…」のままにしない', macOnly, async (t) => {
  const u = await start(t, { withMacZip: false });
  u.press();
  const got = await u.until('error');
  assert.match(got.at(-1).message, /v9\.9\.9 の mac 版がまだ公開されていません/);
});
