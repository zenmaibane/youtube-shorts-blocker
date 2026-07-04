"use strict";

/**
 * YouTube Shorts Blocker
 *
 * ローカル読み込み専用の非公開Chrome拡張機能。
 * Shortsのサムネイルをグレーアウトし、クリックできない状態にする。
 * DOM要素の削除・非表示（display:noneなど）は行わない。
 *
 * 注意: このファイル内のセレクタ・タグ名は、YouTube側のDOM構造変更で
 * 壊れる可能性がある。壊れた場合はまず下記の定数群（SELECTORS）を見直すこと。
 */

(() => {
  const BLOCKED_CLASS = "yt-shorts-blocked";
  const BLOCKED_ATTR = "shortsBlocked"; // dataset key -> data-shorts-blocked

  // Shorts判定・親コンテナ探索・ナビゲーション除外に使うセレクタをまとめておく。
  // YouTube側のタグ名変更に備えて、壊れたらここだけ直せばよいようにする。
  const SELECTORS = {
    // 一次判定: hrefに/shorts/を含むアンカー
    SHORTS_ANCHOR: 'a[href*="/shorts/"]',

    // 動画1件分のコンテナ候補（優先順に試す）
    CONTAINER_CANDIDATES: [
      "ytd-rich-item-renderer",
      "ytd-video-renderer",
      "ytd-grid-video-renderer",
      "ytd-reel-item-renderer",
      "ytd-compact-video-renderer",
      "ytm-shorts-lockup-view-model-v2",
      "ytm-shorts-lockup-view-model",
      "grid-shelf-view-model",
      "ytd-rich-grid-media",
    ],

    // 左サイドバーのナビゲーションメニュー（「Shorts」項目）を除外するための祖先候補
    NAV_ANCESTOR_CANDIDATES: [
      "ytd-guide-entry-renderer",
      "ytd-mini-guide-entry-renderer",
      "ytd-guide-section-renderer",
      "tp-yt-app-drawer",
      "#guide-content",
      "#guide",
      "ytd-mini-guide-renderer",
    ],
  };

  // 親コンテナのフォールバック探索で遡る最大階層数
  const MAX_CLIMB_DEPTH = 6;
  // MutationObserverコールバックのデバウンス間隔(ms)
  const DEBOUNCE_MS = 300;

  function debounce(fn, wait) {
    let timerId = null;
    return (...args) => {
      if (timerId !== null) clearTimeout(timerId);
      timerId = setTimeout(() => {
        timerId = null;
        fn(...args);
      }, wait);
    };
  }

  // アンカーがサイドバーのナビゲーションメニュー内の項目かどうかを判定する。
  // 動画へのリンクではなく画面遷移用リンクなので、グレーアウト対象から除外する。
  function isNavigationMenuItem(anchor) {
    if (anchor.closest('[role="tab"]')) return true;
    for (const selector of SELECTORS.NAV_ANCESTOR_CANDIDATES) {
      if (anchor.closest(selector)) return true;
    }
    return false;
  }

  // Shortsアンカー1件から、そのアンカーを含む「動画1件分」の親コンテナを特定する。
  function findVideoContainer(anchor) {
    // 優先: 既知のコンポーネントタグ名で closest() を試す。
    // 複数該当しうるので、最もアンカーに近い（＝内側で小さい）ものを採用する。
    let best = null;
    for (const tagName of SELECTORS.CONTAINER_CANDIDATES) {
      const candidate = anchor.closest(tagName);
      if (!candidate) continue;
      if (!best || best.contains(candidate)) {
        best = candidate;
      }
    }
    if (best) return best;

    // フォールバック: 既知タグに一致しない場合、親方向に数階層だけ遡り、
    // 「サムネイル1枚+テキストを内包する程度のブロック」を簡易判定で採用する。
    let node = anchor;
    for (let depth = 0; depth < MAX_CLIMB_DEPTH; depth++) {
      const parent = node.parentElement;
      if (!parent) break;
      node = parent;

      const hasMultipleChildren = node.childElementCount > 1;
      const hasReasonableSize =
        node.offsetHeight > 40 && node.offsetHeight < 800;

      if (hasMultipleChildren && hasReasonableSize) {
        return node;
      }
    }
    // それでも見つからない場合は、遡れた最後の要素を採用する。
    return node !== anchor ? node : anchor.parentElement;
  }

  function blockContainer(container) {
    if (container.dataset[BLOCKED_ATTR] === "true") return;
    container.dataset[BLOCKED_ATTR] = "true";
    container.classList.add(BLOCKED_CLASS);
  }

  function scanAndBlockShorts(root = document) {
    const anchors = root.querySelectorAll(SELECTORS.SHORTS_ANCHOR);
    for (const anchor of anchors) {
      if (isNavigationMenuItem(anchor)) continue;

      const container = findVideoContainer(anchor);
      if (!container) continue;
      if (container.dataset[BLOCKED_ATTR] === "true") continue;

      blockContainer(container);
    }
  }

  // 保険: pointer-events:none が効かないケースやキーボード操作対策として、
  // キャプチャフェーズでクリックを潰す。
  function handleCaptureClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const blockedContainer = target.closest(`.${BLOCKED_CLASS}`);
    if (blockedContainer) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  document.addEventListener("click", handleCaptureClick, true);

  // 初回実行
  scanAndBlockShorts();

  // SPAナビゲーション完了時に全体を再スキャン
  document.addEventListener("yt-navigate-finish", () => scanAndBlockShorts());

  // 動的追加コンテンツ（無限スクロール等）への対応。デバウンスして負荷を抑える。
  const debouncedScan = debounce(() => scanAndBlockShorts(), DEBOUNCE_MS);
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.addedNodes.length > 0) {
        debouncedScan();
        break;
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
