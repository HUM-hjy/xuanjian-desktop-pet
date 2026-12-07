'use strict';

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  ipcMain,
  screen,
  shell,
  dialog,
  powerSaveBlocker,
  Notification,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { spawn, execSync, execFile } = require('child_process');
const toolsLogic = require('./tools-logic');
const hardware = require('./hardware');
const displays = require('./displays');
const agents = require('./agents');
const fullscreen = require('./fullscreen');
const formatStats = require('./format-stats');

const DEFAULT_HEIGHT = 420;
const DEFAULT_HOTKEY = 'Alt+Super+P';
const FALLBACK_HOTKEY = 'CommandOrControl+Shift+P';

function appRoot() {
  if (app.isPackaged) return process.resourcesPath;
  return path.join(__dirname, '..');
}

function assetsDir() {
  return path.join(appRoot(), 'assets');
}

function charactersPath() {
  if (app.isPackaged) {
    const external = path.join(process.resourcesPath, 'characters.json');
    if (fs.existsSync(external)) return external;
    return path.join(app.getAppPath(), 'characters.json');
  }
  return path.join(__dirname, '..', 'characters.json');
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function customRoot() {
  return path.join(app.getPath('userData'), 'custom');
}

function customAssetsDir() {
  return path.join(customRoot(), 'assets');
}

function customRosterPath() {
  return path.join(customRoot(), 'roster.json');
}

/** Deep-link into the Grok Bot desktop app (registered as grokbot:// on Windows). */
const DEFAULT_GROK_BOT_URI = 'grokbot://';

function normalizeGrokBotUri(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return DEFAULT_GROK_BOT_URI;
  const v = raw.trim();
  if (/^grokbot:/i.test(v)) return v;
  // Legacy settings may still hold grok.com / x.com — ignore those
  return DEFAULT_GROK_BOT_URI;
}

function parseExeFromRegCommand(cmd) {
  if (!cmd || typeof cmd !== 'string') return null;
  const m = cmd.match(/"([^"]+\.exe)"/i) || cmd.match(/([^\s"]+\.exe)/i);
  return m ? m[1] : null;
}

function findGrokBotExeWin() {
  if (process.platform !== 'win32') return null;
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(local, 'Programs', 'Grok Bot', 'Grok Bot.exe'),
    path.join(local, 'Programs', 'grok-bot', 'Grok Bot.exe'),
    path.join(local, 'Grok Bot', 'Grok Bot.exe'),
  ];
  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch (_) {}
  }
  const regKeys = [
    'HKCU\\Software\\Classes\\grokbot\\shell\\open\\command',
    'HKLM\\Software\\Classes\\grokbot\\shell\\open\\command',
  ];
  for (const key of regKeys) {
    try {
      const out = execSync(`reg query "${key}" /ve`, { encoding: 'utf8', windowsHide: true });
      const line = out.split(/\r?\n/).find((l) => /REG_SZ/i.test(l));
      if (!line) continue;
      const idx = line.toUpperCase().lastIndexOf('REG_SZ');
      const val = idx >= 0 ? line.slice(idx + 6).trim() : '';
      const exe = parseExeFromRegCommand(val);
      if (exe && fs.existsSync(exe)) return exe;
    } catch (_) {}
  }
  return null;
}

function ensureCustomDirs() {
  fs.mkdirSync(customAssetsDir(), { recursive: true });
}

function loadCustomRoster() {
  try {
    const p = customRosterPath();
    if (!fs.existsSync(p)) return { characters: [], extraVariants: {} };
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    return {
      characters: Array.isArray(data.characters) ? data.characters : [],
      extraVariants:
        data.extraVariants && typeof data.extraVariants === 'object'
          ? data.extraVariants
          : {},
    };
  } catch (err) {
    console.warn('loadCustomRoster failed', err);
    return { characters: [], extraVariants: {} };
  }
}

function saveCustomRoster(data) {
  ensureCustomDirs();
  fs.writeFileSync(customRosterPath(), JSON.stringify(data, null, 2), 'utf8');
}

function copyImageToCustom(srcPath, destName) {
  ensureCustomDirs();
  const ext = path.extname(srcPath).toLowerCase() || '.png';
  const safeExt = ['.png', '.webp', '.jpg', '.jpeg'].includes(ext) ? ext : '.png';
  const fileName = destName.endsWith(safeExt) ? destName : destName + safeExt;
  const dest = path.join(customAssetsDir(), fileName);
  fs.copyFileSync(srcPath, dest);
  return fileName;
}

/** @type {BrowserWindow|null} */
let petWin = null;
/** @type {BrowserWindow|null} */
let managerWin = null;
/** @type {Tray|null} */
let tray = null;
/** @type {object[]} */
let roster = [];
let currentIndex = 0;
let currentVariant = 0;
let petVisible = true;
let alwaysOnTop = true;
let clickThrough = false;
let displayHeight = DEFAULT_HEIGHT;
let hotkey = DEFAULT_HOTKEY;
let activeHotkey = null;
let suppressPersist = false;
/** @type {Record<string, {ox:number, oy:number, scale:number}>} */
let avatarCrops = {};
let grokBotUri = DEFAULT_GROK_BOT_URI;
let theme = 'ink';
/** @type {string[]} */
let favorites = [];
/** @type {Record<string, {target?: string}>} */
let agentConfigs = {};
let idleBreath = true;
let edgePeek = true;
let fullscreenAutoHide = true;
let quoteBubbles = true;
let hiddenByFullscreen = false;
let fullscreenWatcher = null;
let agentStatusTimer = null;
let agentPanelOpen = false;
let lastAgentStatuses = null;

function toAssetUrl(absPath) {
  return pathToFileURL(absPath).href;
}

function resolvePetFile(fileName) {
  if (!fileName) return null;
  const custom = path.join(customAssetsDir(), fileName);
  if (fs.existsSync(custom)) return custom;
  const abs = path.join(assetsDir(), fileName);
  if (fs.existsSync(abs)) return abs;
  const alt = path.join(__dirname, '..', 'assets', fileName);
  if (fs.existsSync(alt)) return alt;
  return null;
}

function pushVariant(variants, item, v, isCustom) {
  const fileName = path.basename((v && (v.file || v.pet)) || '');
  if (!fileName) return;
  const abs = resolvePetFile(fileName);
  if (!abs) return;
  variants.push({
    label: (v && v.label) || item.name,
    file: fileName,
    pet: abs,
    petUrl: toAssetUrl(abs),
    custom: !!isCustom,
  });
}

