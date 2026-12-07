'use strict';

const navItems = Array.from(document.querySelectorAll('.nav-item[data-tab]'));
const tabViews = Array.from(document.querySelectorAll('.tab-view[data-tab]'));
const pageHeading = document.getElementById('pageHeading');
const searchWrap = document.getElementById('searchWrap');
const searchEl = document.getElementById('search');
const detailPane = document.getElementById('detailPane');

const toggleBtn = document.getElementById('toggleBtn');
const toggleBtnText = document.getElementById('toggleBtnText');
const themeToggleBtn = document.getElementById('themeToggleBtn');
const themeToggleLabel = document.getElementById('themeToggleLabel');
const quitBtn = document.getElementById('quitBtn');
const minBtn = document.getElementById('minBtn');
const closeBtn = document.getElementById('closeBtn');

const filterPills = Array.from(document.querySelectorAll('.filter-pill[data-filter]'));
const countEl = document.getElementById('count');
const addCharBtn = document.getElementById('addCharBtn');
const grid = document.getElementById('grid');

const heroImg = document.getElementById('heroImg');
const heroName = document.getElementById('heroName');
const heroTitle = document.getElementById('heroTitle');
const variantChip = document.getElementById('variantChip');
const variantBar = document.getElementById('variantBar');
const detailFavBtn = document.getElementById('detailFavBtn');
const renameCharBtn = document.getElementById('renameCharBtn');
const detailShowBtn = document.getElementById('detailShowBtn');
const detailAgentBtns = Array.from(document.querySelectorAll('#detailAgentRow [data-agent]'));

const themeOptInk = document.getElementById('themeOptInk');
const themeOptPaper = document.getElementById('themeOptPaper');
const sizeRange = document.getElementById('sizeRange');
const sizeVal = document.getElementById('sizeVal');
const topCheck = document.getElementById('topCheck');
const throughCheck = document.getElementById('throughCheck');
const breathCheck = document.getElementById('breathCheck');
const edgePeekCheck = document.getElementById('edgePeekCheck');
const fullscreenCheck = document.getElementById('fullscreenCheck');
const quoteCheck = document.getElementById('quoteCheck');
const hotkeyKeys = document.getElementById('hotkeyKeys');
const hotkeyRecordBtn = document.getElementById('hotkeyRecordBtn');
const hotkeyResetBtn = document.getElementById('hotkeyResetBtn');
const hotkeyStatus = document.getElementById('hotkeyStatus');

const agentsGrid = document.getElementById('agentsGrid');

const addModal = document.getElementById('addModal');
const addCloseBtn = document.getElementById('addCloseBtn');
const addCancelBtn = document.getElementById('addCancelBtn');
const addConfirmBtn = document.getElementById('addConfirmBtn');
const addPickBtn = document.getElementById('addPickBtn');
const addNameInput = document.getElementById('addNameInput');
const addLabelInput = document.getElementById('addLabelInput');
const addLabelField = document.getElementById('addLabelField');
const addFileName = document.getElementById('addFileName');
const addPreview = document.getElementById('addPreview');
const addError = document.getElementById('addError');
const addTitle = document.getElementById('addTitle');
const addSub = document.getElementById('addSub');
const addNameLabel = document.getElementById('addNameLabel');
const addFileField = document.getElementById('addFileField');

let roster = [];
let index = 0;
let variantIndex = 0;
let petVisible = true;
let theme = 'ink';
let favorites = [];
let agents = [];
let agentStatuses = {};
let currentHotkey = 'Alt+Super+P';
let activeTab = 'gallery';
let activeFilter = 'all';
let query = '';
let recordingHotkey = false;
let addSession = null;

function ellipsize(s, n) {
  if (!s) return '';
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}

function secondaryLabel(name, title, variantLabel) {
  const rawCandidates = [variantLabel, title].filter(Boolean);
  let raw = '';
  for (const c of rawCandidates) {
    if (c && c !== name) { raw = c; break; }
  }
  if (!raw) return '';
  const prefixes = [name + '·', name + ' · ', name + '•', name + ' '];
  for (const p of prefixes) {
    if (raw.startsWith(p)) {
      const rest = raw.slice(p.length).trim();
      if (rest) return rest;
    }
  }
  return raw;
}

