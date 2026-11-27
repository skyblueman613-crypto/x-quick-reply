importScripts('defaults.js');

// 安装时初始化默认预设（不覆盖已有配置）
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const existing = await chrome.storage.local.get([
      'presets',
      'autoSend',
      'showOnlyOnReply',
      'triggerMode'
    ]);
    const defaults = globalThis.XQR_DEFAULTS.cloneDefaults();
    const toSet = {};

    if (!Array.isArray(existing.presets)) {
      toSet.presets = defaults.presets;
    }
    if (typeof existing.autoSend !== 'boolean') {
      toSet.autoSend = defaults.autoSend;
    }
    if (typeof existing.showOnlyOnReply !== 'boolean') {
      toSet.showOnlyOnReply = defaults.showOnlyOnReply;
    }
    if (existing.triggerMode !== 'always' && existing.triggerMode !== 'focus') {
      toSet.triggerMode = defaults.triggerMode;
    }

    if (Object.keys(toSet).length > 0) {
      await chrome.storage.local.set(toSet);
    }
  } catch (err) {
    console.error('[X Quick Reply] 初始化失败:', err);
  }
});

// 监听来自 content script 的消息（例如打开设置页）
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'OPEN_OPTIONS') {
    (async () => {
      try {
        await chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
      } catch (err) {
        console.error('[X Quick Reply] 打开设置页失败:', err);
        sendResponse({ ok: false, error: err.message });
      }
    })();
    return true;
  }
  return false;
});