function loadRoster() {
  const raw = JSON.parse(fs.readFileSync(charactersPath(), 'utf8'));
  const custom = loadCustomRoster();
  const list = [];
  for (const item of raw) {
    const variants = [];
    const base = Array.isArray(item.variants) ? item.variants : [];
    for (const v of base) pushVariant(variants, item, v, false);
    if (!variants.length && item.pet) {
      pushVariant(variants, item, { label: item.title || item.name, file: item.pet }, false);
    }
    const extras = custom.extraVariants[item.id || item.name];
    if (Array.isArray(extras)) {
      for (const ev of extras) pushVariant(variants, item, ev, true);
    }
    if (!variants.length) continue;
    list.push({
      id: item.id || item.name,
      name: item.name,
      title: item.title || '',
      variants,
      custom: false,
      builtinVariantCount: base.length || (item.pet ? 1 : 0),
    });
  }
  for (const item of custom.characters) {
    const variants = [];
    const vs = Array.isArray(item.variants) ? item.variants : [];
    for (const v of vs) pushVariant(variants, item, v, true);
    if (!variants.length) continue;
    list.push({
      id: item.id || item.name,
      name: item.name,
      title: item.title || '',
      variants,
      custom: true,
      builtinVariantCount: 0,
    });
  }
  return list;
}

function reloadRosterKeepSelection() {
  const prevId = roster[currentIndex] ? roster[currentIndex].id : null;
  const prevVariant = currentVariant;
  roster = loadRoster();
  if (prevId) {
    const idx = roster.findIndex((c) => c.id === prevId);
    if (idx >= 0) {
      currentIndex = idx;
      const ch = roster[currentIndex];
      currentVariant = Math.min(prevVariant, Math.max(0, ch.variants.length - 1));
    } else {
      currentIndex = Math.min(currentIndex, Math.max(0, roster.length - 1));
      currentVariant = 0;
    }
  }
}

function defaultSettings() {
  return {
    characterId: null,
    variantIndex: 0,
    displayHeight: DEFAULT_HEIGHT,
    petVisible: true,
    alwaysOnTop: true,
    clickThrough: false,
    hotkey: DEFAULT_HOTKEY,
    position: null,
    avatarCrops: {},
    grokBotUri: DEFAULT_GROK_BOT_URI,
    theme: 'ink',
    favorites: [],
    agentConfigs: {},
    idleBreath: true,
    edgePeek: true,
    fullscreenAutoHide: true,
    quoteBubbles: true,
  };
}

function loadSettings() {
  try {
    const p = settingsPath();
    if (!fs.existsSync(p)) return defaultSettings();
    return { ...defaultSettings(), ...JSON.parse(fs.readFileSync(p, 'utf8')) };
  } catch {
    return defaultSettings();
  }
}

function saveSettings() {
  if (suppressPersist) return;
  try {
    const ch = roster[currentIndex];
    let position = null;
    if (petWin && !petWin.isDestroyed()) {
      const [x, y] = petWin.getPosition();
      position = { x, y };
    }
    const data = {
      characterId: ch ? ch.id : null,
      variantIndex: currentVariant,
      displayHeight,
      petVisible,
      alwaysOnTop,
      clickThrough,
      hotkey,
      position,
      avatarCrops,
      grokBotUri: normalizeGrokBotUri(grokBotUri),
      theme,
      favorites,
      agentConfigs,
      idleBreath,
      edgePeek,
      fullscreenAutoHide,
      quoteBubbles,
    };
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.warn('saveSettings failed', err);
  }
}

function applySettings(s) {
  displayHeight = Math.max(180, Math.min(720, Number(s.displayHeight) || DEFAULT_HEIGHT));
  petVisible = s.petVisible !== false;
  alwaysOnTop = s.alwaysOnTop !== false;
  clickThrough = !!s.clickThrough;
  hotkey = s.hotkey || DEFAULT_HOTKEY;
  currentVariant = Math.max(0, Number(s.variantIndex) || 0);
  avatarCrops = (s.avatarCrops && typeof s.avatarCrops === 'object') ? s.avatarCrops : {};
  theme = s.theme === 'paper' ? 'paper' : 'ink';
  favorites = Array.isArray(s.favorites)
    ? Array.from(new Set(s.favorites.filter((x) => typeof x === 'string' && x)))
    : [];
  agentConfigs = agents.normalizeSavedAgentConfigs(s.agentConfigs);
  idleBreath = s.idleBreath !== false;
  edgePeek = s.edgePeek !== false;
  fullscreenAutoHide = s.fullscreenAutoHide !== false;
  quoteBubbles = s.quoteBubbles !== false;
  // Prefer grokBotUri; fall back to legacy grokUrl only if it is already a grokbot: link
  if (typeof s.grokBotUri === 'string' && s.grokBotUri.trim()) {
    grokBotUri = normalizeGrokBotUri(s.grokBotUri);
  } else if (typeof s.grokUrl === 'string' && /^grokbot:/i.test(s.grokUrl.trim())) {
    grokBotUri = normalizeGrokBotUri(s.grokUrl);
  } else {
    grokBotUri = DEFAULT_GROK_BOT_URI;
  }
  if (s.characterId && roster.length) {
    const idx = roster.findIndex((c) => c.id === s.characterId);
    if (idx >= 0) currentIndex = idx;
  }
  const ch = roster[currentIndex];
  if (ch) {
    currentVariant = Math.min(currentVariant, ch.variants.length - 1);
  }
  return s;
}

function currentVariantObj() {
  const ch = roster[currentIndex];
  if (!ch) return null;
  const vs = ch.variants;
  const i = Math.min(Math.max(0, currentVariant), vs.length - 1);
  return vs[i];
}

function rosterPublic() {
  return roster.map((c, i) => ({
    index: i,
    id: c.id,
    name: c.name,
    title: c.title,
    custom: !!c.custom,
    petUrl: (c.variants[0] && c.variants[0].petUrl) || '',
    variantCount: c.variants.length,
    builtinVariantCount: c.builtinVariantCount || 0,
    variants: c.variants.map((v, vi) => ({
      index: vi,
      label: v.label,
      petUrl: v.petUrl,
      custom: !!v.custom,
    })),
  }));
}

