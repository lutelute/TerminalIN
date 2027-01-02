<p align="center">
  <img src="assets/banner.png" alt="TiN — TerminalIN: Workspace Manager for macOS" width="100%">
</p>

<p align="center">
  <b>macOS &amp; Windows 向け Groupy スタイルのウィンドウコンテナ。</b><br>
  Terminal・Finder・Word・Excel・Chrome など任意のアプリを 1 つのタブ付きウィンドウにまとめて管理し、デスクトップ間を一体で移動できます。
</p>

<p align="center">
  <img src="assets/logo-apple.svg" height="18" alt="macOS">&nbsp; <b>macOS</b> (Apple Silicon)
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <img src="assets/logo-windows.svg" height="16" alt="Windows">&nbsp; <b>Windows</b> 10 / 11 (x64 · arm64)
</p>

<p align="center">
  <a href="https://github.com/lutelute/TerminalIN/releases/latest"><img src="https://img.shields.io/github/v/release/lutelute/TerminalIN?style=flat-square&color=8b7bf0&label=release" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/macOS-15%2B-000000?style=flat-square&logo=apple&logoColor=white" alt="Platform: macOS 15+">
  <img src="https://img.shields.io/badge/Windows-10%2F11-0078D4?style=flat-square&logo=windows&logoColor=white" alt="Platform: Windows 10/11">
  <img src="https://img.shields.io/badge/Electron-41-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 41">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/lutelute/TerminalIN?style=flat-square&color=4c9a8e" alt="License: MIT"></a>
  <a href="https://github.com/lutelute/TerminalIN/releases"><img src="https://img.shields.io/github/downloads/lutelute/TerminalIN/total?style=flat-square&color=44cc11&label=downloads" alt="Total downloads"></a>
</p>

<p align="center">
  <img src="assets/demo.gif" alt="TiN デモ — 整列・状態色・スロット並べ替え" width="100%">
</p>

---

## 概要

TiN は「複数のアプリを 1 つのウィンドウに収める」ためのツールです。

- **タブバー** — snapped アプリがタブとして並ぶ。クリックで切り替え
- **白／黒テーマ** — Crystalline UI をヘッダーまたは設定から即時切り替え
- **コマンドパレット** — `⌘K` / `Ctrl+K` でウィンドウ移動・レイアウト操作を横断検索
- **グリッド** — 複数アプリを同時に並べて表示（1×2、2×2、カスタムサイズなど）
- **一体移動** — TiN をドラッグするだけで snapped アプリが全部ついてくる（50ms 以内）
- **任意アプリ対応** — Terminal・Finder だけでなく Word・Excel・Chrome・VSCode など macOS の全アプリを Snap 可能
- **デスクトップ移動** — TiN と内蔵端末、スナップ済みのアプリをまとめて移動。macOS では新しいデスクトップも作成可能

---

## レイアウト

<p align="center">
  <img src="assets/demo-features.gif" alt="幅調整・リサイズで分割維持・グリッド変更・Retile" width="100%">
</p>

幅調整（✏ で分割比率をドラッグ）、ウィンドウのリサイズ（分割比率を維持）、グリッドサイズ変更（2×2 ⇄ 1×4 など）、Retile（↺ で再配置）に対応しています。

## タブで全画面切り替え（View モード）

<p align="center">
  <img src="assets/demo-view-tabs.gif" alt="View モードでタブをクリックして全画面表示を切り替え" width="100%">
</p>

⊟ で View モードにすると、snapped した各アプリがタブになり、クリックするだけで全画面表示を瞬時に切り替えられます。グリッド表示 ⇄ タブ表示の切り替えもワンタップです。

## デスクトップをまたいで移動

<p align="center">
  <img src="assets/demo-space-move.gif" alt="上部バーの ‹ › で左右のデスクトップへ、中央の番号で行き先を選び、＋ で新しいデスクトップへまとめて移動" width="100%">
</p>

上部バーの右側にある **‹ デスクトップ N/M › ＋** を押すと、TiN とつないだアプリがまとめて移動します。**‹ ›** は左右のデスクトップ、中央の番号は行き先の選択、**＋** は新しいデスクトップです。別のデスクトップに残ったアプリは、番号のメニューの「ここに集めて整列」で呼び戻せます。移動が終わるまで、マウスとキーボードは操作しないでください。

