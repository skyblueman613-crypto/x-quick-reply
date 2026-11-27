(() => {
  const HOST_ID = 'xqr-floating-host';

  let currentSettings = globalThis.XQR_DEFAULTS.cloneDefaults();
  let activeTextarea = null;
  let activeComposerRoot = null;
  let hostEl = null;
  let resizeObserver = null;
  let positionRaf = null;
  let scanScheduled = false;
  let manuallyDismissedFor = null;

  // 检测当前页面主题（浅色 / 暗蓝 / 纯黑）
  function detectTheme() {
    const bg = getComputedStyle(document.body).backgroundColor || '';
    const match = bg.match(/\d+/g);
    if (!match || match.length < 3) return 'dark';
    const [r, g, b] = match.map(Number);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (luminance > 0.6) return 'light';
    if (r === 0 && g === 0 && b === 0) return 'black';
    return 'dim';
  }

  // 判断当前输入框是否属于回复场景
  function isReplyComposer(textareaEl) {
    if (!textareaEl || !textareaEl.isConnected) return false;
    if (!currentSettings.showOnlyOnReply) return true;
    if (location.pathname.includes('/status/')) return true;
    if (textareaEl.closest('[role="dialog"]')) return true;
    const root = findComposerRoot(textareaEl);
    if (root && root.querySelector('[data-testid="tweetButtonInline"]')) {
      if (location.pathname === '/home' || location.pathname === '/') {
        return false;
      }
      return true;
    }
    return false;
  }

  // 向上查找包含输入框和发送按钮的最小容器
  function findComposerRoot(textareaEl) {
    if (!textareaEl || !textareaEl.isConnected) return null;
    let node = textareaEl.parentElement;
    for (let depth = 0; depth < 18 && node && node !== document.body; depth++) {
      if (
        node.querySelector('[data-testid="tweetButton"]') ||
        node.querySelector('[data-testid="tweetButtonInline"]')
      ) {
        return node;
      }
      node = node.parentElement;
    }
    return (
      textareaEl.closest('[role="dialog"]') ||
      textareaEl.closest('[data-testid="cellInnerDiv"]') ||
      textareaEl.parentElement
    );
  }

  // 查找发送/回复按钮（带弹窗与详情页兜底，避免 DOM 刚展开时找不到）
  function findSubmitButton(textareaEl) {
    const composerRoot = findComposerRoot(textareaEl);
    if (composerRoot) {
      const btn =
        composerRoot.querySelector('[data-testid="tweetButton"]') ||
        composerRoot.querySelector('[data-testid="tweetButtonInline"]');
      if (btn) return btn;
    }
    const dialog = textareaEl?.closest?.('[role="dialog"]');
    if (dialog) {
      const btn =
        dialog.querySelector('[data-testid="tweetButton"]') ||
        dialog.querySelector('[data-testid="tweetButtonInline"]');
      if (btn) return btn;
    }
    if (location.pathname.includes('/status/')) {
      return document.querySelector('[data-testid="tweetButtonInline"]');
    }
    return null;
  }

  // 查找工具栏
  function findToolbar(textareaEl) {
    const composerRoot = findComposerRoot(textareaEl);
    if (composerRoot) {
      const tb = composerRoot.querySelector('[data-testid="toolBar"]');
      if (tb) return tb;
    }
    const cell = textareaEl?.closest?.('[data-testid="cellInnerDiv"]');
    if (cell) return cell.querySelector('[data-testid="toolBar"]');
    return null;
  }

  // 查找实际可编辑节点
  function findEditableNode(textareaContainer) {
    if (!textareaContainer) return null;
    if (textareaContainer.getAttribute('contenteditable') === 'true') {
      return textareaContainer;
    }
    return (
      textareaContainer.querySelector('[contenteditable="true"]') ||
      textareaContainer.closest('[contenteditable="true"]')
    );
  }

  // 从预设变体中随机选一条
  function pickText(preset) {
    const list = preset.texts || [];
    if (list.length === 0) return '';
    if (list.length === 1) return list[0];
    return list[Math.floor(Math.random() * list.length)];
  }

  // 生成按钮展示名称
  function getDisplayLabel(preset) {
    if (preset.label && preset.label.trim()) return preset.label.trim();
    const first = (preset.texts && preset.texts[0]) || '';
    return first.length > 10 ? `${first.slice(0, 10)}…` : first;
  }

  // 向 X 的 Draft.js 编辑器写入文本
  async function insertTextIntoXEditor(editableEl, text) {
    editableEl.focus();

    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(editableEl);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    const beforeText = (editableEl.textContent || '').trim();

    // 方法 1：派发 paste 事件触发 Draft.js 原生处理
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const pasteEvent = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt
      });
      editableEl.dispatchEvent(pasteEvent);
    } catch (err) {
      console.warn('[X Quick Reply] paste 降级:', err);
    }

    await new Promise(resolve => setTimeout(resolve, 45));

    // 方法 2：降级使用 execCommand('insertText')
    const afterPasteText = (editableEl.textContent || '').trim();
    if (afterPasteText === beforeText) {
      try {
        editableEl.focus();
        document.execCommand('insertText', false, text);
      } catch (err) {
        console.warn('[X Quick Reply] execCommand 降级:', err);
      }
    }

    editableEl.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
    );
  }

  // 等待发送按钮变为可点击并可靠触发发送（每次轮询动态重新查找按钮）
  async function clickSubmitWhenReady(textareaEl, editableEl, maxWaitMs = 1500) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      const btn = findSubmitButton(textareaEl);
      if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
        btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        btn.click();

        // 等待确认是否已发出；若未发出则补发 Ctrl+Enter 快捷键
        await new Promise(resolve => setTimeout(resolve, 180));
        const stillHasText = editableEl && editableEl.isConnected && (editableEl.textContent || '').trim().length > 0;
        if (stillHasText && btn.isConnected && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
          editableEl.focus();
          editableEl.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Enter',
              code: 'Enter',
              keyCode: 13,
              which: 13,
              ctrlKey: true,
              bubbles: true,
              cancelable: true
            })
          );
        }
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    return false;
  }

  // 确保全局独立浮层宿主存在（直接挂载在 body 上，完全脱离 X 的层叠与裁剪上下文）
  function ensureHost() {
    if (hostEl && hostEl.isConnected) return hostEl;
    hostEl = document.getElementById(HOST_ID);
    if (!hostEl) {
      hostEl = document.createElement('div');
      hostEl.id = HOST_ID;
      hostEl.style.cssText =
        'position:fixed;z-index:2147483647;display:none;pointer-events:auto;box-sizing:border-box;';
      document.body.appendChild(hostEl);
    }
    return hostEl;
  }

  function hidePanel() {
    if (hostEl) {
      hostEl.style.display = 'none';
    }
  }

  // 根据当前回复框实时计算浮层坐标，确保永远贴在回复工具栏正下方且不被遮挡
  function updatePosition() {
    if (!hostEl || !activeTextarea || !activeTextarea.isConnected) {
      hidePanel();
      return;
    }

    const composerRoot = findComposerRoot(activeTextarea);
    if (!composerRoot || !composerRoot.isConnected) {
      hidePanel();
      return;
    }
    activeComposerRoot = composerRoot;

    const compRect = composerRoot.getBoundingClientRect();
    const taRect = activeTextarea.getBoundingClientRect();
    const submitBtn = findSubmitButton(activeTextarea);
    const toolbar = findToolbar(activeTextarea);

    // 如果输入框不可见（已滚出视口或被折叠）
    if (compRect.width < 40 || (taRect.height === 0 && compRect.height === 0)) {
      hidePanel();
      return;
    }
    if (compRect.bottom < 0 || compRect.top > window.innerHeight) {
      hidePanel();
      return;
    }

    // 计算回复框最底端（取容器、工具栏、发送按钮三者的最大 bottom，彻底避开工具栏）
    let anchorBottom = compRect.bottom;
    if (toolbar) {
      const tbRect = toolbar.getBoundingClientRect();
      if (tbRect.height > 0) anchorBottom = Math.max(anchorBottom, tbRect.bottom);
    }
    if (submitBtn) {
      const btnRect = submitBtn.getBoundingClientRect();
      if (btnRect.height > 0) anchorBottom = Math.max(anchorBottom, btnRect.bottom);
    }

    const width = Math.max(280, Math.min(compRect.width, window.innerWidth - 24));
    let left = compRect.left;
    if (left + width > window.innerWidth - 12) {
      left = window.innerWidth - width - 12;
    }
    if (left < 12) left = 12;

    hostEl.style.width = `${Math.round(width)}px`;
    hostEl.style.left = `${Math.round(left)}px`;
    hostEl.style.display = 'block';

    // 测量浮层实际高度，若下方空间不足则自动翻到回复框上方
    const panelHeight = hostEl.getBoundingClientRect().height || 92;
    let top = anchorBottom + 8;
    if (top + panelHeight > window.innerHeight - 10) {
      const aboveTop = compRect.top - panelHeight - 8;
      if (aboveTop >= 10) {
        top = aboveTop;
      } else {
        top = Math.max(10, window.innerHeight - panelHeight - 10);
      }
    }

    hostEl.style.top = `${Math.round(top)}px`;
  }

  function schedulePositionUpdate() {
    if (positionRaf) return;
    positionRaf = requestAnimationFrame(() => {
      positionRaf = null;
      updatePosition();
    });
  }

  // 渲染 Shadow DOM 内容
  function renderPanel() {
    const host = ensureHost();
    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    const theme = detectTheme();

    const styles = `
      :host {
        display: block;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      .xqr-wrap {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 14px;
        border: 1px solid var(--xqr-border);
        background: var(--xqr-bg);
        color: var(--xqr-text);
        box-shadow: var(--xqr-shadow);
        box-sizing: border-box;
      }
      .xqr-wrap.theme-light {
        --xqr-bg: #ffffff;
        --xqr-border: #cfd9de;
        --xqr-text: #0f1419;
        --xqr-muted: #536471;
        --xqr-pill-bg: #f7f9f9;
        --xqr-pill-hover: #e8f5fd;
        --xqr-pill-border: #cfd9de;
        --xqr-accent: #1d9bf0;
        --xqr-shadow: 0 6px 20px rgba(15, 20, 25, 0.12);
      }
      .xqr-wrap.theme-dim {
        --xqr-bg: #1e2732;
        --xqr-border: #38444d;
        --xqr-text: #f7f9f9;
        --xqr-muted: #8b98a5;
        --xqr-pill-bg: #15202b;
        --xqr-pill-hover: #22303c;
        --xqr-pill-border: #38444d;
        --xqr-accent: #1d9bf0;
        --xqr-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      }
      .xqr-wrap.theme-black,
      .xqr-wrap.theme-dark {
        --xqr-bg: #16181c;
        --xqr-border: #2f3336;
        --xqr-text: #e7e9ea;
        --xqr-muted: #71767b;
        --xqr-pill-bg: #000000;
        --xqr-pill-hover: #1d2c38;
        --xqr-pill-border: #2f3336;
        --xqr-accent: #1d9bf0;
        --xqr-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
      }
      .xqr-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
        color: var(--xqr-muted);
      }
      .xqr-title {
        display: flex;
        align-items: center;
        gap: 6px;
        font-weight: 700;
        color: var(--xqr-text);
      }
      .xqr-badge {
        font-size: 11px;
        padding: 1px 7px;
        border-radius: 999px;
        background: rgba(29, 155, 240, 0.14);
        color: var(--xqr-accent);
        font-weight: 600;
      }
      .xqr-controls {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .xqr-mode-btn,
      .xqr-settings-btn,
      .xqr-close-btn {
        appearance: none;
        border: 1px solid var(--xqr-pill-border);
        background: transparent;
        color: var(--xqr-muted);
        border-radius: 999px;
        padding: 2px 8px;
        font-size: 11px;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .xqr-mode-btn.active {
        border-color: var(--xqr-accent);
        color: var(--xqr-accent);
        background: rgba(29, 155, 240, 0.1);
      }
      .xqr-mode-btn:hover,
      .xqr-settings-btn:hover,
      .xqr-close-btn:hover {
        color: var(--xqr-text);
        border-color: var(--xqr-accent);
      }
      .xqr-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
      }
      .xqr-pill {
        appearance: none;
        border: 1px solid var(--xqr-pill-border);
        background: var(--xqr-pill-bg);
        color: var(--xqr-text);
        border-radius: 999px;
        padding: 6px 12px;
        font-size: 13px;
        line-height: 1.25;
        cursor: pointer;
        transition: transform 0.1s ease, background 0.15s ease, border-color 0.15s ease;
        max-width: 240px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .xqr-pill:hover {
        background: var(--xqr-pill-hover);
        border-color: var(--xqr-accent);
      }
      .xqr-pill:active {
        transform: scale(0.96);
      }
      .xqr-pill:disabled {
        opacity: 0.6;
        cursor: wait;
      }
      .xqr-empty {
        font-size: 12px;
        color: var(--xqr-muted);
      }
      .xqr-status {
        font-size: 11px;
        color: var(--xqr-accent);
        font-weight: 600;
      }
    `;

    shadow.innerHTML = '';

    const styleEl = document.createElement('style');
    styleEl.textContent = styles;
    shadow.appendChild(styleEl);

    const wrap = document.createElement('div');
    wrap.className = `xqr-wrap theme-${theme}`;
    wrap.addEventListener('mousedown', e => {
      // 点击浮层不让 X 的回复输入框失焦
      e.preventDefault();
    });

    const header = document.createElement('div');
    header.className = 'xqr-header';

    const title = document.createElement('div');
    title.className = 'xqr-title';
    const titleText = document.createElement('span');
    titleText.textContent = '⚡ 快捷回复';
    const countBadge = document.createElement('span');
    countBadge.className = 'xqr-badge';
    countBadge.textContent = `${currentSettings.presets.length} 项`;
    title.append(titleText, countBadge);

    const controls = document.createElement('div');
    controls.className = 'xqr-controls';

    const statusEl = document.createElement('span');
    statusEl.className = 'xqr-status';

    const triggerBtn = document.createElement('button');
    triggerBtn.type = 'button';
    triggerBtn.className = `xqr-mode-btn${currentSettings.triggerMode === 'always' ? ' active' : ''}`;
    triggerBtn.textContent = currentSettings.triggerMode === 'always' ? '自动弹出' : '点击才弹出';
    triggerBtn.title = '切换弹出模式：点击回复框才弹出 / 进入帖子自动弹出';
    triggerBtn.addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      const next = currentSettings.triggerMode === 'always' ? 'focus' : 'always';
      currentSettings.triggerMode = next;
      await globalThis.XQR_DEFAULTS.saveSettings({ triggerMode: next });
    });

    const modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = `xqr-mode-btn${currentSettings.autoSend ? ' active' : ''}`;
    modeBtn.textContent = currentSettings.autoSend ? '点击即发：开' : '点击即发：关';
    modeBtn.addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      const next = !currentSettings.autoSend;
      currentSettings.autoSend = next;
      await globalThis.XQR_DEFAULTS.saveSettings({ autoSend: next });
    });

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'xqr-settings-btn';
    settingsBtn.textContent = '⚙️ 管理';
    settingsBtn.addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
      } catch (err) {
        console.error('[X Quick Reply] 无法打开设置页:', err);
      }
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'xqr-close-btn';
    closeBtn.textContent = '收起';
    closeBtn.title = '暂时收起，重新点击回复框即可再次弹出';
    closeBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      manuallyDismissedFor = activeTextarea;
      hidePanel();
    });

    controls.append(statusEl, triggerBtn, modeBtn, settingsBtn, closeBtn);
    header.append(title, controls);
    wrap.appendChild(header);

    const pills = document.createElement('div');
    pills.className = 'xqr-pills';

    if (currentSettings.presets.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'xqr-empty';
      empty.textContent = '暂无预设回复，请点击右上角「⚙️ 管理」添加。';
      pills.appendChild(empty);
    } else {
      for (const preset of currentSettings.presets) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'xqr-pill';
        btn.textContent = getDisplayLabel(preset);
        btn.title =
          preset.texts.length > 1
            ? `随机发送以下 ${preset.texts.length} 条之一：\n${preset.texts.join('\n')}`
            : preset.texts[0];

        btn.addEventListener('click', async e => {
          e.preventDefault();
          e.stopPropagation();

          if (!activeTextarea || !activeTextarea.isConnected) return;
          const textToSend = pickText(preset);
          if (!textToSend) return;

          const editable = findEditableNode(activeTextarea);
          if (!editable) {
            statusEl.textContent = '未找到输入框';
            return;
          }

          btn.disabled = true;
          try {
            // 若回复框尚未展开，先触发点击让 X 渲染工具栏和发送按钮
            editable.click();
            await insertTextIntoXEditor(editable, textToSend);
            schedulePositionUpdate();
            if (currentSettings.autoSend) {
              statusEl.textContent = '发送中…';
              const sent = await clickSubmitWhenReady(activeTextarea, editable);
              statusEl.textContent = sent ? '已发送 ✓' : '已填入，请手动点击回复';
              if (sent && currentSettings.triggerMode === 'focus') {
                setTimeout(() => {
                  if (currentSettings.triggerMode === 'focus') {
                    hidePanel();
                  }
                }, 900);
              }
            } else {
              statusEl.textContent = '已填入 ✓';
            }
          } catch (err) {
            console.error('[X Quick Reply] 执行回复失败:', err);
            statusEl.textContent = '填入失败，请重试';
          } finally {
            btn.disabled = false;
            setTimeout(() => {
              if (statusEl.isConnected) statusEl.textContent = '';
            }, 1800);
          }
        });

        pills.appendChild(btn);
      }
    }

    wrap.appendChild(pills);
    shadow.appendChild(wrap);
  }

  // 绑定当前活跃回复框并显示浮层
  function activateComposer(textareaEl, forceShow = false) {
    if (!isReplyComposer(textareaEl)) return;
    if (!forceShow && manuallyDismissedFor === textareaEl) return;

    if (forceShow) {
      manuallyDismissedFor = null;
    }

    const changed = activeTextarea !== textareaEl;
    activeTextarea = textareaEl;
    activeComposerRoot = findComposerRoot(textareaEl);

    if (resizeObserver) {
      resizeObserver.disconnect();
    }
    if (activeComposerRoot && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => schedulePositionUpdate());
      resizeObserver.observe(activeComposerRoot);
    }

    if (changed || !hostEl || !hostEl.shadowRoot) {
      renderPanel();
    }
    schedulePositionUpdate();
    // X 点击回复框后会异步展开工具栏，延迟补算一次坐标避免遮住「回复」按钮
    setTimeout(schedulePositionUpdate, 120);
    setTimeout(schedulePositionUpdate, 320);
  }

  // 扫描当前页面是否存在可激活的回复框
  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;

      // 如果当前绑定的回复框已经消失，隐藏浮层
      if (activeTextarea && !activeTextarea.isConnected) {
        activeTextarea = null;
        activeComposerRoot = null;
        hidePanel();
      }

      // 仅在「自动弹出」模式下，未聚焦时也自动扫描并显示
      if (currentSettings.triggerMode === 'always') {
        const dialogTextarea = document.querySelector('[role="dialog"] [data-testid="tweetTextarea_0"]');
        if (dialogTextarea && isReplyComposer(dialogTextarea)) {
          activateComposer(dialogTextarea, false);
          return;
        }

        if (location.pathname.includes('/status/')) {
          const inlineTextarea = document.querySelector('[data-testid="tweetTextarea_0"]');
          if (inlineTextarea && isReplyComposer(inlineTextarea)) {
            activateComposer(inlineTextarea, false);
            return;
          }
        }
      }

      // 无论哪种模式，如果当前焦点正好在回复框里，保持显示并跟随定位
      const focused = document.activeElement?.closest?.('[data-testid="tweetTextarea_0"]');
      if (focused && isReplyComposer(focused)) {
        activateComposer(focused, false);
        return;
      }

      if (currentSettings.triggerMode === 'always' && activeTextarea && activeTextarea.isConnected) {
        schedulePositionUpdate();
      } else if (currentSettings.triggerMode === 'focus') {
        if (hostEl && hostEl.style.display !== 'none' && activeTextarea && activeTextarea.isConnected) {
          schedulePositionUpdate();
        }
      } else {
        hidePanel();
      }
    });
  }

  async function init() {
    currentSettings = await globalThis.XQR_DEFAULTS.loadSettings();

    // 配置变更实时刷新浮层
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes.autoSend) {
        currentSettings.autoSend = Boolean(changes.autoSend.newValue);
      }
      if (changes.showOnlyOnReply) {
        currentSettings.showOnlyOnReply = Boolean(changes.showOnlyOnReply.newValue);
      }
      if (changes.triggerMode) {
        currentSettings.triggerMode =
          changes.triggerMode.newValue === 'always' ? 'always' : 'focus';
      }
      if (changes.presets) {
        currentSettings.presets = globalThis.XQR_DEFAULTS.normalizePresets(changes.presets.newValue);
      }
      if (currentSettings.triggerMode === 'focus') {
        const focused = document.activeElement?.closest?.('[data-testid="tweetTextarea_0"]');
        if (focused && isReplyComposer(focused)) {
          activeTextarea = focused;
          renderPanel();
          schedulePositionUpdate();
        } else {
          hidePanel();
        }
      } else if (activeTextarea && activeTextarea.isConnected) {
        if (!isReplyComposer(activeTextarea)) {
          activeTextarea = null;
          hidePanel();
        } else {
          renderPanel();
          schedulePositionUpdate();
        }
      } else {
        scheduleScan();
      }
    });

    // 点击或聚焦回复框时立刻弹出
    document.addEventListener(
      'focusin',
      event => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const textarea = target.closest('[data-testid="tweetTextarea_0"]');
        if (textarea && isReplyComposer(textarea)) {
          activateComposer(textarea, true);
        }
      },
      true
    );

    // 在「点击才弹出」模式下，点击回复框和浮层以外的区域自动隐藏
    document.addEventListener(
      'mousedown',
      event => {
        const target = event.target;
        if (!(target instanceof Node)) return;

        // 点进回复框内部（有时点击占位文字不一定立即触发 focusin）
        if (target instanceof Element) {
          const textarea = target.closest('[data-testid="tweetTextarea_0"]');
          if (textarea && isReplyComposer(textarea)) {
            activateComposer(textarea, true);
            return;
          }
        }

        if (currentSettings.triggerMode !== 'focus') return;
        if (!hostEl || hostEl.style.display === 'none') return;

        // 点在浮层内部不隐藏
        if (hostEl.contains(target)) return;
        // 点在当前回复框容器内部（例如切换表情、图片等）不隐藏
        if (activeComposerRoot && activeComposerRoot.contains(target)) return;

        hidePanel();
      },
      true
    );

    // 按 Esc 键快速隐藏浮层
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && hostEl && hostEl.style.display !== 'none') {
        if (currentSettings.triggerMode === 'always') {
          manuallyDismissedFor = activeTextarea;
        }
        hidePanel();
      }
    });

    // 页面滚动或窗口变化时实时跟随定位
    window.addEventListener('scroll', schedulePositionUpdate, true);
    window.addEventListener('resize', schedulePositionUpdate);

    // 监听 X SPA 页面 DOM 变化
    const observer = new MutationObserver(() => {
      scheduleScan();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    scheduleScan();
  }

  init();
})();
