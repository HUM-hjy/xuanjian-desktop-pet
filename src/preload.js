'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  getState: () => ipcRenderer.invoke('app:get-state'),
  onPetState: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('pet:state', handler);
    return () => ipcRenderer.removeListener('pet:state', handler);
  },
  onManagerState: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('manager:state', handler);
    return () => ipcRenderer.removeListener('manager:state', handler);
  },
  openManager: () => ipcRenderer.send('pet:open-manager'),
  contextMenu: () => ipcRenderer.send('pet:context-menu'),
  hidePetSelf: () => ipcRenderer.send('pet:hide'),
  nextVariant: () => ipcRenderer.send('pet:next-variant'),
  resized: (width, height) => ipcRenderer.send('pet:resized', { width, height }),
  drag: (dx, dy) => ipcRenderer.send('pet:drag', { dx, dy }),
  getPetPosition: () => ipcRenderer.invoke('pet:get-position'),
  movePet: (x, y) => ipcRenderer.send('pet:move', { x, y }),
  next: () => ipcRenderer.send('pet:next'),
  prev: () => ipcRenderer.send('pet:prev'),
  select: (index) => ipcRenderer.send('manager:select', index),
  setVariant: (variantIndex) => ipcRenderer.send('manager:set-variant', variantIndex),
  togglePet: () => ipcRenderer.send('manager:toggle-pet'),
  showPet: () => ipcRenderer.send('manager:show-pet'),
  hidePet: () => ipcRenderer.send('manager:hide-pet'),
  setHeight: (h) => ipcRenderer.send('manager:set-height', h),
  setAlwaysOnTop: (v) => ipcRenderer.send('manager:set-always-on-top', v),
  setClickThrough: (v) => ipcRenderer.send('manager:set-click-through', v),
  minimizeManager: () => ipcRenderer.send('manager:minimize'),
  setIgnoreMouse: (ignore, meta) => ipcRenderer.send('pet:set-ignore', !!ignore, meta || null),
  getTools: () => ipcRenderer.invoke('tools:get'),
  onToolsState: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('tools:state', handler);
    return () => ipcRenderer.removeListener('tools:state', handler);
  },
  onToolsLine: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('tools:line', handler);
    return () => ipcRenderer.removeListener('tools:line', handler);
  },
  onHardware: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('hardware:sample', handler);
    return () => ipcRenderer.removeListener('hardware:sample', handler);
  },
  toolsAction: (action) => ipcRenderer.invoke('tools:action', action),
  quit: () => ipcRenderer.send('manager:quit'),
  setAvatarCrop: (charId, variantIndex, crop) => ipcRenderer.send('manager:set-avatar-crop', charId, variantIndex, crop),
  clearAvatarCrop: (charId, variantIndex) => ipcRenderer.send('manager:clear-avatar-crop', charId, variantIndex),
  openGrok: () => ipcRenderer.send('app:open-grok'),
  pickImage: () => ipcRenderer.invoke('manager:pick-image'),
  addCharacter: (payload) => ipcRenderer.invoke('manager:add-character', payload),
  addVariant: (payload) => ipcRenderer.invoke('manager:add-variant', payload),
  renameCharacter: (payload) => ipcRenderer.invoke('manager:rename-character', payload),
  renameVariant: (payload) => ipcRenderer.invoke('manager:rename-variant', payload),
});