function displayTitle(ch, v) {
  const sub = secondaryLabel(ch.name, ch.title, v && v.label);
  return sub || '水墨立绘';
}

function currentChar() {
  return roster[index] || null;
}

function isFav(id) {
  return favorites.includes(id);
}

function makeSvg(paths, viewBox = '0 0 24 24', sw = '1.7') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', sw);
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const tag of paths) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag.type);
    Object.keys(tag).forEach((k) => {
      if (k !== 'type') el.setAttribute(k, tag[k]);
    });
    svg.appendChild(el);
  }
  return svg;
}

function starSvg() {
  return makeSvg([
    { type: 'polygon', points: '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2' },
  ]);
}

function plusSvg() {
  return makeSvg([
    { type: 'line', x1: '12', y1: '5', x2: '12', y2: '19' },
    { type: 'line', x1: '5', y1: '12', x2: '19', y2: '12' },
  ]);
}

function agentSvg(id) {
  if (id === 'codex') {
    return makeSvg([
      { type: 'polyline', points: '8 7 3 12 8 17' },
      { type: 'polyline', points: '16 7 21 12 16 17' },
      { type: 'line', x1: '13.5', y1: '5', x2: '10.5', y2: '19' },
    ]);
  }
  if (id === 'antg') {
    return makeSvg([
      { type: 'path', d: 'M12 3l8 16-8-4-8 4 8-16z' },
    ]);
  }
  if (id === 'dsh') {
    return makeSvg([
      { type: 'circle', cx: '12', cy: '12', r: '9' },
      { type: 'path', d: 'M8 12h8' },
      { type: 'path', d: 'M12 8v8' },
    ]);
  }
  return makeSvg([
    { type: 'rect', x: '4', y: '6', width: '16', height: '12', rx: '3' },
    { type: 'circle', cx: '9', cy: '12', r: '1' },
    { type: 'circle', cx: '15', cy: '12', r: '1' },
    { type: 'path', d: 'M12 3v3' },
  ]);
}

function switchTab(tab) {
  activeTab = tab;
  navItems.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === tab);
  });
  tabViews.forEach((view) => {
    view.hidden = view.dataset.tab !== tab;
  });
  const titles = { gallery: '角色画廊', settings: '外观与行为', agents: 'AI 助手' };
  pageHeading.textContent = titles[tab] || '角色画廊';
  searchWrap.hidden = tab !== 'gallery';
  detailPane.hidden = tab !== 'gallery';
}

function applyThemeUI() {
  const t = theme === 'paper' ? 'paper' : 'ink';
  document.documentElement.dataset.theme = t;
  if (themeToggleLabel) themeToggleLabel.textContent = t === 'paper' ? '宣纸' : '夜墨';
  if (themeOptInk) themeOptInk.classList.toggle('is-active', t === 'ink');
  if (themeOptPaper) themeOptPaper.classList.toggle('is-active', t === 'paper');
}

function filteredRoster() {
  const q = query.trim().toLowerCase();
  let list = roster.slice();
  if (activeFilter === 'favorites') {
    list = list.filter((c) => isFav(c.id));
  } else if (activeFilter === 'multi') {
    list = list.filter((c) => (c.variantCount || 1) > 1);
  }
  if (q) {
    list = list.filter((c) => {
      const blob = `${c.name} ${c.title || ''} ${(c.variants || []).map((v) => v.label).join(' ')}`.toLowerCase();
      return blob.includes(q);
    });
  }
  // 收藏置顶排序
  list.sort((a, b) => {
    const fa = isFav(a.id) ? 0 : 1;
    const fb = isFav(b.id) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    return a.index - b.index;
  });
  return list;
}

