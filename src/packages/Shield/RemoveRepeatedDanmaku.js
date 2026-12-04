let isRemoveRepeatedDanmaku = getLocalIsRemoveRepeatedDanmaku();
let repeatedDanmakuSeconds = getLocalRepeatedDanmakuSeconds();
let isEnlargeDanmaku = getLocalIsEnlargeDanmaku();
const repeatedDanmakuAddonSelector = [
  "[data-dycomment-right-addon]",
  "[data-danmu-like-suffix]",
  "[data-danmu-like-count]",
  "[data-ai-highlight-like]",
  '[class^="aftertext-"]',
  '[class*=" aftertext-"]',
].join(", ");
const repeatedDanmakuByText = new Map();
const repeatedDanmakuByUuid = new Map();
const repeatedDanmakuNodes = new Map();
const repeatedDanmakuFontSize = "--ex-repeated-danmaku-font-size";
let repeatedDanmakuObserver = null;
let repeatedDanmakuPlayer = null;
let repeatedDanmakuLayer = null;
let repeatedDanmakuHoverLayer = null;
let repeatedDanmakuPlayerTimer = null;
let repeatedDanmakuCleanupTimer = null;

function initPkg_Shield_RemoveRepeatedDanmaku() {
  const shieldTool = document.querySelector(".FilterKeywords");
  if (!shieldTool || shieldTool.querySelector("#ex-removeRepeatedDanmaku")) return;
  shieldTool.insertAdjacentHTML(
    "afterbegin",
    `<div class="FilterSwitchStatus" id="ex-removeRepeatedDanmaku">
    <h3>屏蔽重复弹幕</h3>
    <div>
      <span class="FilterSwitchStatus-status ${isRemoveRepeatedDanmaku ? "is-checked" : "is-noChecked"}">${isRemoveRepeatedDanmaku ? "已开启" : "未开启"}</span>
      <span class="FilterSwitchStatus-switch ${isRemoveRepeatedDanmaku ? "is-checked" : "is-noChecked"}">
        <span class="FilterSwitchStatus-switch-inner"></span>
      </span>
    </div>
  </div>
  <p class="FilterKeywords-intelligentText" style="display: flex; align-items: center;justify-content: space-between;">
    <span>
      <input type="number" id="ex-repeatedDanmakuSeconds" min="1" max="300" value="${repeatedDanmakuSeconds}" style="width: 38px; height: 14px; text-align: center;" />
      <span>秒内重复的弹幕只显示一次</span>
    </span>
    <label style="margin-left: 10px;display: inline-flex; align-items: center;">
      <input type="checkbox" id="ex-enlargeDanmaku" ${isEnlargeDanmaku ? "checked" : ""} style="margin-right: 4px;" />
      放大重复弹幕
    </label>
  </p>`
  );

  const dom = shieldTool.querySelector("#ex-removeRepeatedDanmaku");
  const statusSpan = dom.querySelector(".FilterSwitchStatus-status");
  const switchSpan = dom.querySelector(".FilterSwitchStatus-switch");
  const secondsInput = shieldTool.querySelector("#ex-repeatedDanmakuSeconds");
  const enlargeCheckbox = shieldTool.querySelector("#ex-enlargeDanmaku");

  // 阻止输入框和checkbox点击事件冒泡
  secondsInput.addEventListener("click", (e) => {
    e.stopPropagation();
  });
  enlargeCheckbox.addEventListener("click", (e) => {
    e.stopPropagation();
  });

  // 输入框值改变事件
  secondsInput.addEventListener("input", () => {
    let value = parseInt(secondsInput.value);
    if (isNaN(value) || value < 1) {
      value = 1;
      secondsInput.value = 1;
    } else if (value > 300) {
      value = 300;
      secondsInput.value = 300;
    }
    if (value === repeatedDanmakuSeconds) return;
    repeatedDanmakuSeconds = value;
    setLocalRepeatedDanmakuSeconds(value);

    if (isRemoveRepeatedDanmaku) {
      stopRepeatedDanmaku();
      startRepeatedDanmaku();
    }
  });

  // checkbox改变事件
  enlargeCheckbox.addEventListener("change", () => {
    isEnlargeDanmaku = enlargeCheckbox.checked;
    setLocalIsEnlargeDanmaku(isEnlargeDanmaku);
    for (const [node, state] of repeatedDanmakuNodes) {
      if (isEnlargeDanmaku) {
        if (!state.message.hidden) updateRepeatedDanmakuCount(state.message.group);
      } else if (state.baseFontSize !== null) {
        clearRepeatedDanmakuCount(node, state);
      }
    }
  });

  dom.addEventListener("click", () => {
    isRemoveRepeatedDanmaku = !isRemoveRepeatedDanmaku;
    if (isRemoveRepeatedDanmaku) {
      startRepeatedDanmaku();
      statusSpan.className = statusSpan.className.replace("is-noChecked", "is-checked");
      statusSpan.textContent = "已开启";
      switchSpan.className = switchSpan.className.replace("is-noChecked", "is-checked");
    } else {
      stopRepeatedDanmaku();
      statusSpan.className = statusSpan.className.replace("is-checked", "is-noChecked");
      statusSpan.textContent = "未开启";
      switchSpan.className = switchSpan.className.replace("is-checked", "is-noChecked");
    }
    setLocalIsRemoveRepeatedDanmaku(isRemoveRepeatedDanmaku);
  });
}

