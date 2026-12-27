// auto-snap.js — Claude Code CLI によるターミナル自動クラスタリング + snap
// API キー不要 — ユーザーの Claude サブスクをそのまま使用
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { execFile } = require('child_process');

const CONFIG_DIR = app.getPath('userData');
const CONFIG_FILE = path.join(CONFIG_DIR, 'auto-snap.yml');
const HISTORY_FILE = path.join(CONFIG_DIR, 'snap-history.jsonl');

// ── Config ──
function getDefaultConfig() {
  return `# TiN Auto-Snap Configuration
# ターミナルウィンドウを自動グループ化するための設定

# ユーザーコンテキスト — あなたの作業環境を説明すると精度が上がります
context: |
  # ここに自分の作業環境を記述してください。例:
  # Web サービスの開発と運用をしています。
  # サーバー管理、文書作成、開発のターミナルを分けたい。

# 手動ルール — 特定のパターンを強制的にグループ化
rules:
  # - name: "サーバー"
  #   match: ["ssh", "server-", "docker"]
  # - name: "開発"
  #   match: ["GitHub", "npm", "node"]

# グループ数の上限 (0 = AI に任せる)
max_groups: 0

# grid レイアウト (各 workspace のデフォルト)
default_grid:
  cols: 2
  rows: 2
`;
}

function ensureConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, getDefaultConfig(), 'utf-8');
  }
}