function renderGrid() {
  const list = filteredRoster();
  if (activeFilter === 'all' && !query.trim()) {
    countEl.textContent = `${roster.length} 位角色`;
  } else {
    countEl.textContent = `显示 ${list.length} / ${roster.length}`;
  }

  grid.innerHTML = '';
  const frag = document.createDocumentFragment();

  for (const ch of list) {
    const card = document.createElement('div');
    card.role = 'button';
    card.tabIndex = 0;
    card.className = 'card' + (ch.index === index ? ' selected' : '');
    const subClean = secondaryLabel(ch.name, ch.title, null);
    card.title = ch.name + (subClean ? ' · ' + subClean : '');

    const fav = document.createElement('button');
    fav.type = 'button';
    fav.className = 'card-fav' + (isFav(ch.id) ? ' is-fav' : '');
    fav.title = isFav(ch.id) ? '取消收藏' : '收藏并置顶';
    fav.appendChild(starSvg());
    fav.addEventListener('click', (e) => {
      e.stopPropagation();
      window.petAPI.toggleFavorite(ch.id);
    });

    const img = document.createElement('img');
    img.className = 'card-art';
    img.alt = ch.name;
    img.draggable = false;
    const activeUrl = ch.index === index && ch.variants[variantIndex]
      ? ch.variants[variantIndex].petUrl
      : ch.petUrl;
    img.src = activeUrl;

    const scrim = document.createElement('div');
    scrim.className = 'card-scrim';
    const nameEl = document.createElement('div');
    nameEl.className = 'name';
    nameEl.textContent = ellipsize(ch.name, 9);
    const subEl = document.createElement('div');
    subEl.className = 'sub';
    subEl.textContent = ellipsize(subClean || '水墨立绘', 12);
    scrim.append(nameEl, subEl);

    const check = document.createElement('span');
    check.className = 'card-check';
    check.textContent = '✓';

    card.append(fav, img, scrim, check);

    if ((ch.variantCount || 1) > 1) {
      const badge = document.createElement('span');
      badge.className = 'card-badge';
      badge.textContent = `${ch.variantCount} 装`;
      card.appendChild(badge);
    }

    const selectChar = () => {
      window.petAPI.select(ch.index);
      window.petAPI.showPet();
    };
    card.addEventListener('click', selectChar);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectChar();
      }
    });
    frag.appendChild(card);
  }

  const addCard = document.createElement('button');
  addCard.type = 'button';
  addCard.className = 'card add-card';
  addCard.title = '添加自定义角色';
  const plus = plusSvg();
  const addLab = document.createElement('strong');
  addLab.textContent = '添加角色';
  const addHint = document.createElement('span');
  addHint.textContent = '导入透明底 PNG';
  addCard.append(plus, addLab, addHint);
  addCard.addEventListener('click', () => openAddModal('character'));
  frag.appendChild(addCard);

  grid.appendChild(frag);
}

