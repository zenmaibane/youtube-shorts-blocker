# YouTube Shorts グレーアウト拡張機能 仕様書

## 1. 概要

YouTube（www.youtube.com）を閲覧中、画面上に表示されるShorts動画のサムネイルを
**ほぼ真っ黒に近い状態まで暗く**し、**クリックできない状態**にするChrome拡張機能を作成する。

DOM要素そのものは削除・非表示（`display:none`等でのレイアウト破壊）にはせず、
見た目の上書きと操作の無効化のみで対応する。

## 2. 目的・背景

- Shorts動画を意図せず見てしまう・つい見てしまうことを防止したい。
- ただしYouTube側のレイアウト崩れやページ全体のエラーは避けたいため、DOM要素の削除は行わない。

## 3. 利用形態

- **配布は行わない。** Chromeウェブストアには公開しない。
- 開発者モードの「パッケージ化されていない拡張機能を読み込む」でローカル読み込みして使うことのみを想定する。
- 単一ユーザー・単一環境での利用を前提とし、多言語対応やオプション画面などの汎用化は不要。

## 4. スコープ

### 4.1 対象（今回実装する）

- YouTubeのトップページ（フィード）に表示されるShortsの棚（横スクロールのShorts特集枠）
- 通常の動画一覧グリッド内に混ざって表示されるShortsサムネイル
- 検索結果ページに表示されるShortsサムネイル・Shorts棚
- チャンネルページ・急上昇・登録チャンネルページなど、Shortsサムネイルが表示されうる全ての画面
- サイドバー（関連動画欄）に表示されるShortsサムネイル
- ページ読み込み後に無限スクロールやSPA遷移で追加されるShortsサムネイル（動的対応必須）

### 4.2 対象外（今回は実装しない）

- Shorts単体の再生ページ（`https://www.youtube.com/shorts/xxxxxxxxxxx`）へ直接アクセス・遷移した場合の制御
  → **今回は完全に対象外**。このURLパターンに対しては何もしない。
- 左サイドバーのナビゲーションメニュー内にある「Shorts」という項目（動画ではなく画面遷移用リンクのため）
  → **対象外**。誤ってメニューごと潰さないよう明示的に除外すること。
- 多言語対応、設定画面（オプションページ）、ON/OFF切り替えUI
- Chromeウェブストア公開に必要な諸々（審査用説明文、プライバシーポリシー等）

## 5. 機能要件

### 5.1 Shorts要素の検出

- Shorts判定の一次基準は **`href` に `/shorts/` を含む `<a>` タグ** であること。
  - YouTubeの内部コンポーネントのタグ名・クラス名は頻繁に変更されるため、
    クラス名だけに依存した判定は行わない。href属性ベースの判定を主軸とする。
- 検出したShorts用アンカーから、`closest()` 等でその動画1件分を表す
  親コンテナ（サムネイル+タイトル+チャンネル名などをまとめて含む要素）を特定し、
  **そのコンテナ単位** でグレーアウト処理を適用する（アンカー1つだけを暗くすると
  隣接するタイトル文字等が暗くならず不自然になるため）。
- 親コンテナ特定のロジックは以下のような優先順位で実装すること（YouTube側のタグ名は
  変更される可能性があるため、複数候補を試し、どれにも一致しなければ
  「一定階層分だけ親を辿る」フォールバックを用意する）。
  - 候補タグ例: `ytd-rich-item-renderer`, `ytd-video-renderer`,
    `ytd-grid-video-renderer`, `ytd-reel-item-renderer`,
    `ytd-compact-video-renderer`, `ytm-shorts-lockup-view-model-v2` など
  - 上記に一致しない場合は、アンカーから親方向に数階層（目安3〜6階層）遡り、
    「そのブロックのサイズがサムネイル1枚+テキストを内包する程度の大きさか」を
    簡易的な判定基準（要素の幅・高さ、あるいは子要素数）にして採用する。
- 既に処理済みのコンテナには目印（例: `data-shorts-blocked="true"` 属性、または
  専用CSSクラス）を付与し、二重処理を避けること。

### 5.2 見た目の処理（グレーアウト）

