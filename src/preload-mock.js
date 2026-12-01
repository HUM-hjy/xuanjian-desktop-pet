'use strict';
const { contextBridge } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const toolsLogic = require('./tools-logic');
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
const listeners = { state: [], line: [], hardware: [] };
let displays = { count: 1, secondaryCount: 0, hasSecondary: false, active: 'internal' };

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
  onManagerState: () => () => {},
  onPetState: () => () => {},
  openManager() {}, contextMenu() {}, hidePetSelf() {}, nextVariant() {},
  resized() {}, drag() {}, next() {}, prev() {}, select() {}, setVariant() {},
  togglePet() {}, showPet() {}, hidePet() {}, setHeight() {}, setAlwaysOnTop() {},
  setClickThrough() {}, setIgnoreMouse() {}, minimizeManager() {}, quit() {},
  setAvatarCrop() {}, clearAvatarCrop() {}, openGrok() {},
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
      if (action.mode === 'extend' && !displays.hasSecondary) {
        emit('line', { text: '未见副屏。' });
        return view();
      }
      if (action.mode === 'internal' && displays.hasSecondary && !tools.internalWarningShown) {
        const noted = toolsLogic.markInternalWarning(tools);
        tools = noted.state;
        if (noted.line) emit('line', { text: noted.line });
      }
      if (action.mode === 'internal' && !displays.hasSecondary) return view();
      displays = Object.assign({}, displays, {
        hasSecondary: action.mode === 'extend',
        secondaryCount: action.mode === 'extend' ? Math.max(1, displays.secondaryCount || 1) : 0,
        count: action.mode === 'extend' ? 2 : 1,
        active: action.mode === 'extend' ? 'extend' : 'internal',
      });
      const next = view();
      emit('state', next);
      return next;
    }
    const result = toolsLogic.reduce(tools, action, Date.now());
    if (!result.error) {
      const prev = tools;
      tools = result.state;
      if (toolsLogic.focusRunning(tools) && !(prev.status === 'running' && prev.phase === 'focus')) {
        /* focus entered */
      }
      for (const ev of result.events) emit('line', { text: ev.text });
    }
    const next = view();
    if (!result.error) emit('state', next);
    if (result.error) return Object.assign({}, next, { error: result.error });
    return next;
  },
});