function renderHero() {
  const ch = currentChar();
  if (!ch) {
    heroName.textContent = '—';
    heroTitle.textContent = '尚未选择角色';
    heroImg.removeAttribute('src');
    variantBar.innerHTML = '';
    variantChip.textContent = '';
    if (renameCharBtn) renameCharBtn.hidden = true;
    if (detailFavBtn) detailFavBtn.classList.remove('is-fav');
    return;
  }

  const variants = ch.variants || [];
  const v = variants[variantIndex] || variants[0];
  const url = (v && v.petUrl) || ch.petUrl;

  heroName.textContent = ch.name;
  heroTitle.textContent = displayTitle(ch, v);
  heroImg.src = url;

  if (detailFavBtn) {
    const f = isFav(ch.id);
    detailFavBtn.classList.toggle('is-fav', f);
    detailFavBtn.title = f ? '取消收藏' : '收藏并置顶';
  }
  if (renameCharBtn) renameCharBtn.hidden = !ch.custom;

  variantChip.textContent = variants.length > 1 ? `${variants.length} 套造型` : '单套立绘';
  variantBar.innerHTML = '';

  variants.forEach((vv, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'v-thumb' + (i === variantIndex ? ' active' : '');
    const thumb = document.createElement('img');
    thumb.src = vv.petUrl;
    thumb.alt = '';
    thumb.draggable = false;
    const lab = document.createElement('span');
    lab.className = 'v-label';
    lab.textContent = secondaryLabel(ch.name, ch.title, vv.label) || vv.label || `造型 ${i + 1}`;
    b.append(thumb, lab);

    if (vv.custom || ch.custom) {
      b.title = '单击切换造型；点 ✎ 改名';
      const ed = document.createElement('span');
      ed.className = 'v-edit';
      ed.textContent = '✎';
      b.appendChild(ed);
      b.addEventListener('click', (e) => {
        if (e.target === ed) {
          e.stopPropagation();
          openRenameVariantModal(i, vv.label || lab.textContent);
          return;
        }
        window.petAPI.setVariant(i);
        window.petAPI.showPet();
      });
    } else {
      b.addEventListener('click', () => {
        window.petAPI.setVariant(i);
        window.petAPI.showPet();
      });
    }
    variantBar.appendChild(b);
  });

  const addV = document.createElement('button');
  addV.type = 'button';
  addV.className = 'v-thumb add-v';
  addV.textContent = '＋ 添加造型';
  addV.addEventListener('click', () => openAddModal('variant'));
  variantBar.appendChild(addV);
}

function hotkeyPrettyParts(accel) {
  const raw = accel || 'Alt+Super+P';
  return raw
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/Super/g, 'Win')
    .split('+');
}

function renderHotkey() {
  const parts = hotkeyPrettyParts(currentHotkey);
  hotkeyKeys.innerHTML = '';
  parts.forEach((p, idx) => {
    if (idx > 0) hotkeyKeys.appendChild(document.createTextNode('+'));
    const k = document.createElement('kbd');
    k.textContent = p;
    hotkeyKeys.appendChild(k);
  });
}

function renderControls(state) {
  if (toggleBtnText) toggleBtnText.textContent = petVisible ? '隐藏桌宠' : '显示桌宠';
  sizeRange.value = String(state.displayHeight || 420);
  sizeVal.textContent = `${state.displayHeight || 420} px`;
  topCheck.checked = state.alwaysOnTop !== false;
  throughCheck.checked = !!state.clickThrough;
  if (breathCheck) breathCheck.checked = state.idleBreath !== false;
  if (edgePeekCheck) edgePeekCheck.checked = state.edgePeek !== false;
  if (fullscreenCheck) fullscreenCheck.checked = state.fullscreenAutoHide !== false;
  if (quoteCheck) quoteCheck.checked = state.quoteBubbles !== false;
  currentHotkey = state.hotkey || 'Alt+Super+P';
  renderHotkey();
  applyThemeUI();
}

function applyAgentStatuses(statuses) {
  if (!statuses || typeof statuses !== 'object') return;
  agentStatuses = statuses;
  detailAgentBtns.forEach((btn) => {
    const st = statuses[btn.dataset.agent];
    btn.classList.toggle('is-online', !!(st && st.running));
  });
  renderAgentsTab();
}