- 対象コンテナに対し、**ほぼ真っ黒に近い**見た目になるよう以下を適用する。
  - 例: `filter: grayscale(1) brightness(0.15);`
  - 加えて `background-color` や半透明の黒いオーバーレイ（擬似要素または追加div）を
    重ねてもよい。実装しやすい方法を選択してよいが、結果として
    「サムネイル画像の内容がほぼ判別できない暗さ」になっていること。
- バッジやアイコン、テキストなどの追加装飾は不要（今回は求めない）。シンプルに暗くするのみ。
- `transition` を軽くつけてもよいが必須ではない。

### 5.3 クリック無効化

- 対象コンテナ配下のクリック・タップによる遷移を無効化する。
  - CSSの `pointer-events: none;` を対象コンテナ（またはアンカー）に適用する。
  - 保険として、キャプチャフェーズで `click` イベントリスナーを追加し、
    Shorts対象と判定された要素上でのクリックは
    `preventDefault()` / `stopPropagation()` する処理も入れること
    （`pointer-events:none` が効かないケースやキーボード操作対策）。
- マウスオーバー時のカーソルは `cursor: default;`（クリック不可であることが分かる見た目）にする。

### 5.4 SPA・動的読み込みへの対応

YouTubeはSPA（ページ全体のリロードなしに画面遷移する）であり、かつ無限スクロールで
コンテンツが後から追加されるため、初回読み込み時の一度きりの処理では不十分である。
以下の両方の仕組みを組み合わせて、継続的に検出・処理を行うこと。

- **`MutationObserver`** で `document.body` 以下のDOM変化を監視し、
  追加されたノードの中にShorts用アンカー（`a[href*="/shorts/"]`）が含まれていれば
  都度処理する。
  - パフォーマンスのため、コールバックは軽くデバウンス/スロットルすること
    （例: `requestAnimationFrame` でまとめる、または短いタイマーでバッチ処理する）。
- **YouTubeのSPAナビゲーションイベント（`yt-navigate-finish`）** を
  `document` に対して `addEventListener` し、発火時にも全体を再スキャンする
  （ページ遷移直後はDOM構造が大きく変わるため）。
- 上記に加え、拡張機能のロード直後にも一度全体スキャンを実行すること。

## 6. 非機能要件

- Shorts以外の通常動画の表示・挙動には一切影響を与えないこと。
- グレーアウト・クリック無効化の処理はページの操作感（スクロール等）を
  カクつかせない程度に軽量であること。
- YouTubeの内部DOM構造（クラス名・タグ名）は将来変更される可能性が高いため、
  極力 `href` 属性などの変わりにくい情報に依存した実装にし、
  コード中に「ここはYouTube側の変更で壊れる可能性がある」という
  コメントを残しておくこと（保守性のため）。

## 7. 技術仕様

### 7.1 拡張機能の構成

- Manifest V3
- ビルドツール・パッケージマネージャ不要。素のJS/CSSのみで完結させる
  （ローカル読み込みのみのため、TypeScriptやバンドラは導入しない）。
- 権限（`permissions`）は追加不要。`content_scripts` の `matches` のみで完結させる。

### 7.2 ファイル構成（例）

```
youtube-shorts-blocker/
├── manifest.json
├── content.js
└── content.css
```

### 7.3 manifest.json 仕様

- `manifest_version`: 3
- `name`, `version`: 任意（配布しないため簡易でよい）
- `content_scripts`:
  - `matches`: `["https://www.youtube.com/*"]`
  - `js`: `["content.js"]`
  - `css`: `["content.css"]`
  - `run_at`: `"document_idle"`
- アイコン指定は不要（無くてもローカル読み込み可能。指定する場合は任意でよい）。

### 7.4 content script 処理フロー（疑似コード）

```
function scanAndBlockShorts() {
  const anchors = document.querySelectorAll('a[href*="/shorts/"]');
  for (const anchor of anchors) {
    // サイドバーナビゲーションの「Shorts」項目は除外する
    if (isNavigationMenuItem(anchor)) continue;

    const container = findVideoContainer(anchor); // closest()等で親コンテナ特定
    if (!container) continue;
    if (container.dataset.shortsBlocked === "true") continue; // 二重処理防止

    container.dataset.shortsBlocked = "true";
    container.classList.add("yt-shorts-blocked");
  }
}

// 初回実行
scanAndBlockShorts();

// SPA遷移時
document.addEventListener("yt-navigate-finish", scanAndBlockShorts);

// 動的追加コンテンツ監視（デバウンス付き）
const observer = new MutationObserver(debounce(scanAndBlockShorts, 300));
observer.observe(document.body, { childList: true, subtree: true });
```

