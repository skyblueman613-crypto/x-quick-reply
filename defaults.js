// 共享默认配置与存储工具（供 background、content、popup 共用）
(() => {
  const DEFAULT_SETTINGS = {
    autoSend: true,
    showOnlyOnReply: true,
    triggerMode: 'focus', // 'focus' = 点击回复框才弹出, 'always' = 自动弹出
    presets: [
      {
        id: 'preset-1',
        label: '感谢支持',
        texts: ['感谢支持！🙏', '谢谢认可！🙌', '多谢支持呀～']
      },
      {
        id: 'preset-2',
        label: '说得太对了',
        texts: ['说得太对了！👍', '非常认同这个观点！', '确实是这样，点到关键了👏']
      },
      {
        id: 'preset-3',
        label: '欢迎交流',
        texts: ['欢迎一起交流讨论！', '有想法随时评论区聊～']
      },
      {
        id: 'preset-4',
        label: '马上安排',
        texts: ['收到，马上安排上！🔥', '好主意，记下了，后面专门写一期！']
      },
      {
        id: 'preset-5',
        label: '哈哈哈哈',
        texts: ['哈哈哈哈太真实了😂', '笑死，确实如此🤣']
      },
      {
        id: 'preset-6',
        label: '点赞收藏',
        texts: ['❤️❤️❤️', '🔥🔥🔥', '👍👍👍']
      }
    ]
  };

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }

  function normalizePresets(presets) {
    if (!Array.isArray(presets)) return cloneDefaults().presets;
    return presets
      .map((item, idx) => {
        const texts = Array.isArray(item.texts)
          ? item.texts.map(t => String(t).trim()).filter(Boolean)
          : String(item.text || '')
              .split('\n')
              .map(t => t.trim())
              .filter(Boolean);
        return {
          id: item.id || `preset-${Date.now()}-${idx}`,
          label: String(item.label || '').trim(),
          texts
        };
      })
      .filter(item => item.texts.length > 0);
  }

  async function loadSettings() {
    try {
      const stored = await chrome.storage.local.get([
        'autoSend',
        'showOnlyOnReply',
        'triggerMode',
        'presets'
      ]);
      const defaults = cloneDefaults();
      return {
        autoSend: typeof stored.autoSend === 'boolean' ? stored.autoSend : defaults.autoSend,
        showOnlyOnReply:
          typeof stored.showOnlyOnReply === 'boolean'
            ? stored.showOnlyOnReply
            : defaults.showOnlyOnReply,
        triggerMode:
          stored.triggerMode === 'always' || stored.triggerMode === 'focus'
            ? stored.triggerMode
            : defaults.triggerMode,
        presets: Array.isArray(stored.presets) ? normalizePresets(stored.presets) : defaults.presets
      };
    } catch (err) {
      console.error('[X Quick Reply] 读取配置失败:', err);
      return cloneDefaults();
    }
  }

  async function saveSettings(partial) {
    try {
      await chrome.storage.local.set(partial);
    } catch (err) {
      console.error('[X Quick Reply] 保存配置失败:', err);
      throw err;
    }
  }

  globalThis.XQR_DEFAULTS = {
    DEFAULT_SETTINGS,
    cloneDefaults,
    normalizePresets,
    loadSettings,
    saveSettings
  };
})();