function renderAgentsTab() {
  agentsGrid.innerHTML = '';
  const list = agents && agents.length ? agents : [
    { id: 'codex', name: 'Codex', short: 'Codex', subtitle: 'OpenAI Codex', defaultDesc: 'codex:// 协议 · Store 应用回退', target: '' },
    { id: 'antg', name: 'Antigravity', short: 'ANTG', subtitle: 'ANTG IDE', defaultDesc: 'Antigravity.exe', target: '' },
    { id: 'dsh', name: 'DSH', short: 'DSH', subtitle: 'DeepSeek Harness', defaultDesc: 'http://127.0.0.1:3080 · dsh web', target: '' },
    { id: 'bot', name: 'Grok Bot', short: 'BOT', subtitle: 'Desktop Bot', defaultDesc: 'grokbot:// 协议 · Grok Bot.exe', target: '' },
  ];

  list.forEach((ag) => {
    const st = agentStatuses[ag.id];
    const online = !!(st && st.running);

    const card = document.createElement('div');
    card.className = 'agent-card';

    const top = document.createElement('div');
    top.className = 'agent-card-top';
    const ico = document.createElement('span');
    ico.className = 'agent-card-ico';
    ico.appendChild(agentSvg(ag.id));
    const title = document.createElement('div');
    title.className = 'agent-card-title';
    const strong = document.createElement('strong');
    strong.textContent = ag.name;
    const small = document.createElement('small');
    small.textContent = `${ag.short} · ${ag.subtitle}`;
    title.append(strong, small);

    const liveBadge = document.createElement('span');
    liveBadge.className = 'agent-live-badge' + (online ? ' is-online' : '');
    const liveDot = document.createElement('i');
    liveDot.className = 'live-dot';
    const liveText = document.createElement('span');
    liveText.textContent = (st && st.label) || (online ? '运行中' : '未启动');
    liveBadge.append(liveDot, liveText);

    const launchBtn = document.createElement('button');
    launchBtn.type = 'button';
    launchBtn.className = 'btn primary compact';
    launchBtn.textContent = online ? '打开' : '启动';
    top.append(ico, title, liveBadge, launchBtn);

    const desc = document.createElement('p');
    desc.className = 'agent-default-desc';
    desc.textContent = `默认方式：${ag.defaultDesc}`;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'agent-target-input';
    input.value = ag.target || '';
    input.placeholder = '留空自动探测，或填写自定义 .exe / .lnk / 协议路径';

    const actions = document.createElement('div');
    actions.className = 'agent-card-actions';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn compact';
    saveBtn.textContent = '保存路径';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn ghost compact';
    resetBtn.textContent = '恢复自动';
    actions.append(saveBtn, resetBtn);

    const msg = document.createElement('p');
    msg.className = 'agent-card-msg';

    launchBtn.addEventListener('click', async () => {
      msg.textContent = '正在启动…';
      const res = await window.petAPI.openAgent(ag.id);
      if (res && res.ok) msg.textContent = `已唤起（${res.via || 'ok'}）`;
      else msg.textContent = (res && res.error) || '启动失败，请检查路径';
    });

    saveBtn.addEventListener('click', async () => {
      const res = await window.petAPI.saveAgentConfig({ id: ag.id, target: input.value.trim() });
      msg.textContent = res && res.ok ? '已保存设置' : ((res && res.error) || '保存失败');
    });

    resetBtn.addEventListener('click', async () => {
      input.value = '';
      const res = await window.petAPI.saveAgentConfig({ id: ag.id, target: '' });
      msg.textContent = res && res.ok ? '已恢复默认自动探测' : '重置失败';
    });

    card.append(top, desc, input, actions, msg);
    agentsGrid.appendChild(card);
  });
}

function onState(data) {
  roster = data.roster || [];
  index = data.index || 0;
  variantIndex = data.variantIndex || 0;
  petVisible = !!data.petVisible;
  theme = data.theme === 'paper' ? 'paper' : 'ink';
  favorites = Array.isArray(data.favorites) ? data.favorites : [];
  agents = Array.isArray(data.agents) ? data.agents : [];
  renderHero();
  renderControls(data);
  renderGrid();
  renderAgentsTab();
}