function startRepeatedDanmaku() {
  if (!isRemoveRepeatedDanmaku || repeatedDanmakuObserver) return;

  repeatedDanmakuObserver = new MutationObserver(handleRepeatedDanmakuMutations);
  // 重建整个播放器时，旧播放器的观察器不会收到通知。
  repeatedDanmakuPlayerTimer = setInterval(findRepeatedDanmakuPlayer, 500);
  repeatedDanmakuCleanupTimer = setInterval(cleanupExpiredRepeatedDanmaku, 20000);
  findRepeatedDanmakuPlayer();
}

function stopRepeatedDanmaku() {
  repeatedDanmakuObserver?.disconnect();
  repeatedDanmakuObserver = null;
  clearInterval(repeatedDanmakuPlayerTimer);
  clearInterval(repeatedDanmakuCleanupTimer);

  for (const [node, state] of repeatedDanmakuNodes) {
    clearRepeatedDanmakuStyle(node, state);
  }
  repeatedDanmakuNodes.clear();
  repeatedDanmakuByText.clear();
  repeatedDanmakuByUuid.clear();
  repeatedDanmakuPlayer = null;
  repeatedDanmakuLayer = null;
  repeatedDanmakuHoverLayer = null;
}

function findRepeatedDanmakuPlayer() {
  if (repeatedDanmakuPlayer?.isConnected) return;

  const player = document.getElementById("js-player-video-case") ||
    document.querySelector(".layout-Player-videoEntity");
  if (player === repeatedDanmakuPlayer) return;

  repeatedDanmakuObserver.disconnect();
  repeatedDanmakuPlayer = player;
  if (player) {
    repeatedDanmakuObserver.observe(player, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-comment-uuid"],
      characterData: true,
    });
  }
  findRepeatedDanmakuLayers();
}

function findRepeatedDanmakuLayers() {
  const player = repeatedDanmakuPlayer;
  if (player?.contains(repeatedDanmakuLayer) && player.contains(repeatedDanmakuHoverLayer)) return;

  const layer = player?.querySelector(".danmu-fbb2a3") || null;
  const hoverLayer = player?.querySelector("#comment-higher-container") || null;
  if (layer === repeatedDanmakuLayer && hoverLayer === repeatedDanmakuHoverLayer) return;

  repeatedDanmakuLayer = layer;
  // 斗鱼悬停时会把原弹幕节点移入这一层，移开后再放回原层。
  repeatedDanmakuHoverLayer = hoverLayer;
  const nodes = new Set(repeatedDanmakuNodes.keys());
  for (const node of layer?.children || []) nodes.add(node);
  for (const node of hoverLayer?.children || []) nodes.add(node);
  processRepeatedDanmakuNodes(nodes);
}