## ターミナルの状態表示

<p align="center">
  <img src="assets/demo-terminals.gif" alt="縦長ターミナルを横一列に整理し状態を色で表示" width="100%">
</p>

縦長のターミナルを横一列に並べ、状態を色で表示します（処理中 / 裏で処理中 / 入力待ち / 許可待ち）。ヘッダーの集計と合わせて、どれに対応すべきか分かります。

---

## インストール

### 対応プラットフォーム

- **macOS** 15 (Sequoia) 以降 — Apple Silicon / Intel
- **Windows** 10 / 11 — x64 / arm64

### ダウンロード

最新版は [Releases](https://github.com/lutelute/TerminalIN/releases/latest) から。

<table>
<tr>
<td align="center" width="50%">
<a href="https://github.com/lutelute/TerminalIN/releases/latest"><img src="https://img.shields.io/badge/macOS-Apple_Silicon-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS"></a>
</td>
<td align="center" width="50%">
<a href="https://github.com/lutelute/TerminalIN/releases/latest"><img src="https://img.shields.io/badge/Windows-x64_／_arm64-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows"></a>
</td>
</tr>
<tr>
<td valign="top">macOS 15 (Sequoia) 以降。<code>*-arm64-mac.zip</code> を解凍して <code>TiN.app</code> を <code>/Applications</code> へ。</td>
<td valign="top">Windows 10 / 11。<code>TiN-Setup-*.exe</code>（インストーラ）または <code>*-win.zip</code>（ポータブル）。</td>
</tr>
</table>

インストール後の補足:

- macOS は初回起動時に Accessibility 権限（システム設定 > プライバシーとセキュリティ > アクセシビリティ）を許可してください。
- Windows は未署名のため、SmartScreen が出たら「詳細情報」→「実行」を選びます。

### 必要環境（ソースからビルドする場合）

- Node.js 20 以上
- macOS: Xcode Command Line Tools（`xcode-select --install`）— native addon (ax-helper) のビルドに必要
- Windows: **コンパイラ不要**。ウィンドウ操作は koffi (FFI)、内蔵端末は node-pty で、どちらも prebuilt を同梱します（Visual Studio / node-gyp は不要）

### ソースからビルド & インストール

```bash
git clone https://github.com/lutelute/TerminalIN
cd TerminalIN
npm install
# macOS:
npm run dist             # native addon のビルド + dist/ に TiN.app を生成
bash scripts/install.sh  # /Applications/TiN.app に配置・署名・起動まで自動
# Windows (コンパイル不要):
npm run dist:win         # dist/ に NSIS インストーラ(.exe) / zip を生成 (x64 / arm64)
```

`install.sh` は以下を自動で行います:
1. 旧 TiN の終了と削除（`rm -rf` — asar の残骸を残さないため）
2. `/Applications/TiN.app` への配置
3. ローカル署名（ad-hoc codesign — Accessibility 権限が再ビルド後も維持されます）
4. 起動

> ビルド済みバイナリは [Releases](https://github.com/lutelute/TerminalIN/releases) から入手できます（macOS は ad-hoc 署名、Windows は未署名）。

### アップデート

**アプリ内の自動アップデート**

TiN は起動 8 秒後と 6 時間ごとに GitHub Releases を確認し、新版があればバックグラウンドで
ダウンロードします。手動で確かめるときは **設定（`⌘,`）→ バージョン情報 →「更新を確認」**。

適用のタイミングは OS で異なります。

| | 検出・ダウンロード | 適用 |
|---|---|---|
| macOS | GitHub Releases API から mac zip | 右下の通知で**「今すぐ再起動」を押したときだけ**、起動中の `.app`（通常は `/Applications/TiN.app`）を差し替える（`ditto` + quarantine 除去。署名不要） |
| Windows | electron-updater（`latest.yml`） | ダウンロード完了後、**アプリの終了時に自動で**インストール（「今すぐ再起動」も選べる） |

mac で「あとで」を選ぶと今回は適用されませんが、次回起動時にまた提示されます。
アプリ本体を丸ごと差し替える操作なので、mac は明示的に押したときだけ実行します。

**ソースから更新（開発者向け）**

```bash
cd TerminalIN
git pull
npm install              # 依存が変わっていなければスキップ可
npm run dist && bash scripts/install.sh   # macOS
```

snap 状態・ワークスペース設定は `~/Library/Application Support/TiN/` に保存されるため、再インストールしても引き継がれます。

### アンインストール

```bash
osascript -e 'tell application "TiN" to quit'
rm -rf /Applications/TiN.app
rm -rf ~/Library/Application\ Support/TiN   # 設定・ワークスペースも消す場合
```

### 開発モード

```bash
npm run dev              # DevTools 付きで起動
```

---

## 動作確認状況

macOS（作者環境）と Windows 11 arm64（Parallels 実機）では動作を確認しています。それ以外の環境はまだ確認できていないので、動作報告を募集しています。

| 環境 | 状況 |
|------|------|
| Apple Silicon (M1〜M4) + macOS 26 | 確認済み（作者環境） |
| Apple Silicon + macOS 15 (Sequoia) | 未確認 |
| Intel Mac | 未確認（ビルドターゲットが arm64 のみのため `package.json` の調整が必要かも） |
| Windows 11 arm64 | 確認済み（実機: 起動・**透明グリッド**・外部ウィンドウ snap / リサイズ・内蔵端末・AI 自動 snap・DPI 200%） |
| Windows 10 / 11 x64 | CI ビルドのみ・実機未確認 |
| Windows の外部ウィンドウ snap | 確認済み（透明グリッドにスロット越しで実ウィンドウが見える・DPI 追従） |
| Windows の仮想デスクトップ移動 | `VirtualDesktopAccessor.dll` を置けば有効（best-effort・opt-in） |
| iTerm2 / Warp / Alacritty の snap | 部分的に確認 |
| マルチディスプレイ構成 | 2 枚まで確認（ワークスペースのディスプレイ移動: Ctrl/Cmd+Shift+M） |
| Claude Code 状態検出（hooks） | 作者のワークフローでのみ確認 |

**「動いた」報告だけでも大歓迎です。** [Discussions](https://github.com/lutelute/TerminalIN/discussions) か [Issue](https://github.com/lutelute/TerminalIN/issues) に環境（macOS バージョン・チップ・ディスプレイ構成）を添えて一言ください。

## フィードバック・バグ報告

[GitHub Issues](https://github.com/lutelute/TerminalIN/issues) へお願いします。テンプレートを用意しています。

バグ報告に含めてほしい情報:

- **環境**: macOS バージョン / チップ (Apple Silicon or Intel) / ディスプレイ構成
- **再現手順**: 何をしたらどうなったか
- **ログ**: 開発モード (`npx electron . --dev > /tmp/tin-dev.log 2>&1`) で再現させた場合の `/tmp/tin-dev.log`、または Console.app の TiN のクラッシュログ
- **スクリーンショット**: UI 系の問題は画面があると一気に解決が早くなります

機能要望・アイデアも Issue で歓迎します（`enhancement` ラベル）。

---

## 仮想デスクトップの準備

### macOS

「システム設定 → プライバシーとセキュリティ → アクセシビリティ」で TiN を許可してください。
TiN は Mission Control を操作します。yabai のインストールや SIP の設定変更は不要です。

同名の窓など、Mission Control で識別できない窓はタイトルバーをつかんで移します。
この操作には「システム設定 → キーボード → キーボードショートカット → Mission Control」で
左右の操作スペースへの移動を有効にしてください。

### Windows の仮想デスクトップ（任意）

Windows では仮想デスクトップ間の一括移動（‹ デスクトップ ›）は **opt-in** です。外部ウィンドウのデスクトップ移動には
非公開 API が必要なため、それを安定ラップした第三者 DLL [VirtualDesktopAccessor.dll](https://github.com/Ciantic/VirtualDesktopAccessor)
を次のいずれかに置くと有効になります（DLL は同梱していません）:

- 環境変数 `TIN_VDA_DLL` に DLL のフルパスを指定
- `%APPDATA%\TiN\VirtualDesktopAccessor.dll` に配置
- `TiN.exe` と同じフォルダに配置

DLL をロードできると Space ボタン（‹ デスクトップ ›）が自動表示され、TiN・組み込み端末・スナップ済み外部ウィンドウを
まとめて別デスクトップへ移動できます。DLL が無い／その Windows ビルドで動かない場合は自動的に無効化され、
Space ボタンは表示されません（他の機能はすべて使えます）。

> 注: VirtualDesktopAccessor.dll は Windows のビルドに依存するため、Windows Update で動かなくなる可能性があります。

---

## 基本操作

### ヘッダーバー（上部 36px）

```
▦  ワークスペース名  │ タブ1  タブ2  タブ3 │ +  Fill  3×2  Edit  Retile │ ⌘K  Theme  View
```

| 操作 | 機能 |
|--------|------|
| **左端のGridアイコン** | Workspace Inspectorを開く／閉じる |
| **Viewアイコン** | グリッドモード ⇔ タブモード 切り替え |
| **タブ** | snapped アプリのタブ。クリックでそのアプリを前面化 |
| **×** | タブの × でそのアプリを unsnap |
| **＋ 端末** | 新しい組み込み PTY ターミナルを追加 |
| **‹ デスクトップ N/M ›** | 矢印で左右へ移動。中央の番号で移動先を選択 |
| **デスクトップ右の ＋** | macOS で新しいデスクトップを追加してワークスペースごと移動 |
| **3×2** | グリッドサイズを変更（クリックでメニュー、スクロールで順送り） |
| **Edit** | グリッド分割比率を手動調整（ドラッグで各セルのサイズ変更） |
| **Retile** | 全 snapped アプリを現在の Space に集めてグリッドに再配置 |
| **⌘K / Ctrl+K** | コマンドパレット。Flip、Space移動、テーマ、設定、各ウィンドウへの移動を検索 |
| **Theme** | Black / Whiteテーマを即時切り替え（設定にも同じ項目あり） |

---

## ウィンドウのスナップ

### 手順

1. 左端の **Gridアイコン** をクリックしてWorkspace Inspectorを開く
2. **Terminal / Finder / Apps / TiN** タブから目的のウィンドウを探す
3. **Snap** ボタンをクリック → スロットピッカーが開く
4. 配置したいグリッドのスロットをクリック → TiN のグリッドに配置される

### 対応アプリカテゴリ

| タブ | 対象 |
|------|------|
| **Terminal** | Terminal.app・iTerm2・Alacritty・Warp など |
| **Finder** | Finder のウィンドウ |
| **Apps** | Word・Excel・PowerPoint・Chrome・Firefox・VSCode・Obsidian など macOS の全アプリ |
| **TiN** | 別の TiN ワークスペース |

> アプリが一覧に表示されない場合は、そのアプリのウィンドウが開いているか確認してください。
> 最小化されたウィンドウや別の Space に隠れているウィンドウは表示されないことがあります。

### スナップ中の動作

- 全デスクトップへの表示（sticky）は設定で切り替え可能。初期設定はオフ
- TiN をドラッグすると snapped ウィンドウが **50ms 以内**に追従
- TiN をデスクトップ間移動すると snapped ウィンドウも新しいデスクトップに揃う

### スナップ解除

- タブの **×** ボタンをクリック
- ドロワー GRID セクションの **Release** ボタンをクリック
- 解除されたウィンドウは元の位置・サイズに戻り、sticky も解除される

---

## 表示モード

### グリッドモード（デフォルト ⊞）

複数の snapped アプリを同時に並べて表示します。

- **1×2**: 2 つのウィンドウを上下に並べる
- **2×1**: 2 つのウィンドウを左右に並べる
- **2×2**: 4 つのウィンドウを 2 列 2 行に並べる
- **カスタム**: 最大 20×20 まで自由に指定可能

グリッドサイズは **サイズボタン**（`3×2` 等）のクリックでメニューが開きます。メニュー内のカスタム入力欄に列数・行数を入力するとリアルタイムでプレビューが更新され、OK で確定されます。

### タブモード（⊡）

タブをクリックすると、そのアプリだけが全画面表示され、他のアプリはバックグラウンドに退避します。ブラウザのタブのような感覚で複数アプリを切り替えられます。

**グリッド ⇔ タブ** の切り替えは **⊞ / ⊡** ボタンで行います。

---

## グリッドサイズのカスタマイズ

ヘッダーのサイズボタン（`3×2` 等）をクリックするとポップアップが開きます。

- **プリセット**: 1×2、2×1、1×3、3×1、2×2、2×3、3×2、3×3
- **カスタム入力**: 列数・行数を直接入力（最大 20×20）。入力中にプレビュー SVG がリアルタイム更新
- **スクロール**: サイズボタン上でマウスホイールを回してプリセットを順送り

---

## デスクトップ間の移動

上部バーの **‹ ›** で左右へ、**デスクトップ N/M** で行き先を選んで移動します。
このワークスペースの内蔵端末とスナップ済みの窓が対象です。端末のセッションはそのまま続きます。

- **macOS で行き先がないとき**は、番号の右にある **＋** でデスクトップを追加して移動できます。番号と総数は TiN があるディスプレイの通常デスクトップだけを数えます。フルスクリーンのアプリは飛ばします。
- **キーボードで選ぶとき**は、番号のメニューで ↑ ↓ と Enter を使えます。Esc で閉じます。`⌘K` / `Ctrl+K` から「デスクトップ」でも検索できます。
- **macOS で外部端末をまとめるとき**は、Mission Control に同じアプリの窓がグループ表示され、対象を区別できる場合にまとめてドラッグします。他の窓を一時的に最小化してから元に戻すことがあります。まとめられない窓は個別に移すため、画面が何度か切り替わります。上部バーの移動表示が消えるまでマウスやキーボードの操作をお待ちください。
- **TiN だけを手動で移動したとき**も、macOS では Mission Control を閉じてから端末を呼び寄せます。残った窓は、番号のメニューにある **ここに集めて整列** で再試行できます。

---

## PTY ターミナル（組み込みターミナル）

TiN はグリッド内に Electron 組み込みの PTY ターミナルを持てます。外部アプリと異なり TiN ウィンドウ内に埋め込まれるため、ワークスペースと一緒にデスクトップ間を移動できます。

- **+** ボタンで新しい PTY ターミナルを追加
- タブの **×** で削除
- ドロワーの **CONSOLE** セクションで展開して直接操作可能

---

## ドロワーパネル

左端のGridアイコンで開くWorkspace Inspectorは、状態サマリーと各管理セクションで構成されています。

### GRID セクション

- 現在スナップ済みのウィンドウ一覧（スロット番号・タイトル）
- **Release** ボタンで個別解除
- **Release All** ボタンで一括解除
- スロットドット — ドラッグ & ドロップでスロット順序を入れ替え

### AVAILABLE セクション

- **Terminal / Finder / Apps / TiN** の 4 タブでウィンドウを分類
- 検索ボックスでリアルタイムフィルタ
- **Snap** ボタンをクリック → スロットピッカーで配置先を選択

---

## ワークスペース管理

TiN は複数のワークスペース（TiN ウィンドウ）を持てます。各ワークスペースは独立した snapped アプリのセットを管理します。

- ワークスペース名をクリックして編集（Enter で確定、Escape でキャンセル）
- 再起動後も snap 状態・グリッドサイズ・ウィンドウサイズが自動復元
- ワークスペースごとにアクセントカラーを設定可能

---

## アーキテクチャ

```
TiN.app (Electron)
├── main.js              — メインプロセス
│   ├── workspace 管理・IPC ハンドラ
│   ├── pollFn (4 秒ごとにウィンドウ状態を更新)
│   └── snap / unsnap / retile / Space 移動ロジック
├── workspace.html       — レンダラー (Groupy UI)
│   ├── タブバー（snapped アプリのタブ）
│   ├── ドロワーパネル（Terminal / Finder / Apps / TiN）
│   └── グリッドオーバーレイ（透明・外部アプリが透けて見える）
├── native/ax-helper.mm  — macOS バックエンド (N-API native addon)
│   ├── AXUIElement 操作（位置・サイズ・raise）
│   ├── CGS API（Space 情報・sticky）
│   └── CGWindowList（layer==0 の全アプリウィンドウを列挙）
└── win-helper.js        — Windows バックエンド (koffi FFI・ビルド不要)
    ├── EnumWindows / SetWindowPos（DWM 不可視縁を補正・DPI 変換）
    ├── BringWindowToTop + AttachThreadInput（raise）
    └── 仮想デスクトップ: VirtualDesktopAccessor.dll があれば有効 (opt-in)
```

両 OS のバックエンドは**同じ API 名・戻り値スキーマ**を持つため、main.js は OS を意識せず同一コードパスで動きます（macOS = ax_helper.node / Windows = win-helper.js)。**daemon バイナリなし** — ウィンドウ操作はすべて TiN 本体プロセス内で実行します（macOS は CDHash 変動による TCC 権限消失問題も回避）。

---

## 統合プロトコル

外部ツールとの連携用に状態ファイルと URL スキームを公開しています。

**状態ファイル** (`~/Library/Application Support/TiN/`):
- `info.json` — TiN バージョン・capabilities
- `snapped.json` — 現在 snapped 中のウィンドウ一覧（AtelierX 等との連携用）

**URL スキーム:**
```
tin://raise?app=Terminal&windowNumber=145
tin://workspace/focus
tin://terminal/new?cwd=/path/to/dir
```

**ワークスペースメモの Obsidian / Markdown エクスポート:**

各ワークスペースにはドロワーの MEMO セクションでメモ（プロジェクト内容・TODO）を残せます。
メモ + snap 中ウィンドウの一覧は Markdown としてエクスポートできます（要: Orchestration API ON）。

```bash
node scripts/export-memo-obsidian.mjs                      # stdout に出力
node scripts/export-memo-obsidian.mjs ~/Obsidian/TiN.md    # ファイルに日時見出し付きで追記
node scripts/export-memo-obsidian.mjs --daily ~/Obsidian/daily   # daily/YYYY-MM-DD.md に追記
```

cron で定期実行すれば「いつ・どのプロジェクトで・何を開いていたか」の自動作業記録になります。

---

## トラブルシューティング

### Snap ボタンが見つからない

☰ をクリックしてドロワーを開いてください。Terminal・Finder・Apps の各タブにウィンドウが一覧表示されます。

### Apps タブに目的のアプリが表示されない

- アプリのウィンドウが画面上に表示されているか確認してください（最小化・別 Space は検出されません）
- ウィンドウサイズが 50×50px 以下の場合は除外されます

### ウィンドウが Grid に配置されない

- グリッドサイズ（`3×2` 等）の空きスロットがあるか確認
- Retile（↺）ボタンをクリックして強制再配置

### Space 移動で snapped アプリが残る

- macOS では最小化した窓を戻し、[仮想デスクトップの準備](#仮想デスクトップの準備)にある権限とショートカットを確認してください。
- 移動先で **デスクトップ N/M → ここに集めて整列** を選ぶと、同じディスプレイの別のデスクトップに残った窓を呼び寄せます。

### グリッドサイズがズレている・スロット数がおかしい

- ↺（Retile）で強制再配置
- TiN を再起動（snap 状態は自動復元されます）

### タブ名が消える・認識がおかしい

- ↺（Retile）で強制同期
- TiN を再起動

### Terminal.app のウィンドウサイズが戻らない

macOS の Terminal.app は AX での拡大方向のリサイズが失敗する既知のバグがあります。unsnap 後に手動でサイズを調整してください。

---

## 支援

TiN は個人が開発している無料・オープンソースのソフトウェアです。開発を応援していただける場合は、以下からサポートできます。

<p align="center">
<a href="https://ko-fi.com/lutelute"><img src="https://img.shields.io/badge/Ko--fi_で支援する-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white" alt="Support me on Ko-fi"></a>
</p>

いただいた支援は、開発時間の確保とコード署名証明書の取得（macOS の公証・Windows の署名で初回起動の警告を消すため）に充てさせていただきます。

---

## ライセンス

[MIT](LICENSE) © lutelute