function publicState() {
  const ch = roster[currentIndex];
  const v = currentVariantObj();
  return {
    roster: rosterPublic(),
    index: currentIndex,
    variantIndex: currentVariant,
    petVisible,
    alwaysOnTop,
    clickThrough,
    displayHeight,
    hotkey: activeHotkey || hotkey,
    avatarCrops,
    grokBotUri,
    theme,
    favorites,
    agents: agents.mergeAgentConfigs(agentConfigs),
    idleBreath,
    edgePeek,
    fullscreenAutoHide,
    quoteBubbles,
    character: ch
      ? {
          id: ch.id,
          name: ch.name,
          title: ch.title,
          petUrl: v ? v.petUrl : '',
          variantLabel: v ? v.label : '',
          variantCount: ch.variants.length,
        }
      : null,
  };
}

function sendPetState() {
  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send('pet:state', publicState());
  }
}

function sendManagerState() {
  if (managerWin && !managerWin.isDestroyed()) {
    managerWin.webContents.send('manager:state', publicState());
  }
}

function broadcast() {
  sendPetState();
  sendManagerState();
  updateTray();
  saveSettings();
}

function applyPetWindowFlags() {
  if (!petWin || petWin.isDestroyed()) return;
  petWin.setAlwaysOnTop(!!alwaysOnTop, alwaysOnTop ? 'screen-saver' : 'normal');
  try {
    if (clickThrough) {
      petWin.setIgnoreMouseEvents(true, { forward: true });
    } else {
      petWin.setIgnoreMouseEvents(false);
    }
  } catch (_) {}
}

function createPetWindow(savedPos) {
  const wa = screen.getPrimaryDisplay().workArea;
  const initW = 320;
  const initH = displayHeight + 56;
  let x = Math.max(wa.x, wa.x + wa.width - 360);
  let y = Math.max(wa.y, wa.y + wa.height - displayHeight - 100);
  if (savedPos && Number.isFinite(savedPos.x) && Number.isFinite(savedPos.y)) {
    x = savedPos.x;
    y = savedPos.y;
  }
  petWin = new BrowserWindow({
    width: initW,
    height: initH,
    x,
    y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: alwaysOnTop,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      webSecurity: false,
    },
  });
  applyPetWindowFlags();
  try {
    petWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch (_) {}
  petWin.loadFile(path.join(__dirname, 'pet.html'));
  petWin.on('closed', () => {
    petWin = null;
  });
  petWin.on('moved', () => saveSettings());
  petWin.once('ready-to-show', () => {
    sendPetState();
    broadcastTools();
    if (petVisible) petWin.showInactive();
    else petWin.hide();
  });
}

function createManagerWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  const w = 1080;
  const h = 740;
  managerWin = new BrowserWindow({
    width: w,
    height: h,
    minWidth: 880,
    minHeight: 600,
    x: Math.round(wa.x + (wa.width - w) / 2),
    y: Math.round(wa.y + (wa.height - h) / 3),
    frame: false,
    title: '玄鉴仙族 · 角色库',
    backgroundColor: theme === 'paper' ? '#f5efe2' : '#0e0c0a',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
  });
  managerWin.loadFile(path.join(__dirname, 'manager.html'));
  managerWin.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      managerWin.hide();
    }
  });
  managerWin.on('closed', () => {
    managerWin = null;
  });
}

function showManager() {
  if (!managerWin || managerWin.isDestroyed()) createManagerWindow();
  sendManagerState();
  managerWin.show();
  managerWin.focus();
  refreshAgentStatuses();
}

function showPet() {
  if (!petWin || petWin.isDestroyed()) createPetWindow(null);
  hiddenByFullscreen = false;
  petVisible = true;
  petWin.show();
  applyPetWindowFlags();
  broadcast();
}

function hidePet() {
  hiddenByFullscreen = false;
  if (petWin && !petWin.isDestroyed()) petWin.hide();
  petVisible = false;
  broadcast();
}

function togglePet() {
  if (petVisible && petWin && petWin.isVisible()) hidePet();
  else {
    showPet();
    if (petWin) petWin.focus();
  }
}

function focusPet() {
  showPet();
  if (petWin) {
    petWin.show();
    petWin.focus();
  }
}

let agentProbeBusy = false;

async function refreshAgentStatuses() {
  if (agentProbeBusy) return lastAgentStatuses;
  agentProbeBusy = true;
  try {
    const res = await agents.probeAgentStatuses();
    lastAgentStatuses = res;
    if (petWin && !petWin.isDestroyed()) petWin.webContents.send('agents:status', res);
    if (managerWin && !managerWin.isDestroyed()) managerWin.webContents.send('agents:status', res);
    return res;
  } catch (_) {
    return lastAgentStatuses;
  } finally {
    agentProbeBusy = false;
  }
}

function syncFullscreenWatcher() {
  if (!fullscreenAutoHide) {
    if (fullscreenWatcher) fullscreenWatcher.stop();
    if (hiddenByFullscreen) {
      hiddenByFullscreen = false;
      if (petVisible && petWin && !petWin.isDestroyed()) petWin.showInactive();
    }
    return;
  }
  if (!fullscreenWatcher) {
    fullscreenWatcher = fullscreen.createFullscreenWatcher({
      ignorePid: process.pid,
      intervalMs: 1500,
      onChange: (isFs) => {
        if (!fullscreenAutoHide || !petWin || petWin.isDestroyed()) return;
        if (isFs) {
          if (petVisible && petWin.isVisible()) {
            hiddenByFullscreen = true;
            petWin.hide();
          }
        } else if (hiddenByFullscreen) {
          hiddenByFullscreen = false;
          if (petVisible) {
            petWin.showInactive();
            applyPetWindowFlags();
          }
        }
      },
    });
  }
  fullscreenWatcher.start();
}

function setCharacter(index, variantIndex) {
  if (!roster.length) return;
  currentIndex = ((index % roster.length) + roster.length) % roster.length;
  const ch = roster[currentIndex];
  if (typeof variantIndex === 'number') {
    currentVariant = Math.max(0, Math.min(variantIndex, ch.variants.length - 1));
  } else {
    currentVariant = Math.min(currentVariant, ch.variants.length - 1);
  }
  broadcast();
  showPet();
}

function setVariant(variantIndex) {
  const ch = roster[currentIndex];
  if (!ch) return;
  currentVariant = ((variantIndex % ch.variants.length) + ch.variants.length) % ch.variants.length;
  broadcast();
  showPet();
}