function isRepeatedDanmakuLayer(node) {
  return node !== null && (node === repeatedDanmakuLayer || node === repeatedDanmakuHoverLayer);
}

function handleRepeatedDanmakuMutations(records) {
  findRepeatedDanmakuLayers();
  if (!repeatedDanmakuLayer && !repeatedDanmakuHoverLayer) return;

  const nodes = new Set();
  for (const record of records) {
    if (isRepeatedDanmakuLayer(record.target)) {
      for (const node of record.removedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) nodes.add(node);
      }
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) nodes.add(node);
      }
      continue;
    }

    const target = record.target;
    if (isRepeatedDanmakuLayer(target.parentNode) && target.nodeType === Node.ELEMENT_NODE) {
      nodes.add(target);
    } else {
      // 正文也可能在节点插入后才填入。
      const item = target.parentElement?.closest("[data-comment-uuid]");
      if (item && isRepeatedDanmakuLayer(item.parentNode) && !repeatedDanmakuNodes.has(item)) {
        nodes.add(item);
      }
    }
  }
  processRepeatedDanmakuNodes(nodes);
}

function getRepeatedDanmakuText(node) {
  const body = node.querySelector('[class^="textWrap-"], [class*=" textWrap-"]') || node;
  if (!body.querySelector(repeatedDanmakuAddonSelector)) return body.textContent.trim();

  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  let text = "";
  while (walker.nextNode()) {
    const part = walker.currentNode;
    if (!part.parentElement.closest(repeatedDanmakuAddonSelector)) text += part.data;
  }
  return text.trim();
}

function processRepeatedDanmakuNodes(nodes) {
  if (nodes.size === 0) return;
  const now = performance.now();
  const windowMs = repeatedDanmakuSeconds * 1000;
  const changedGroups = new Set();

  for (const node of nodes) {
    const uuid = isRepeatedDanmakuLayer(node.parentNode)
      ? node.getAttribute("data-comment-uuid")
      : null;
    const previous = repeatedDanmakuNodes.get(node);
    if (previous && previous.uuid === uuid) continue;

    if (previous) {
      const { message } = previous;
      clearRepeatedDanmakuStyle(node, previous);
      repeatedDanmakuNodes.delete(node);
      message.mounted--;
      message.expiresAt = now + windowMs;
      if (message.group.firstNode === node) message.group.firstNode = null;
    }
    if (!uuid) continue;

    // 播放器重新挂载同一条弹幕时沿用原判定，只计数一次。
    let message = repeatedDanmakuByUuid.get(uuid);
    if (!message || (message.mounted === 0 && now >= message.expiresAt)) {
      const text = getRepeatedDanmakuText(node);
      if (!text) continue;
      let group = repeatedDanmakuByText.get(text);
      const hidden = Boolean(group && now < group.expiresAt);
      if (hidden) {
        group.count++;
      } else {
        group = { expiresAt: now + windowMs, count: 1, firstNode: null };
        repeatedDanmakuByText.set(text, group);
      }
      message = { group, hidden, mounted: 0, expiresAt: 0 };
      repeatedDanmakuByUuid.set(uuid, message);
    }

    message.mounted++;
    repeatedDanmakuNodes.set(node, {
      uuid, message, baseFontSize: null, fontAnimation: null, animationFrame: null,
    });
    node.classList.toggle("repeated-danmaku", message.hidden);
    if (!message.hidden) message.group.firstNode = node;
    changedGroups.add(message.group);
  }
  for (const group of changedGroups) updateRepeatedDanmakuCount(group);
}

