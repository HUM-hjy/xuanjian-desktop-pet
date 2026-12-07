'use strict';
const { contextBridge } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const toolsLogic = require('./tools-logic');
const agents = require('./agents');
const STATE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'mock-state.json'), 'utf8'));

function localPetUrl(url) {
  if (typeof url !== 'string' || !url) return url;
  let base = url;
  try { base = path.basename(new URL(url).pathname); } catch (_) { base = path.basename(url); }
  base = decodeURIComponent(base);
  const abs = path.join(__dirname, '..', 'assets', base);
  if (fs.existsSync(abs)) return pathToFileURL(abs).href;
  return url;
}

(function rewritePets(node) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.petUrl === 'string') node.petUrl = localPetUrl(node.petUrl);
  if (Array.isArray(node)) node.forEach(rewritePets);
  else Object.keys(node).forEach((key) => rewritePets(node[key]));
})(STATE);

STATE.theme = STATE.theme || 'ink';
STATE.favorites = Array.isArray(STATE.favorites) ? STATE.favorites : [];
STATE.agents = agents.defaultAgents();
STATE.idleBreath = STATE.idleBreath !== false;
STATE.edgePeek = STATE.edgePeek !== false;
STATE.fullscreenAutoHide = STATE.fullscreenAutoHide !== false;
STATE.quoteBubbles = STATE.quoteBubbles !== false;

const MOCK_AGENT_STATUSES = {
  codex: { running: false, label: '未启动' },
  antg: { running: true, label: '运行中' },
  dsh: { running: true, label: '在线' },
  bot: { running: false, label: '未启动' },
  t: Date.now(),
};

let tools = toolsLogic.loadState({
  focusMinutes: 25,
  breakMinutes: 5,
  status: 'idle',
  phase: 'focus',
  remainingMs: 25 * 60 * 1000,
  tasks: [
    {
      id: 't-demo',
      date: '2026-12-03',
      time: '21:00',
      text: '去湖边坐一会儿',
      completed: false,
      reminders: { h24: 'pending', m60: 'pending', due: 'pending' },
    },
  ],
}, Date.now());
const listeners = { state: [], line: [], hardware: [], panel: [], petState: [], managerState: [], agentStatus: [] };
let displays = { count: 1, topology: 'external', active: 'external', activeExternal: 1, activeInternal: 0 };

function view() {
  return toolsLogic.present(tools, Date.now(), displays);
}

function emit(kind, payload) {
  listeners[kind].forEach((cb) => {
    try { cb(payload); } catch (_) {}
  });
}

contextBridge.exposeInMainWorld('petAPI', {
  getState: async () => STATE,
  onManagerState: (cb) => {
    listeners.managerState.push(cb);
    return () => {};
  },
  onPetState: (cb) => {
    listeners.petState.push(cb);
    return () => {};
  },
  openManager() {}, contextMenu() {}, hidePetSelf() {}, nextVariant() {},
  resized() {}, drag() {}, next() {}, prev() {}, select() {}, setVariant() {},
  togglePet() {}, showPet() {}, hidePet() {}, setHeight() {}, setAlwaysOnTop() {},
  setClickThrough() {}, setIgnoreMouse() {}, minimizeManager() {}, quit() {},
  setIdleBreath(v) { STATE.idleBreath = !!v; emit('petState', STATE); emit('managerState', STATE); },
  setEdgePeek(v) { STATE.edgePeek = !!v; emit('petState', STATE); emit('managerState', STATE); },
  setFullscreenAutoHide(v) { STATE.fullscreenAutoHide = !!v; emit('petState', STATE); emit('managerState', STATE); },
  setQuoteBubbles(v) { STATE.quoteBubbles = !!v; emit('petState', STATE); emit('managerState', STATE); },
  checkEdgeSnap: async () => ({ edge: null }),
  setAgentsPanelOpen() {},
  getAgentStatuses: async () => MOCK_AGENT_STATUSES,
  onAgentStatuses: (cb) => {
    listeners.agentStatus.push(cb);
    return () => {};
  },
  setAvatarCrop() {}, clearAvatarCrop() {}, openGrok: async () => ({ ok: true }),
  setTheme(t) { STATE.theme = t === 'paper' ? 'paper' : 'ink'; emit('petState', STATE); emit('managerState', STATE); },
  toggleFavorite(id) {
    if (STATE.favorites.includes(id)) STATE.favorites = STATE.favorites.filter((x) => x !== id);
    else STATE.favorites.push(id);
    emit('managerState', STATE);
  },
  setHotkey: async (accel) => ({ ok: true, hotkey: accel }),
  openAgent: async (id) => ({ ok: true, via: 'mock', id }),
  saveAgentConfig: async () => ({ ok: true, agents: STATE.agents }),
  getAnchorSide: async () => 'right',
  onOpenPanel: (cb) => {
    listeners.panel.push(cb);
    return () => {};
  },
  getPetPosition: async () => ({ x: 40, y: 40 }),
  movePet() {},
  async pickImage() { return null; },
  async addCharacter() { return { ok: false, error: '预览模式不可用' }; },
  async addVariant() { return { ok: false, error: '预览模式不可用' }; },
  async renameCharacter() { return { ok: false, error: '预览模式不可用' }; },
  async renameVariant() { return { ok: false, error: '预览模式不可用' }; },
  getTools: async () => view(),
  onToolsState: (cb) => {
    listeners.state.push(cb);
    return () => {};
  },
  onToolsLine: (cb) => {
    listeners.line.push(cb);
    return () => {};
  },
  onHardware: (cb) => {
    listeners.hardware.push(cb);
    setTimeout(() => cb({ cpu: 12, mem: 41, gpu: null, up: 1200, down: 84000, t: Date.now() }), 400);
    setTimeout(() => cb({ cpu: 18, mem: 42, gpu: null, up: 800, down: 90000, t: Date.now() }), 900);
    return () => {};
  },
  toolsAction: async (action) => {
    if (action && action.type === 'display') {
      if (action.mode === 'extend') {
        displays = { count: 2, topology: 'extend', active: 'extend', activeExternal: 1, activeInternal: 1 };
      } else if (action.mode === 'external') {
        if (!tools.externalWarningShown) {
          const noted = toolsLogic.markExternalWarning(tools);
          tools = noted.state;
          if (noted.line) emit('line', { text: noted.line });
        }
        displays = { count: 1, topology: 'external', active: 'external', activeExternal: 1, activeInternal: 0 };
      }
      const next = view();
      emit('state', next);
      return next;
    }
    const result = toolsLogic.reduce(tools, action, Date.now());
    if (!result.error) {
      tools = result.state;
      for (const ev of result.events) emit('line', { text: ev.text });
    }
    const next = view();
    if (!result.error) emit('state', next);
    if (result.error) return Object.assign({}, next, { error: result.error });
    return next;
  },
});