function nextVariant() {
  const ch = roster[currentIndex];
  if (!ch || ch.variants.length < 2) {
    setCharacter(currentIndex + 1, 0);
    return;
  }
  setVariant(currentVariant + 1);
}

function setDisplayHeight(h) {
  displayHeight = Math.max(180, Math.min(720, Math.round(h)));
  broadcast();
}

function setAlwaysOnTop(v) {
  alwaysOnTop = !!v;
  applyPetWindowFlags();
  broadcast();
}

function setClickThrough(v) {
  clickThrough = !!v;
  applyPetWindowFlags();
  broadcast();
}

function setTheme(v) {
  theme = v === 'paper' ? 'paper' : 'ink';
  if (managerWin && !managerWin.isDestroyed()) {
    try { managerWin.setBackgroundColor(theme === 'paper' ? '#f5efe2' : '#0e0c0a'); } catch (_) {}
  }
  broadcast();
}

function toggleFavorite(charId) {
  if (!charId || typeof charId !== 'string') return;
  if (favorites.includes(charId)) favorites = favorites.filter((id) => id !== charId);
  else favorites = [...favorites, charId];
  broadcast();
}

function openPetPanel(panelName) {
  if (!panelName) return;
  showPet();
  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send('pet:open-panel', String(panelName));
  }
}

function ensurePetOnScreen() {
  if (!petWin || petWin.isDestroyed()) return;
  try {
    const b = petWin.getBounds();
    const displaysList = screen.getAllDisplays();
    let visibleArea = 0;
    for (const d of displaysList) {
      const wa = d.workArea;
      const ix = Math.max(0, Math.min(b.x + b.width, wa.x + wa.width) - Math.max(b.x, wa.x));
      const iy = Math.max(0, Math.min(b.y + b.height, wa.y + wa.height) - Math.max(b.y, wa.y));
      visibleArea += ix * iy;
    }
    if (visibleArea >= 400) return;
    const wa = screen.getPrimaryDisplay().workArea;
    const x = Math.max(wa.x, wa.x + wa.width - b.width - 24);
    const y = Math.max(wa.y, wa.y + wa.height - b.height - 24);
    petWin.setPosition(Math.round(x), Math.round(y));
    saveSettings();
  } catch (err) {
    console.warn('ensurePetOnScreen failed', err);
  }
}

function getAnchorSide() {
  if (!petWin || petWin.isDestroyed()) return 'left';
  try {
    const b = petWin.getBounds();
    const disp = screen.getDisplayMatching(b);
    const wa = disp.workArea;
    const centerX = b.x + b.width / 2;
    return centerX > wa.x + wa.width / 2 ? 'left' : 'right';
  } catch (_) {
    return 'left';
  }
}

async function launchAgentById(id) {
  const cfg = agentConfigs[id] || {};
  const res = await agents.launchAgent(id, cfg, {
    platform: process.platform,
    env: process.env,
    existsSync: fs.existsSync,
    openExternal: (u) => shell.openExternal(u),
    openPath: (p) => shell.openPath(p),
    spawn: (cmd, args, opts) => {
      const child = spawn(cmd, args, opts);
      child.unref();
      return child;
    },
    execSync,
  });
  if (!res.ok && res.error) {
    emitLine(res.error, false);
  } else {
    setTimeout(() => { refreshAgentStatuses(); }, 1200);
  }
  return res;
}

async function openGrokBot() {
  return launchAgentById('bot');
}

function buildPomoMenuItems() {
  const st = tools && tools.status;
  const phaseLabel = tools && tools.phase === 'break' ? '休息' : '专注';
  const rem = tools ? formatStats.formatClock(tools.remainingMs) : '25:00';
  let toggleLabel = '开始专注';
  if (st === 'running') toggleLabel = `暂停${phaseLabel} (${rem})`;
  else if (st === 'paused') toggleLabel = `继续${phaseLabel} (${rem})`;
  else if (st === 'ended') toggleLabel = tools.phase === 'focus' ? '开始休息' : '再专注';
  const items = [
    { label: toggleLabel, click: () => { handleToolsAction({ type: 'toggle' }); } },
  ];
  if (st === 'running' || st === 'paused') {
    items.push({ label: '重置计时', click: () => { handleToolsAction({ type: 'restart' }); } });
  }
  items.push({ label: '打开番茄钟面板', click: () => openPetPanel('pomo') });
  return items;
}

function buildAgentsMenuItems() {
  return agents.defaultAgents().map((a) => ({
    label: `${a.name}（${a.short}）`,
    click: () => { launchAgentById(a.id); },
  }));
}