`isNavigationMenuItem` はサイドバーメニュー内の項目かどうかを判定する関数
（例: `ytd-guide-entry-renderer` 等、ナビゲーション特有の祖先要素があるかで判定。
ここもタグ名変更に備えて複数候補で判定するか、`role="tab"` 等の属性も併用する）。

### 7.5 セレクタ戦略（重要）

- 最優先: `href` に `/shorts/` を含むかどうか
- 二次的な補助情報として、判定できる場合は
  `ytd-thumbnail-overlay-time-status-renderer[overlay-style="SHORTS"]` の存在なども
  併用してよいが、**href判定を主軸とし、他は補助**とすること。
- クラス名やタグ名は将来変わりうる前提でコードを書き、
  1箇所に定数としてまとめる（セレクタ変更時に直しやすくするため）。

### 7.6 CSS仕様（content.css 例のイメージ）

```css
.yt-shorts-blocked {
  filter: grayscale(1) brightness(0.15) !important;
  pointer-events: none !important;
  cursor: default !important;
}
```

- 「ほぼ真っ黒に近い」見た目になるよう `brightness` の値は調整可能とする
  （0.1〜0.2程度を目安に、実際の見え方を見て調整してよい）。

## 8. 見た目イメージ

- 通常のサムネイル: そのまま表示
- Shortsサムネイル: グレースケール化＋大幅減光により、内容がほとんど判別できない
  真っ黒に近いタイル状の見た目になる。タイトルやチャンネル名などコンテナ内の
  テキストも含めて同様に暗く沈む。
- クリックしても何も起きない（カーソルも通常の矢印のまま）。

## 9. 動作確認項目（手動テスト）

1. YouTubeトップページを開き、フィード中のShorts棚が暗くなっていること
2. 通常動画のサムネイルには一切影響がないこと
3. Shortsサムネイルをクリックしても遷移しないこと
4. 検索結果ページでもShortsが同様に暗く・クリック不可になること
5. チャンネルページ、登録チャンネル一覧、急上昇などでも同様に機能すること
6. ページ内をスクロールして新しい動画が追加読み込みされた際も、
   新たに出てきたShortsが暗くなること（無限スクロール対応の確認）
7. 別の動画ページへSPA遷移（クリックでの画面遷移）した後も、
   遷移先でShortsが正しく暗くなっていること（フルリロードなしでも動くことの確認）
8. サイドバーの「Shorts」ナビゲーションメニュー項目自体は
   暗くなったり押せなくなったりしていないこと（対象外の確認）
9. `https://www.youtube.com/shorts/xxxx` に直接遷移した場合、
   拡張機能は何もしない（今回は対象外仕様であることの確認、エラーが出ないことも確認）

## 10. 既知の制約・注意事項

- YouTubeはDOM構造の変更が非常に頻繁なサイトのため、将来的にセレクタが
  効かなくなる可能性がある。その際はセレクタ部分のみ修正すれば復旧できるように、
  判定ロジックを1箇所にまとめて実装すること。
- ローカル読み込み専用のため、Chromeのアップデートやポリシー変更で
  読み込み方法が変わる可能性はあるが、今回はその対応は考慮しない。

## 11. 前提条件・決定事項（確認済み）

- Shorts単体の再生ページ（`/shorts/xxxx`）への直接アクセス・遷移時の制御は
  **今回のスコープ外**。一覧上のサムネイル対策のみで良い。
- グレーアウトの強度は **「ほぼ真っ黒に近い状態」** とする（バッジ等の追加装飾は無し）。

## 12. 今後の拡張余地（今回は実装しないが将来的な選択肢としてのメモ）

- Shorts単体再生ページ自体をブロックする機能
- ON/OFFを切り替えるポップアップUI
- グレーアウトの強度を設定で調整できるようにする