/* ---------- Hotkey Recorder ---------- */
function keyEventToAccelerator(e) {
  const mods = [];
  if (e.ctrlKey) mods.push('CommandOrControl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  const ignore = ['Control', 'Alt', 'Shift', 'Meta', 'OS', 'Process', 'Unidentified'];
  if (ignore.includes(e.key)) return null;
  if (!mods.length) return null;
  let mainKey = e.key;
  if (/^[a-z]$/i.test(mainKey)) mainKey = mainKey.toUpperCase();
  else if (mainKey === ' ') mainKey = 'Space';
  else if (mainKey.startsWith('Arrow')) mainKey = mainKey.slice(5);
  return [...mods, mainKey].join('+');
}

function stopHotkeyRecording(msg) {
  recordingHotkey = false;
  hotkeyRecordBtn.textContent = '修改热键';
  if (msg) hotkeyStatus.textContent = msg;
}

hotkeyRecordBtn.addEventListener('click', () => {
  if (recordingHotkey) {
    stopHotkeyRecording('已取消修改热键');
    return;
  }
  recordingHotkey = true;
  hotkeyRecordBtn.textContent = '请按下新组合键…';
  hotkeyStatus.textContent = '正在监听按键：请同时按下修饰键（Ctrl/Alt/Shift/Win）+ 字母或数字，按 Esc 取消';
});

hotkeyResetBtn.addEventListener('click', async () => {
  stopHotkeyRecording();
  const res = await window.petAPI.setHotkey('Alt+Super+P');
  if (res && res.ok) {
    currentHotkey = res.hotkey;
    renderHotkey();
    hotkeyStatus.textContent = '已恢复默认热键 Alt+Win+P';
  } else {
    hotkeyStatus.textContent = (res && res.error) || '默认热键被占用';
  }
});

document.addEventListener('keydown', async (e) => {
  if (recordingHotkey) {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      stopHotkeyRecording('已取消修改');
      return;
    }
    const accel = keyEventToAccelerator(e);
    if (!accel) return;
    const res = await window.petAPI.setHotkey(accel);
    if (res && res.ok) {
      currentHotkey = res.hotkey;
      renderHotkey();
      stopHotkeyRecording('热键已生效');
    } else {
      stopHotkeyRecording((res && res.error) || '热键注册失败');
    }
    return;
  }
  if (e.key === 'Escape' && addSession) closeAddModal();
});

/* ---------- Add / Rename Modal ---------- */
function resetAddModal() {
  addSession = null;
  addNameInput.value = '';
  addLabelInput.value = '';
  addFileName.textContent = '未选择文件';
  addFileName.classList.remove('has-file');
  addPreview.removeAttribute('src');
  addPreview.classList.remove('show');
  addError.textContent = '';
  addConfirmBtn.disabled = false;
  addConfirmBtn.textContent = '添加';
  if (addFileField) addFileField.hidden = false;
  addNameInput.readOnly = false;
}

function openAddModal(mode) {
  resetAddModal();
  addSession = { mode, imagePath: null };
  if (addFileField) addFileField.hidden = false;
  addConfirmBtn.textContent = '添加';
  if (mode === 'variant') {
    const ch = currentChar();
    if (!ch) addError.textContent = '请先选择一个角色';
    addTitle.textContent = '添加造型 / 衣服';
    addSub.textContent = ch
      ? `为「${ch.name}」追加一套造型，PNG 会保存到本机自定义库`
      : '请先选择角色，再添加造型';
    addNameLabel.textContent = '角色';
    addNameInput.value = ch ? ch.name : '';
    addNameInput.readOnly = true;
    addLabelField.hidden = false;
    addLabelInput.value = '';
  } else {
    addTitle.textContent = '添加角色';
    addSub.textContent = '选择一张透明底 PNG 立绘，将保存到本机自定义库并出现在画廊';
    addNameLabel.textContent = '角色名称';
    addNameInput.readOnly = false;
    addNameInput.placeholder = '例如：李清虹';
    addLabelField.hidden = false;
    addLabelInput.value = '默认';
  }
  addModal.hidden = false;
  setTimeout(() => {
    if (mode === 'character') addNameInput.focus();
    else addLabelInput.focus();
  }, 30);
}

function openRenameCharacterModal(ch) {
  const target = ch || currentChar();
  if (!target || !target.custom) return;
  resetAddModal();
  addSession = { mode: 'rename-character', imagePath: null };
  if (addFileField) addFileField.hidden = true;
  addTitle.textContent = '修改角色名称';
  addSub.textContent = '仅自定义角色可改名；内置角色名称保持原样';
  addNameLabel.textContent = '角色名称';
  addNameInput.readOnly = false;
  addNameInput.value = target.name || '';
  addLabelField.hidden = true;
  addConfirmBtn.textContent = '保存';
  addModal.hidden = false;
  setTimeout(() => addNameInput.focus(), 30);
}