function showPetContextMenu() {
  const menu = Menu.buildFromTemplate([
    { label: '备忘录', click: () => openPetPanel('memo') },
    { label: '番茄钟', submenu: buildPomoMenuItems() },
    {
      label: '显示模式',
      submenu: [
        { label: '主屏（仅外接）', click: () => { handleToolsAction({ type: 'display', mode: 'external' }); } },
        { label: '双屏扩展', click: () => { handleToolsAction({ type: 'display', mode: 'extend' }); } },
        { type: 'separator' },
        { label: '性能与切屏面板', click: () => openPetPanel('desk') },
      ],
    },
    { label: '打开 AI 助手', submenu: buildAgentsMenuItems() },
    { type: 'separator' },
    { label: '打开角色库', click: () => showManager() },
    { label: '切换造型', click: () => nextVariant() },
    {
      label: petVisible ? '隐藏桌宠' : '显示桌宠',
      click: () => togglePet(),
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);
  if (petWin && !petWin.isDestroyed()) menu.popup({ window: petWin });
  else menu.popup();
}

function makeTrayIcon() {
  try {
    const v = currentVariantObj();
    if (!v) return nativeImage.createEmpty();
    const img = nativeImage.createFromPath(v.pet);
    if (img.isEmpty()) {
      const packed = path.join(__dirname, '..', 'build', 'icon.png');
      if (fs.existsSync(packed)) return nativeImage.createFromPath(packed).resize({ width: 32, height: 32 });
      return nativeImage.createEmpty();
    }
    return img.resize({ width: 32, height: 32, quality: 'best' });
  } catch {
    return nativeImage.createEmpty();
  }
}

let lastTrayMenuSig = '';

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: '打开角色库', click: () => showManager() },
    { label: '备忘录', click: () => openPetPanel('memo') },
    { label: '番茄钟', submenu: buildPomoMenuItems() },
    {
      label: '显示模式',
      submenu: [
        { label: '主屏（仅外接）', click: () => { handleToolsAction({ type: 'display', mode: 'external' }); } },
        { label: '双屏扩展', click: () => { handleToolsAction({ type: 'display', mode: 'extend' }); } },
      ],
    },
    { label: '打开 AI 助手', submenu: buildAgentsMenuItems() },
    { type: 'separator' },
    { label: petVisible ? '隐藏桌宠' : '显示桌宠', click: () => togglePet() },
    { label: '切换造型', click: () => nextVariant() },
    { label: '上一个角色', click: () => setCharacter(currentIndex - 1, 0) },
    { label: '下一个角色', click: () => setCharacter(currentIndex + 1, 0) },
    { type: 'separator' },
    {
      label: '贴边半藏（探头）',
      type: 'checkbox',
      checked: !!edgePeek,
      click: (item) => {
        edgePeek = !!item.checked;
        broadcast();
      },
    },
    {
      label: '全屏自动隐藏',
      type: 'checkbox',
      checked: !!fullscreenAutoHide,
      click: (item) => {
        fullscreenAutoHide = !!item.checked;
        syncFullscreenWatcher();
        broadcast();
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function updateTrayMenu(force) {
  if (!tray) return;
  const sig = `${petVisible ? 1 : 0}:${edgePeek ? 1 : 0}:${fullscreenAutoHide ? 1 : 0}:${tools ? tools.status : 'idle'}:${tools ? tools.phase : 'focus'}`;
  if (!force && sig === lastTrayMenuSig) return;
  lastTrayMenuSig = sig;
  tray.setContextMenu(buildTrayMenu());
}

function updateTray() {
  if (!tray) return;
  const ch = roster[currentIndex];
  const v = currentVariantObj();
  const tip = ch
    ? `玄鉴仙族 · ${ch.name}${v && v.label ? ' · ' + v.label : ''}`
    : '玄鉴仙族 · 虚拟宠物';
  tray.setToolTip(tip);
  const icon = makeTrayIcon();
  if (!icon.isEmpty()) tray.setImage(icon);
  updateTrayMenu(true);
}

function createTray() {
  let icon = makeTrayIcon();
  if (icon.isEmpty()) {
    const p = path.join(__dirname, '..', 'build', 'icon.png');
    if (fs.existsSync(p)) icon = nativeImage.createFromPath(p);
  }
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip('玄鉴仙族 · 虚拟宠物');
  updateTrayMenu(true);
  tray.on('click', () => showManager());
  tray.on('double-click', () => focusPet());
}

function registerHotkey() {
  globalShortcut.unregisterAll();
  activeHotkey = null;
  const candidates = [hotkey, DEFAULT_HOTKEY, FALLBACK_HOTKEY].filter(
    (v, i, a) => v && a.indexOf(v) === i
  );
  for (const accel of candidates) {
    try {
      const ok = globalShortcut.register(accel, () => focusPet());
      if (ok) {
        activeHotkey = accel;
        hotkey = accel;
        return accel;
      }
    } catch (err) {
      console.warn('hotkey failed', accel, err);
    }
  }
  return null;
}

function registerIpc() {
  ipcMain.handle('app:get-state', () => publicState());

  ipcMain.on('pet:open-manager', () => showManager());
  ipcMain.on('pet:context-menu', () => showPetContextMenu());
  ipcMain.on('pet:hide', () => hidePet());
  ipcMain.on('pet:next-variant', () => nextVariant());
  ipcMain.on('pet:resized', (_e, payload) => {
    if (!petWin || petWin.isDestroyed() || !payload) return;
    const w = Math.max(80, Math.round(payload.width || 80));
    const h = Math.max(80, Math.round(payload.height || 80));
    const dx = Number.isFinite(payload.dx) ? Math.round(payload.dx) : 0;
    let [x, y] = petWin.getPosition();
    if (dx) x += dx;
    const display = screen.getDisplayMatching({ x, y, width: w, height: h });
    const wa = display.workArea;
    if (x + w > wa.x + wa.width) x = Math.max(wa.x, wa.x + wa.width - w);
    if (y + h > wa.y + wa.height) y = Math.max(wa.y, wa.y + wa.height - h);
    if (x < wa.x) x = wa.x;
    if (y < wa.y) y = wa.y;
    petWin.setBounds({ x, y, width: w, height: h }, false);
  });
  ipcMain.handle('pet:get-anchor-side', () => getAnchorSide());
  ipcMain.on('pet:drag', (_e, { dx, dy }) => {
    if (!petWin || petWin.isDestroyed()) return;
    const [x, y] = petWin.getPosition();
    petWin.setPosition(Math.round(x + dx), Math.round(y + dy));
  });
  ipcMain.handle('pet:get-position', () => {
    if (!petWin || petWin.isDestroyed()) return { x: 0, y: 0 };
    const [x, y] = petWin.getPosition();
    return { x, y };
  });
  ipcMain.on('pet:move', (_e, { x, y }) => {
    if (!petWin || petWin.isDestroyed()) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    petWin.setPosition(Math.round(x), Math.round(y));
  });
  ipcMain.on('pet:next', () => setCharacter(currentIndex + 1, 0));
  ipcMain.on('pet:prev', () => setCharacter(currentIndex - 1, 0));

  ipcMain.on('manager:select', (_e, index) => setCharacter(index, 0));
  ipcMain.on('manager:set-variant', (_e, variantIndex) => setVariant(variantIndex));
  ipcMain.on('manager:toggle-pet', () => togglePet());
  ipcMain.on('manager:show-pet', () => showPet());
  ipcMain.on('manager:hide-pet', () => hidePet());
  ipcMain.on('manager:set-height', (_e, h) => setDisplayHeight(h));
  ipcMain.on('manager:set-always-on-top', (_e, v) => setAlwaysOnTop(v));
  ipcMain.on('manager:set-click-through', (_e, v) => setClickThrough(v));
  ipcMain.on('manager:set-idle-breath', (_e, v) => {
    idleBreath = !!v;
    broadcast();
  });
  ipcMain.on('manager:set-edge-peek', (_e, v) => {
    edgePeek = !!v;
    broadcast();
  });
  ipcMain.on('manager:set-fullscreen-auto-hide', (_e, v) => {
    fullscreenAutoHide = !!v;
    syncFullscreenWatcher();
    broadcast();
  });
  ipcMain.on('manager:set-quote-bubbles', (_e, v) => {
    quoteBubbles = !!v;
    broadcast();
  });
  ipcMain.handle('pet:check-edge-snap', () => {
    if (!edgePeek || !petWin || petWin.isDestroyed()) return { edge: null };
    try {
      const b = petWin.getBounds();
      const disp = screen.getDisplayMatching(b);
      const wa = disp.workArea;
      const edge = fullscreen.computeEdgeSnap(b, wa, 26);
      if (edge === 'left') {
        petWin.setPosition(Math.round(wa.x), b.y);
        saveSettings();
      } else if (edge === 'right') {
        petWin.setPosition(Math.round(wa.x + wa.width - b.width), b.y);
        saveSettings();
      }
      return { edge };
    } catch (_) {
      return { edge: null };
    }
  });
  ipcMain.on('pet:agents-panel-open', (_e, open) => {
    agentPanelOpen = !!open;
    if (agentPanelOpen) refreshAgentStatuses();
  });
  ipcMain.handle('app:get-agent-statuses', () => refreshAgentStatuses());
  ipcMain.on('manager:set-theme', (_e, v) => setTheme(v));
  ipcMain.on('manager:toggle-favorite', (_e, charId) => toggleFavorite(charId));
  ipcMain.handle('manager:set-hotkey', (_e, nextAccel) => {
    const accel = String(nextAccel || '').trim();
    if (!accel) return { ok: false, hotkey: activeHotkey || hotkey, error: '热键不能为空' };
    const prev = activeHotkey || hotkey;
    globalShortcut.unregisterAll();
    try {
      const ok = globalShortcut.register(accel, () => focusPet());
      if (ok) {
        hotkey = accel;
        activeHotkey = accel;
        broadcast();
        return { ok: true, hotkey: accel };
      }
    } catch (_) {}
    if (prev) {
      try {
        if (globalShortcut.register(prev, () => focusPet())) activeHotkey = prev;
      } catch (_) {}
    }
    return { ok: false, hotkey: activeHotkey || hotkey, error: '该热键已被系统或其它程序占用' };
  });
  ipcMain.handle('app:open-agent', (_e, id) => launchAgentById(id));
  ipcMain.handle('manager:save-agent-config', (_e, payload) => {
    const id = payload && typeof payload.id === 'string' ? payload.id.trim() : '';
    if (!agents.AGENT_DEFS.some((a) => a.id === id)) {
      return { ok: false, error: '未知助手' };
    }
    const target = payload && typeof payload.target === 'string' ? payload.target.trim() : '';
    const next = { ...agentConfigs };
    if (target) next[id] = { target };
    else delete next[id];
    agentConfigs = agents.normalizeSavedAgentConfigs(next);
    broadcast();
    return { ok: true, agents: agents.mergeAgentConfigs(agentConfigs) };
  });
  ipcMain.on('pet:set-ignore', (_e, ignore, meta) => {
    if (!petWin || petWin.isDestroyed()) return;
    const transparent = !!(meta && meta.transparent);
    try {
      if (!ignore) {
        petWin.setIgnoreMouseEvents(false);
        return;
      }
      // click-through hides the whole pet; transparent only punches out empty pixels
      if (clickThrough || transparent) petWin.setIgnoreMouseEvents(true, { forward: true });
      else petWin.setIgnoreMouseEvents(false);
    } catch (_) {}
  });
  ipcMain.handle('tools:get', () => presentTools());
  ipcMain.handle('tools:action', (_e, action) => handleToolsAction(action));
  ipcMain.on('manager:minimize', () => {
    if (managerWin && !managerWin.isDestroyed()) managerWin.hide();
  });
  ipcMain.on('manager:quit', () => {
    app.isQuitting = true;
    app.quit();
  });
  ipcMain.on('manager:set-avatar-crop', (_e, charId, variantIndex, crop) => {
    if (!charId || !crop || typeof crop !== 'object') return;
    const key = `${charId}::${Number(variantIndex) || 0}`;
    const ox = Math.min(2.2, Math.max(-1.2, Number(crop.ox)));
    const oy = Math.min(2.2, Math.max(-1.2, Number(crop.oy)));
    const scale = Math.min(3.5, Math.max(0.5, Number(crop.scale) || 1));
    if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(scale)) return;
    avatarCrops = { ...avatarCrops, [key]: { ox, oy, scale } };
    broadcast();
  });
  ipcMain.on('app:open-grok', () => { openGrokBot(); });

  ipcMain.handle('manager:pick-image', async () => {
    const win = managerWin && !managerWin.isDestroyed() ? managerWin : null;
    const result = await dialog.showOpenDialog(win || undefined, {
      title: '选择立绘 PNG',
      filters: [
        { name: 'Images', extensions: ['png', 'webp', 'jpg', 'jpeg'] },
      ],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    let dataUrl = null;
    try {
      const buf = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'png';
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    } catch (_) {}
    return { path: filePath, name: path.basename(filePath), dataUrl };
  });

  ipcMain.handle('manager:add-character', (_e, payload) => {
    try {
      const name = String((payload && payload.name) || '').trim();
      const label = String((payload && payload.label) || '默认').trim() || '默认';
      const imagePath = payload && payload.imagePath;
      if (!name) return { ok: false, error: '请填写角色名称' };
      if (!imagePath || !fs.existsSync(imagePath)) return { ok: false, error: '图片不存在' };
      const id = `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const fileName = copyImageToCustom(imagePath, `${id}_0`);
      const custom = loadCustomRoster();
      custom.characters.push({
        id,
        name,
        title: '',
        variants: [{ label, file: fileName }],
      });
      saveCustomRoster(custom);
      reloadRosterKeepSelection();
      const idx = roster.findIndex((c) => c.id === id);
      if (idx >= 0) {
        currentIndex = idx;
        currentVariant = 0;
      }
      broadcast();
      return { ok: true, id, index: idx };
    } catch (err) {
      console.warn('add-character failed', err);
      return { ok: false, error: err.message || '添加失败' };
    }
  });

  ipcMain.handle('manager:add-variant', (_e, payload) => {
    try {
      const charId = payload && payload.charId;
      const label = String((payload && payload.label) || '').trim();
      const imagePath = payload && payload.imagePath;
      if (!charId) return { ok: false, error: '未指定角色' };
      if (!label) return { ok: false, error: '请填写造型名称' };
      if (!imagePath || !fs.existsSync(imagePath)) return { ok: false, error: '图片不存在' };
      const ch = roster.find((c) => c.id === charId);
      if (!ch) return { ok: false, error: '角色不存在' };
      const fileName = copyImageToCustom(
        imagePath,
        `${String(charId).replace(/[\\/:*?"<>|]/g, '_')}_extra_${Date.now().toString(36)}`
      );
      const custom = loadCustomRoster();
      if (ch.custom) {
        const entry = custom.characters.find((c) => c.id === charId);
        if (!entry) return { ok: false, error: '自定义角色丢失' };
        entry.variants = entry.variants || [];
        entry.variants.push({ label, file: fileName });
      } else {
        if (!custom.extraVariants[charId]) custom.extraVariants[charId] = [];
        custom.extraVariants[charId].push({ label, file: fileName });
      }
      saveCustomRoster(custom);
      reloadRosterKeepSelection();
      const idx = roster.findIndex((c) => c.id === charId);
      if (idx >= 0) {
        currentIndex = idx;
        currentVariant = Math.max(0, roster[idx].variants.length - 1);
      }
      broadcast();
      return { ok: true, index: idx, variantIndex: currentVariant };
    } catch (err) {
      console.warn('add-variant failed', err);
      return { ok: false, error: err.message || '添加失败' };
    }
  });

  ipcMain.handle('manager:rename-character', (_e, payload) => {
    try {
      const charId = payload && payload.charId;
      const name = String((payload && payload.name) || '').trim();
      if (!charId) return { ok: false, error: '未指定角色' };
      if (!name) return { ok: false, error: '请填写角色名称' };
      const ch = roster.find((c) => c.id === charId);
      if (!ch) return { ok: false, error: '角色不存在' };
      if (!ch.custom) return { ok: false, error: '内置角色暂不支持改名' };
      const custom = loadCustomRoster();
      const entry = custom.characters.find((c) => c.id === charId);
      if (!entry) return { ok: false, error: '自定义角色丢失' };
      entry.name = name;
      saveCustomRoster(custom);
      reloadRosterKeepSelection();
      broadcast();
      return { ok: true };
    } catch (err) {
      console.warn('rename-character failed', err);
      return { ok: false, error: err.message || '改名失败' };
    }
  });

  ipcMain.handle('manager:rename-variant', (_e, payload) => {
    try {
      const charId = payload && payload.charId;
      const variantIndex = Number(payload && payload.variantIndex);
      const label = String((payload && payload.label) || '').trim();
      if (!charId) return { ok: false, error: '未指定角色' };
      if (!Number.isFinite(variantIndex) || variantIndex < 0) return { ok: false, error: '造型索引无效' };
      if (!label) return { ok: false, error: '请填写造型名称' };
      const ch = roster.find((c) => c.id === charId);
      if (!ch) return { ok: false, error: '角色不存在' };
      const v = ch.variants[variantIndex];
      if (!v) return { ok: false, error: '造型不存在' };
      if (!v.custom && !ch.custom) return { ok: false, error: '内置造型暂不支持改名' };
      const custom = loadCustomRoster();
      if (ch.custom) {
        const entry = custom.characters.find((c) => c.id === charId);
        if (!entry || !Array.isArray(entry.variants) || !entry.variants[variantIndex]) {
          return { ok: false, error: '自定义造型丢失' };
        }
        entry.variants[variantIndex].label = label;
      } else {
        const builtin = ch.builtinVariantCount || 0;
        const extraIdx = variantIndex - builtin;
        const list = custom.extraVariants[charId];
        if (!Array.isArray(list) || extraIdx < 0 || !list[extraIdx]) {
          return { ok: false, error: '自定义造型丢失' };
        }
        list[extraIdx].label = label;
      }
      saveCustomRoster(custom);
      reloadRosterKeepSelection();
      broadcast();
      return { ok: true };
    } catch (err) {
      console.warn('rename-variant failed', err);
      return { ok: false, error: err.message || '改名失败' };
    }
  });

  ipcMain.on('manager:clear-avatar-crop', (_e, charId, variantIndex) => {
    if (!charId) return;
    const key = `${charId}::${Number(variantIndex) || 0}`;
    if (!(key in avatarCrops)) return;
    const next = { ...avatarCrops };
    delete next[key];
    avatarCrops = next;
    broadcast();
  });
}

let tools = null;
let toolsTimer = null;
let hwTimer = null;
let sleepBlockers = [];
let shownToolsSig = '';

function toolsFile() {
  return path.join(app.getPath('userData'), 'tools.json');
}

function readDisplays() {
  try {
    return displays.classifyDisplays(screen.getAllDisplays());
  } catch (err) {
    console.warn('readDisplays failed', err);
    return { count: 0, topology: 'unknown', active: null, activeInternal: 0, activeExternal: 0 };
  }
}

function presentTools() {
  if (!tools) tools = toolsLogic.loadState(null, Date.now());
  return toolsLogic.present(tools, Date.now(), readDisplays());
}

function broadcastTools() {
  const view = presentTools();
  shownToolsSig = toolsSignature();
  if (petWin && !petWin.isDestroyed()) petWin.webContents.send('tools:state', view);
  updateTrayMenu(false);
  return view;
}

function saveToolsNow() {
  if (!tools) return;
  try {
    const file = toolsFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(tools, null, 2), 'utf8');
  } catch (err) {
    console.warn('save tools failed', err);
  }
}

function loadTools() {
  const now = Date.now();
  try {
    const file = toolsFile();
    if (!fs.existsSync(file)) return toolsLogic.loadState(null, now);
    return toolsLogic.loadState(JSON.parse(fs.readFileSync(file, 'utf8')), now);
  } catch (err) {
    console.warn('load tools failed', err);
    return toolsLogic.loadState(null, now);
  }
}

function stopSleep() {
  for (const id of sleepBlockers) {
    try {
      if (powerSaveBlocker.isStarted(id)) powerSaveBlocker.stop(id);
    } catch (_) {}
  }
  sleepBlockers = [];
}

function syncSleep() {
  if (!tools || !toolsLogic.focusRunning(tools)) {
    stopSleep();
    return;
  }
  if (sleepBlockers.length) return;
  try {
    sleepBlockers = [
      powerSaveBlocker.start('prevent-app-suspension'),
      powerSaveBlocker.start('prevent-display-sleep'),
    ];
  } catch (err) {
    console.warn('powerSaveBlocker failed', err);
    sleepBlockers = [];
  }
}

function emitLine(text, notify) {
  if (!text) return;
  if (petWin && !petWin.isDestroyed()) petWin.webContents.send('tools:line', { text });
  if (!notify) return;
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({
      title: '玄鉴',
      body: String(text).slice(0, 140),
      silent: false,
    });
    n.on('click', () => {});
    n.show();
  } catch (err) {
    console.warn('notification failed', err);
  }
}

function execText(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 4000, windowsHide: true, encoding: 'utf8' }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout || '');
    });
  });
}