function loadConfig() {
  ensureConfig();
  const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
  const config = { context: '', rules: [], max_groups: 0, default_grid: { cols: 2, rows: 2 } };
  // context
  const ctxMatch = raw.match(/^context:\s*\|\n((?:\s+.*\n?)*)/m);
  if (ctxMatch) config.context = ctxMatch[1].replace(/^ {2}/gm, '').trim();
  // rules
  const rulesSection = raw.match(/^rules:\n((?:\s+.*\n?)*)/m);
  if (rulesSection) {
    const ruleBlocks = rulesSection[1].matchAll(/- name:\s*"([^"]*)"\n\s+match:\s*\[([^\]]*)\]/g);
    for (const m of ruleBlocks) {
      config.rules.push({
        name: m[1],
        match: m[2].split(',').map(s => s.trim().replace(/"/g, '')).filter(Boolean),
      });
    }
  }
  // max_groups
  const mgMatch = raw.match(/^max_groups:\s*(\d+)/m);
  if (mgMatch) config.max_groups = parseInt(mgMatch[1]);
  // default_grid
  const colsMatch = raw.match(/cols:\s*(\d+)/);
  const rowsMatch = raw.match(/rows:\s*(\d+)/);
  if (colsMatch) config.default_grid.cols = parseInt(colsMatch[1]);
  if (rowsMatch) config.default_grid.rows = parseInt(rowsMatch[1]);
  return config;
}

// ── History (学習データ) ──
function appendHistory(entry) {
  try {
    fs.appendFileSync(HISTORY_FILE, JSON.stringify(entry) + '\n', 'utf-8');
  } catch {}
}

function loadRecentHistory(maxEntries = 20) {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    const lines = fs.readFileSync(HISTORY_FILE, 'utf-8').trim().split('\n').filter(Boolean);
    return lines.slice(-maxEntries).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

// ── claude CLI の場所を OS 別に解決 ──
// TIN_CLAUDE_PATH で明示上書き可。Windows は npm グローバル(claude.cmd)が PATH に乗る前提で
// shell 経由解決。mac/Linux は $HOME/.local/bin/claude → PATH の順。
function resolveClaude() {
  const os = require('os');
  if (process.env.TIN_CLAUDE_PATH) {
    return { cmd: process.env.TIN_CLAUDE_PATH, shell: process.platform === 'win32' };
  }
  if (process.platform === 'win32') {
    // PATH 上の claude(.cmd) を cmd.exe 経由で解決。Node の spawn は .cmd に shell:true が必須。
    return { cmd: 'claude', shell: true };
  }
  const local = path.join(os.homedir(), '.local', 'bin', 'claude');
  try { fs.accessSync(local); return { cmd: local, shell: false }; } catch {}
  return { cmd: 'claude', shell: false }; // PATH fallback
}

// ── Claude CLI 呼び出し (クロスプラットフォーム) ──
// model: 'haiku'(既定・速い) | 'sonnet'(賢い)。timeoutMs で長文生成にも対応。
// プロンプトは stdin で渡す(`cat file | claude` のシェルパイプを廃し Windows でも動く)。
// timeoutMs: 実測で 10 窓の色判定に 20 秒かかる (2026-09-05)。30 秒だと変動で
// 頻繁に SIGTERM に当たり「AI 色判定が効かない」ように見えるため余裕を持たせる。
function callClaude(prompt, model = 'haiku', timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const os = require('os');
    const safeModel = /^[a-z0-9.\-]+$/i.test(model) ? model : 'haiku';  // 引数注入防止
    const { cmd, shell } = resolveClaude();
    const child = require('child_process').spawn(cmd, ['-p', '--model', safeModel], {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: os.tmpdir(),
      timeout: timeoutMs,
      env: { ...process.env },
      shell,
      windowsHide: true,
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('close', (code, signal) => {
      // spawn の timeout は SIGTERM を撃つ → code=null。「exit code null」では原因が
      // 分からないので、タイムアウトだと分かる文言にして UI に出す。
      if (signal) return reject(new Error(`claude CLI が ${Math.round(timeoutMs / 1000)} 秒以内に応答せず中断 (${signal})`));
      if (code !== 0) return reject(new Error(stderr.trim() || `exit code ${code}`));
      resolve(stdout.trim());
    });
    child.on('error', (e) => reject(e));
    // プロンプトを stdin に書き込む(一時ファイル + cat 不要)。
    try { child.stdin.write(prompt); child.stdin.end(); } catch (e) { reject(e); }
  });
}

// ── LLM Clustering ──
async function clusterWindows(windows, config) {
  const history = loadRecentHistory();
  const historyText = history.length > 0
    ? '\n\n## 過去の snap 履歴 (学習データ)\n' + history.map(h =>
        `- グループ "${h.group}": ${(h.titles || []).join(', ')}`
      ).join('\n')
    : '';

  const rulesText = config.rules.length > 0
    ? '\n\n## ユーザー定義ルール\n' + config.rules.map(r =>
        `- "${r.name}": タイトルに ${r.match.map(m => `"${m}"`).join(' or ')} を含むものをグループ化`
      ).join('\n')
    : '';

  const windowList = windows.map((w, i) => `${i + 1}. [${w.app}] ${w.title}`).join('\n');

  const maxGroupsHint = config.max_groups > 0
    ? `グループ数は最大 ${config.max_groups} にしてください。`
    : 'グループ数は適切に判断してください (2-6 が目安)。';

  const prompt = `あなたはターミナルウィンドウの整理アシスタントです。
以下のターミナルウィンドウを、作業内容に基づいてグループ分けしてください。

## ユーザーコンテキスト
${config.context || '(未設定)'}
${rulesText}${historyText}

## 現在のターミナルウィンドウ
${windowList}

## ルール
- ${maxGroupsHint}
- 各グループに分かりやすい短い名前をつけてください (日本語OK)
- 1つのウィンドウは1つのグループにのみ所属
- 関連性が低いものは「その他」にまとめてOK

## 出力形式 (JSON のみ、説明不要)
\`\`\`json
{
  "groups": [
    { "name": "グループ名", "windows": [1, 3, 5] },
    { "name": "グループ名", "windows": [2, 4] }
  ]
}
\`\`\``;

  try {
    const text = await callClaude(prompt);
    console.log('[auto-snap] raw response:', text.substring(0, 500));
    // JSON を抽出 (複数パターン対応)
    let jsonStr = null;
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) jsonStr = fenced[1].trim();
    if (!jsonStr) {
      const braces = text.match(/\{[\s\S]*"groups"[\s\S]*\}/);
      if (braces) jsonStr = braces[0];
    }
    if (!jsonStr) return { error: 'AI の応答を解析できませんでした\n\n応答: ' + text.substring(0, 200) };

    const parsed = JSON.parse(jsonStr);
    if (!parsed.groups || !Array.isArray(parsed.groups)) return { error: '無効なグループ形式' };

    const result = parsed.groups.map(g => ({
      name: g.name,
      windows: (g.windows || []).map(idx => windows[idx - 1]).filter(Boolean),
    })).filter(g => g.windows.length > 0);

    return { groups: result };
  } catch (e) {
    return { error: `Claude CLI エラー: ${e.message}` };
  }
}

// ── Auto-snap 実行 ──
async function executeAutoSnap(availableWindows, createWorkspaceFn, snapFn) {
  const config = loadConfig();
  const result = await clusterWindows(availableWindows, config);

  if (result.error) return result;

  const created = [];
  for (const group of result.groups) {
    const ws = createWorkspaceFn(group.name);
    for (const w of group.windows) {
      await snapFn(ws, w);
    }
    appendHistory({
      timestamp: Date.now(),
      group: group.name,
      titles: group.windows.map(w => w.title),
    });
    created.push({ name: group.name, count: group.windows.length });
  }

  return { ok: true, created };
}

// ── AI 色判定: 各ウィンドウの用途を判定して色(hex)を割り当てる ──
// clusterWindows と同じ Claude CLI (haiku) を流用。API キー不要。
async function colorizeWindows(windows, config) {
  const windowList = windows.map((w, i) => `${i + 1}. [${w.app}] ${w.title}`).join('\n');
  const prompt = `あなたはターミナルの整理アシスタントです。
以下の各ターミナルウィンドウの「用途」を判定し、用途ごとに色(hex)を割り当ててください。
同じ用途のウィンドウは同じ色に、違う用途は違う色にします。

## ユーザーコンテキスト
${config.context || '(未設定)'}

## ウィンドウ
${windowList}

## ルール
- 鮮やかで視認性の高い色を使う (例: #3c78e6=青, #28b464=緑, #e6962c=橙, #c8503c=赤, #9650dc=紫, #1aa8a8=青緑)
- category は短い日本語名 (例: AI作業, ビルド, サーバー, 編集, git)

## 出力形式 (JSON のみ、説明不要)
\`\`\`json
{ "assignments": [ { "index": 1, "category": "AI作業", "color": "#9650dc" } ] }
\`\`\``;
  try {
    const text = await callClaude(prompt);
    let jsonStr = null;
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) jsonStr = fenced[1].trim();
    if (!jsonStr) { const br = text.match(/\{[\s\S]*"assignments"[\s\S]*\}/); if (br) jsonStr = br[0]; }
    if (!jsonStr) return { error: 'AI 応答を解析できませんでした' };
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed.assignments)) return { error: '無効な形式' };
    return { assignments: parsed.assignments };
  } catch (e) {
    return { error: `Claude CLI エラー: ${e.message}` };
  }
}

module.exports = { loadConfig, ensureConfig, clusterWindows, colorizeWindows, executeAutoSnap, appendHistory, loadRecentHistory, callClaude, CONFIG_FILE, HISTORY_FILE };