function openRenameVariantModal(vIdx, currentLabel) {
  const ch = currentChar();
  if (!ch) return;
  const vv = (ch.variants || [])[vIdx];
  if (!vv || (!vv.custom && !ch.custom)) return;
  resetAddModal();
  addSession = { mode: 'rename-variant', imagePath: null, variantIndex: vIdx };
  if (addFileField) addFileField.hidden = true;
  addTitle.textContent = '修改造型名称';
  addSub.textContent = `角色「${ch.name}」的自定义造型`;
  addNameLabel.textContent = '角色';
  addNameInput.value = ch.name;
  addNameInput.readOnly = true;
  addLabelField.hidden = false;
  addLabelInput.value = currentLabel || vv.label || '';
  addConfirmBtn.textContent = '保存';
  addModal.hidden = false;
  setTimeout(() => addLabelInput.focus(), 30);
}

function closeAddModal() {
  addModal.hidden = true;
  resetAddModal();
}

async function pickAddImage() {
  addError.textContent = '';
  if (!window.petAPI || typeof window.petAPI.pickImage !== 'function') {
    addError.textContent = '当前环境无法选择文件';
    return;
  }
  try {
    const res = await window.petAPI.pickImage();
    if (!res || !res.path) return;
    addSession.imagePath = res.path;
    addFileName.textContent = res.name || res.path.split(/[/\\]/).pop();
    addFileName.classList.add('has-file');
    if (res.dataUrl) {
      addPreview.src = res.dataUrl;
      addPreview.classList.add('show');
    }
  } catch (err) {
    addError.textContent = '选择图片失败';
  }
}

async function confirmAdd() {
  addError.textContent = '';
  if (!addSession) return;
  addConfirmBtn.disabled = true;
  try {
    if (addSession.mode === 'rename-character') {
      const ch = currentChar();
      const name = (addNameInput.value || '').trim();
      if (!ch || !ch.custom || !name) {
        addError.textContent = !name ? '请填写角色名称' : '仅自定义角色可改名';
        addConfirmBtn.disabled = false;
        return;
      }
      const res = await window.petAPI.renameCharacter({ charId: ch.id, name });
      if (!res || !res.ok) {
        addError.textContent = (res && res.error) || '改名失败';
        addConfirmBtn.disabled = false;
        return;
      }
      closeAddModal();
      return;
    }
    if (addSession.mode === 'rename-variant') {
      const ch = currentChar();
      const label = (addLabelInput.value || '').trim();
      if (!ch || !label) {
        addError.textContent = !label ? '请填写造型名称' : '请先选择角色';
        addConfirmBtn.disabled = false;
        return;
      }
      const res = await window.petAPI.renameVariant({
        charId: ch.id,
        variantIndex: addSession.variantIndex,
        label,
      });
      if (!res || !res.ok) {
        addError.textContent = (res && res.error) || '改名失败';
        addConfirmBtn.disabled = false;
        return;
      }
      closeAddModal();
      return;
    }

    const imagePath = addSession.imagePath;
    if (!imagePath) {
      addError.textContent = '请先选择 PNG 立绘';
      addConfirmBtn.disabled = false;
      return;
    }
    if (addSession.mode === 'character') {
      const name = (addNameInput.value || '').trim();
      if (!name) {
        addError.textContent = '请填写角色名称';
        addConfirmBtn.disabled = false;
        return;
      }
      const label = (addLabelInput.value || '').trim() || '默认';
      const res = await window.petAPI.addCharacter({ name, label, imagePath });
      if (!res || !res.ok) {
        addError.textContent = (res && res.error) || '添加失败';
        addConfirmBtn.disabled = false;
        return;
      }
    } else {
      const ch = currentChar();
      const label = (addLabelInput.value || '').trim();
      if (!ch || !label) {
        addError.textContent = !label ? '请填写造型名称' : '请先选择角色';
        addConfirmBtn.disabled = false;
        return;
      }
      const res = await window.petAPI.addVariant({ charId: ch.id, label, imagePath });
      if (!res || !res.ok) {
        addError.textContent = (res && res.error) || '添加失败';
        addConfirmBtn.disabled = false;
        return;
      }
    }
    closeAddModal();
  } catch (err) {
    addError.textContent = '操作失败：' + (err && err.message ? err.message : '未知错误');
    addConfirmBtn.disabled = false;
  }
}