function spawnSwitch(exe, args) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(exe)) {
      reject(new Error('DisplaySwitch missing'));
      return;
    }
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.unref();
    setTimeout(resolve, 200);
  });
}

let displayVerify = 0;

async function onDisplayMode(mode) {
  if (mode !== 'external' && mode !== 'extend') return presentTools();
  const topology = readDisplays();
  const attached = await displays.probeAttached({
    platform: process.platform,
    execFile: execText,
  });
  const plan = displays.planDisplaySwitch(mode, topology, attached);
  if (!plan.proceed) {
    const line = displays.failureLine(plan.code);
    if (line) emitLine(line, false);
    return presentTools();
  }
  if (plan.warn) {
    const noted = toolsLogic.markExternalWarning(tools);
    if (noted.line) {
      tools = noted.state;
      saveToolsNow();
      emitLine(noted.line, false);
    }
  }
  const result = await displays.switchDisplayMode({
    mode,
    topology,
    attached,
    platform: process.platform,
    execFile: execText,
    spawnSwitch,
  });
  if (!result.ok) {
    const line = displays.failureLine(result.code);
    if (line) emitLine(line, false);
    return presentTools();
  }
  const token = ++displayVerify;
  broadcastTools();
  [900, 1800].forEach((ms, i) => {
    setTimeout(() => {
      if (token !== displayVerify) return;
      const now = readDisplays();
      broadcastTools();
      const ok = mode === 'external' ? now.active === 'external' : now.active === 'extend';
      if (!ok && i === 1) emitLine('屏未能换。', false);
    }, ms);
  });
  return presentTools();
}