function clearRepeatedDanmakuCount(node, state) {
  cancelAnimationFrame(state.animationFrame);
  state.animationFrame = null;
  state.fontAnimation?.cancel();
  state.fontAnimation = null;
  state.baseFontSize = null;
  node.classList.remove("danmaku-combo-animation");
  node.removeAttribute("data-repeat-count");
  node.style.removeProperty(repeatedDanmakuFontSize);
}

function clearRepeatedDanmakuStyle(node, state) {
  node.classList.remove("repeated-danmaku");
  if (state.baseFontSize !== null) clearRepeatedDanmakuCount(node, state);
}

function updateRepeatedDanmakuCount(group) {
  const node = group.firstNode;
  if (!isEnlargeDanmaku || group.count < 2 || !node ||
      !node.isConnected || !isRepeatedDanmakuLayer(node.parentNode)) return;

  const state = repeatedDanmakuNodes.get(node);
  if (!state || node.getAttribute("data-comment-uuid") !== state.uuid ||
      node.dataset.repeatCount === String(group.count)) return;

  const currentFontSize = getComputedStyle(node).fontSize;
  if (state.baseFontSize === null) {
    state.baseFontSize = parseFloat(currentFontSize) || 20;
  }
  const base = state.baseFontSize;
  const targetFontSize = Math.min(base + (group.count - 1) * 2, Math.max(base, 40)) + "px";
  if (node.style.getPropertyValue(repeatedDanmakuFontSize) !== targetFontSize) {
    state.fontAnimation?.cancel();
    node.style.setProperty(repeatedDanmakuFontSize, targetFontSize);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // 独立插值字号，保留播放器用于移动弹幕的 transform 动画。
      state.fontAnimation = node.animate(
        [{ [repeatedDanmakuFontSize]: currentFontSize }, { [repeatedDanmakuFontSize]: targetFontSize }],
        { duration: 500, easing: "ease" }
      );
    }
  }
  node.dataset.repeatCount = group.count;
  node.classList.remove("danmaku-combo-animation");
  cancelAnimationFrame(state.animationFrame);
  state.animationFrame = requestAnimationFrame(() => {
    state.animationFrame = requestAnimationFrame(() => {
      state.animationFrame = null;
      node.classList.add("danmaku-combo-animation");
    });
  });
}

function cleanupExpiredRepeatedDanmaku() {
  const now = performance.now();
  for (const [text, group] of repeatedDanmakuByText) {
    if (now >= group.expiresAt) repeatedDanmakuByText.delete(text);
  }
  for (const [uuid, message] of repeatedDanmakuByUuid) {
    if (message.mounted === 0 && now >= message.expiresAt) repeatedDanmakuByUuid.delete(uuid);
  }
}

function getLocalIsRemoveRepeatedDanmaku() {
  return localStorage.getItem("ExSave_isRemoveRepeatedDanmaku") === "1";
}

function setLocalIsRemoveRepeatedDanmaku(value) {
  localStorage.setItem("ExSave_isRemoveRepeatedDanmaku", value ? "1" : "0");
}

function getLocalRepeatedDanmakuSeconds() {
  const saved = localStorage.getItem("ExSave_repeatedDanmakuSeconds");
  const value = Number(saved);
  return Number.isInteger(value) && value >= 1 && value <= 300 ? value : 5;
}

function setLocalRepeatedDanmakuSeconds(value) {
  localStorage.setItem("ExSave_repeatedDanmakuSeconds", value.toString());
}

function getLocalIsEnlargeDanmaku() {
  const saved = localStorage.getItem("ExSave_isEnlargeDanmaku");
  if (saved === null) {
    return false; // 默认不开启放大功能
  }
  return saved === "1";
}

function setLocalIsEnlargeDanmaku(value) {
  localStorage.setItem("ExSave_isEnlargeDanmaku", value ? "1" : "0");
}
