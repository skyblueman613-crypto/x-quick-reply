(() => {
  const autoSendToggle = document.getElementById('auto-send-toggle');
  const replyOnlyToggle = document.getElementById('reply-only-toggle');
  const modeFocusBtn = document.getElementById('mode-focus-btn');
  const modeAlwaysBtn = document.getElementById('mode-always-btn');
  const presetListEl = document.getElementById('preset-list');
  const presetCountEl = document.getElementById('preset-count');
  const addPresetBtn = document.getElementById('add-preset-btn');
  const resetBtn = document.getElementById('reset-btn');
  const exportBtn = document.getElementById('export-btn');
  const importBtn = document.getElementById('import-btn');
  const importFile = document.getElementById('import-file');
  const saveToast = document.getElementById('save-toast');

  let state = globalThis.XQR_DEFAULTS.cloneDefaults();
  let saveTimer = null;
  let toastTimer = null;

  function showToast(text = '已自动保存 ✓') {
    saveToast.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      saveToast.textContent = '';
    }, 1800);
  }

  function persistDebounced() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      await persistNow();
    }, 250);
  }

  async function persistNow() {
    try {
      const cleanedPresets = state.presets
        .map(item => ({
          id: item.id,
          label: item.label.trim(),
          texts: item.texts.map(t => t.trim()).filter(Boolean)
        }))
        .filter(item => item.texts.length > 0);

      await globalThis.XQR_DEFAULTS.saveSettings({
        autoSend: state.autoSend,
        showOnlyOnReply: state.showOnlyOnReply,
        triggerMode: state.triggerMode,
        presets: cleanedPresets
      });
      showToast('已同步到 X ✓');
    } catch (err) {
      console.error('[X Quick Reply] 保存失败:', err);
      showToast('保存失败');
    }
  }

  function renderPresets() {
    presetCountEl.textContent = String(state.presets.length);
    presetListEl.innerHTML = '';

    state.presets.forEach((preset, index) => {
      const card = document.createElement('div');
      card.className = 'preset-card';

      const top = document.createElement('div');
      top.className = 'preset-top';

      const idx = document.createElement('span');
      idx.className = 'preset-index';
      idx.textContent = String(index + 1);

      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'input-label';
      labelInput.placeholder = '按钮简称（可选，留空自动取正文前10字）';
      labelInput.value = preset.label || '';
      labelInput.addEventListener('input', () => {
        preset.label = labelInput.value;
        persistDebounced();
      });

      const actions = document.createElement('div');
      actions.className = 'card-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'icon-btn';
      upBtn.textContent = '↑';
      upBtn.title = '上移';
      upBtn.disabled = index === 0;
      upBtn.addEventListener('click', async () => {
        if (index === 0) return;
        const [moved] = state.presets.splice(index, 1);
        state.presets.splice(index - 1, 0, moved);
        renderPresets();
        await persistNow();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'icon-btn';
      downBtn.textContent = '↓';
      downBtn.title = '下移';
      downBtn.disabled = index === state.presets.length - 1;
      downBtn.addEventListener('click', async () => {
        if (index >= state.presets.length - 1) return;
        const [moved] = state.presets.splice(index, 1);
        state.presets.splice(index + 1, 0, moved);
        renderPresets();
        await persistNow();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn danger';
      delBtn.textContent = '✕';
      delBtn.title = '删除该选项';
      delBtn.addEventListener('click', async () => {
        state.presets.splice(index, 1);
        renderPresets();
        await persistNow();
      });

      actions.append(upBtn, downBtn, delBtn);
      top.append(idx, labelInput, actions);

      const textsArea = document.createElement('textarea');
      textsArea.className = 'input-texts';
      textsArea.placeholder = '输入快捷回复内容（每行一条，多行时点击自动随机选一条）';
      textsArea.value = (preset.texts || []).join('\n');
      textsArea.addEventListener('input', () => {
        preset.texts = textsArea.value.split('\n');
        persistDebounced();
      });

      card.append(top, textsArea);
      presetListEl.appendChild(card);
    });
  }

  function updateModeButtons() {
    modeFocusBtn.classList.toggle('active', state.triggerMode === 'focus');
    modeAlwaysBtn.classList.toggle('active', state.triggerMode === 'always');
  }

  async function init() {
    state = await globalThis.XQR_DEFAULTS.loadSettings();
    autoSendToggle.checked = state.autoSend;
    replyOnlyToggle.checked = state.showOnlyOnReply;
    updateModeButtons();
    renderPresets();

    modeFocusBtn.addEventListener('click', async () => {
      if (state.triggerMode === 'focus') return;
      state.triggerMode = 'focus';
      updateModeButtons();
      await persistNow();
    });

    modeAlwaysBtn.addEventListener('click', async () => {
      if (state.triggerMode === 'always') return;
      state.triggerMode = 'always';
      updateModeButtons();
      await persistNow();
    });

    autoSendToggle.addEventListener('change', async () => {
      state.autoSend = autoSendToggle.checked;
      await persistNow();
    });

    replyOnlyToggle.addEventListener('change', async () => {
      state.showOnlyOnReply = replyOnlyToggle.checked;
      await persistNow();
    });

    addPresetBtn.addEventListener('click', () => {
      state.presets.push({
        id: `preset-${Date.now()}`,
        label: '',
        texts: ['']
      });
      renderPresets();
      // 滚到底部并聚焦新添加的输入框
      presetListEl.scrollTop = presetListEl.scrollHeight;
      const areas = presetListEl.querySelectorAll('.input-texts');
      const lastArea = areas[areas.length - 1];
      if (lastArea) lastArea.focus();
    });

    resetBtn.addEventListener('click', async () => {
      state = globalThis.XQR_DEFAULTS.cloneDefaults();
      autoSendToggle.checked = state.autoSend;
      replyOnlyToggle.checked = state.showOnlyOnReply;
      updateModeButtons();
      renderPresets();
      await persistNow();
      showToast('已恢复默认示例');
    });

    exportBtn.addEventListener('click', () => {
      const payload = JSON.stringify(state, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'x-quick-reply-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出备份');
    });

    importBtn.addEventListener('click', () => {
      importFile.value = '';
      importFile.click();
    });

    importFile.addEventListener('change', async () => {
      const file = importFile.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed.presets)) {
          showToast('备份格式不正确');
          return;
        }
        state = {
          autoSend: typeof parsed.autoSend === 'boolean' ? parsed.autoSend : state.autoSend,
          showOnlyOnReply:
            typeof parsed.showOnlyOnReply === 'boolean'
              ? parsed.showOnlyOnReply
              : state.showOnlyOnReply,
          triggerMode:
            parsed.triggerMode === 'always' || parsed.triggerMode === 'focus'
              ? parsed.triggerMode
              : state.triggerMode,
          presets: globalThis.XQR_DEFAULTS.normalizePresets(parsed.presets)
        };
        autoSendToggle.checked = state.autoSend;
        replyOnlyToggle.checked = state.showOnlyOnReply;
        updateModeButtons();
        renderPresets();
        await persistNow();
        showToast('导入成功 ✓');
      } catch (err) {
        console.error('[X Quick Reply] 导入失败:', err);
        showToast('导入失败');
      }
    });
  }

  init();
})();