async function handleToolsAction(action) {
  const now = Date.now();
  if (!tools) tools = loadTools();
  if (!action || typeof action !== 'object') return presentTools();
  if (action.type === 'display') return onDisplayMode(action.mode);
  const result = toolsLogic.reduce(tools, action, now);
  if (!result.error) {
    tools = result.state;
    saveToolsNow();
    syncSleep();
    for (const ev of result.events) emitLine(ev.text, ev.notify);
  }
  const view = broadcastTools();
  if (result.error) return Object.assign({}, view, { error: result.error });
  return view;
}

function toolsSignature() {
  const overdue = tools.tasks.filter((t) => !t.completed && t.dueAt <= Date.now()).length;
  return tools.status + ':' + tools.phase + ':' + Math.ceil(tools.remainingMs / 1000) + ':' + overdue + ':' + tools.tasks.length;
}

function startDeskTools() {
  tools = loadTools();
  saveToolsNow();
  syncSleep();
  let lastTick = Date.now();
  let lastReminder = Date.now();
  let lastSave = Date.now();
  toolsTimer = setInterval(() => {
    if (!tools) return;
    const now = Date.now();
    const dt = now - lastTick;
    lastTick = now;
    const ticked = toolsLogic.tick(tools, dt);
    const reminded = toolsLogic.checkReminders(ticked.state, lastReminder, now);
    lastReminder = now;
    tools = reminded.state;
    const events = ticked.events.concat(reminded.events);
    if (events.length) {
      saveToolsNow();
      lastSave = now;
      syncSleep();
      for (const ev of events) emitLine(ev.text, ev.notify);
      broadcastTools();
      return;
    }
    const sig = toolsSignature();
    if (sig !== shownToolsSig) broadcastTools();
    if ((tools.status === 'running' || tools.status === 'paused') && now - lastSave > 5000) {
      saveToolsNow();
      lastSave = now;
    }
  }, 250);

  let hwBusy = false;
  hwTimer = setInterval(async () => {
    if (hwBusy) return;
    hwBusy = true;
    try {
      const sample = await hardware.sample();
      if (petWin && !petWin.isDestroyed()) petWin.webContents.send('hardware:sample', sample);
    } catch (err) {
      console.warn('hardware sample failed', err);
    } finally {
      hwBusy = false;
    }
  }, 1500);

  syncFullscreenWatcher();

  agentStatusTimer = setInterval(() => {
    const managerVis = !!(managerWin && !managerWin.isDestroyed() && managerWin.isVisible());
    if (managerVis || agentPanelOpen) {
      refreshAgentStatuses();
    }
  }, 8000);

  screen.on('display-added', () => {
    broadcastTools();
    ensurePetOnScreen();
  });
  screen.on('display-removed', () => {
    broadcastTools();
    ensurePetOnScreen();
  });
  screen.on('display-metrics-changed', () => {
    broadcastTools();
    ensurePetOnScreen();
  });
}

