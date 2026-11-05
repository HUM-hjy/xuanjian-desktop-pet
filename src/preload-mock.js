'use strict';
const { contextBridge } = require('electron');
const fs = require('fs');
const path = require('path');
const STATE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'mock-state.json'), 'utf8'));
contextBridge.exposeInMainWorld('petAPI', {
  getState: async () => STATE,
  onManagerState: () => () => {},
  onPetState: () => () => {},
  openManager() {}, contextMenu() {}, hidePetSelf() {}, nextVariant() {},
  resized() {}, drag() {}, next() {}, prev() {}, select() {}, setVariant() {},
  togglePet() {}, showPet() {}, hidePet() {}, setHeight() {}, setAlwaysOnTop() {},
  setClickThrough() {}, setIgnoreMouse() {}, minimizeManager() {}, quit() {},
  setAvatarCrop() {}, clearAvatarCrop() {}, openGrok() {},
  async pickImage() { return null; },
  async addCharacter() { return { ok: false, error: '预览模式不可用' }; },
  async addVariant() { return { ok: false, error: '预览模式不可用' }; },
  async renameCharacter() { return { ok: false, error: '预览模式不可用' }; },
  async renameVariant() { return { ok: false, error: '预览模式不可用' }; },
});