/* ---------- Events ---------- */
navItems.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

filterPills.forEach((btn) => {
  btn.addEventListener('click', () => {
    activeFilter = btn.dataset.filter;
    filterPills.forEach((b) => b.classList.toggle('is-active', b === btn));
    renderGrid();
  });
});

searchEl.addEventListener('input', () => {
  query = searchEl.value || '';
  renderGrid();
});

if (detailFavBtn) {
  detailFavBtn.addEventListener('click', () => {
    const ch = currentChar();
    if (ch) window.petAPI.toggleFavorite(ch.id);
  });
}

if (detailShowBtn) {
  detailShowBtn.addEventListener('click', () => {
    window.petAPI.showPet();
  });
}

detailAgentBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    window.petAPI.openAgent(btn.dataset.agent);
  });
});

themeToggleBtn.addEventListener('click', () => {
  window.petAPI.setTheme(theme === 'paper' ? 'ink' : 'paper');
});
themeOptInk.addEventListener('click', () => window.petAPI.setTheme('ink'));
themeOptPaper.addEventListener('click', () => window.petAPI.setTheme('paper'));

let sizeTimer = null;
sizeRange.addEventListener('input', () => {
  sizeVal.textContent = `${sizeRange.value} px`;
  clearTimeout(sizeTimer);
  sizeTimer = setTimeout(() => {
    window.petAPI.setHeight(Number(sizeRange.value));
  }, 80);
});

topCheck.addEventListener('change', () => window.petAPI.setAlwaysOnTop(topCheck.checked));
throughCheck.addEventListener('change', () => window.petAPI.setClickThrough(throughCheck.checked));
if (breathCheck) breathCheck.addEventListener('change', () => window.petAPI.setIdleBreath(breathCheck.checked));
if (edgePeekCheck) edgePeekCheck.addEventListener('change', () => window.petAPI.setEdgePeek(edgePeekCheck.checked));
if (fullscreenCheck) fullscreenCheck.addEventListener('change', () => window.petAPI.setFullscreenAutoHide(fullscreenCheck.checked));
if (quoteCheck) quoteCheck.addEventListener('change', () => window.petAPI.setQuoteBubbles(quoteCheck.checked));

addCharBtn.addEventListener('click', () => openAddModal('character'));
if (renameCharBtn) renameCharBtn.addEventListener('click', () => openRenameCharacterModal());
addCloseBtn.addEventListener('click', closeAddModal);
addCancelBtn.addEventListener('click', closeAddModal);
addPickBtn.addEventListener('click', pickAddImage);
addConfirmBtn.addEventListener('click', confirmAdd);
addModal.addEventListener('click', (e) => {
  if (e.target === addModal) closeAddModal();
});

toggleBtn.addEventListener('click', () => window.petAPI.togglePet());
quitBtn.addEventListener('click', () => window.petAPI.quit());
minBtn.addEventListener('click', () => window.petAPI.minimizeManager());
closeBtn.addEventListener('click', () => window.petAPI.minimizeManager());

window.petAPI.getState().then(onState);
window.petAPI.onManagerState(onState);
if (typeof window.petAPI.getAgentStatuses === 'function') {
  window.petAPI.getAgentStatuses().then(applyAgentStatuses).catch(() => {});
}
if (typeof window.petAPI.onAgentStatuses === 'function') {
  window.petAPI.onAgentStatuses(applyAgentStatuses);
}