function stopDeskTools() {
  if (toolsTimer) clearInterval(toolsTimer);
  if (hwTimer) clearInterval(hwTimer);
  if (agentStatusTimer) clearInterval(agentStatusTimer);
  toolsTimer = null;
  hwTimer = null;
  agentStatusTimer = null;
  if (fullscreenWatcher) fullscreenWatcher.stop();
  stopSleep();
  saveToolsNow();
}

if (process.env.XJ_USER_DATA) {
  try { app.setPath('userData', process.env.XJ_USER_DATA); } catch (err) {
    console.warn('XJ_USER_DATA', err);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showManager();
    focusPet();
  });

  app.whenReady().then(() => {
    app.isQuitting = false;
    roster = loadRoster();
    if (!roster.length) {
      console.error('未找到任何 pet 资源，目录：', assetsDir());
      app.quit();
      return;
    }
    const settings = applySettings(loadSettings());
    saveSettings();
    startDeskTools();
    registerIpc();
    createPetWindow(settings.position);
    createManagerWindow();
    createTray();
    registerHotkey();
    broadcast();
  });
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  saveSettings();
  stopDeskTools();
});

app.on('before-quit', () => {
  app.isQuitting = true;
  saveSettings();
  saveToolsNow();
  stopSleep();
});

app.on('window-all-closed', () => {});
