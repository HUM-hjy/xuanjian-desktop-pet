'use strict';

const img = document.getElementById('pet');
const petStack = document.getElementById('petStack');
const dock = document.getElementById('dock');
const dockToggle = document.getElementById('dockToggle');
const dockVariant = document.getElementById('dockVariant');
const dockManage = document.getElementById('dockManage');
const dockGrok = document.getElementById('dockGrok');

let roster = [];
let index = 0;
let variantIndex = 0;
let displayHeight = 420;
let dragOrigin = null; // { startScreenX, startScreenY, winX, winY, ready, legacy }
let breathRaf = 0;
let breathPhase = 0;
let breathing = false;
let hideTimer = null;
let character = null;
const DOCK_H = 42;

function stopBreath() {
  breathing = false;
  if (breathRaf) {
    cancelAnimationFrame(breathRaf);
    breathRaf = 0;
  }
  img.style.transform = '';
  if (petStack) petStack.style.transform = 'translate3d(0, 0, 0)';
}

function applyCharacter() {
  const ch = character || roster[index];
  if (!ch) return;
  const url = ch.petUrl || (roster[index] && roster[index].petUrl);
  if (!url) return;
  img.onload = () => {
    const naturalH = img.naturalHeight;
    const naturalW = img.naturalWidth;
    if (!naturalH) return;
    const h = Math.max(180, Math.min(720, displayHeight || 420));
    const scale = h / naturalH;
    const logicW = Math.max(1, Math.round(naturalW * scale));
    const logicH = h;
    img.style.width = logicW + 'px';
    img.style.height = logicH + 'px';
    window.petAPI.resized(Math.max(logicW, 120), logicH + DOCK_H);
    stopBreath();
  };
  img.src = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
  const name = ch.name || (roster[index] && roster[index].name) || '';
  const title = ch.variantLabel || ch.title || '';
  document.title = '桌宠 · ' + name + (title ? ' · ' + title : '');

  const count = ch.variantCount || (roster[index] && roster[index].variantCount) || 1;
  dockVariant.style.display = count > 1 ? '' : 'none';
}

function startBreath() {
  if (dragOrigin || breathing) return;
  breathing = true;
  breathPhase = 0;
  const tick = () => {
    if (!breathing || dragOrigin) {
      stopBreath();
      return;
    }
    breathPhase += 0.12;
    if (breathPhase > Math.PI * 3) {
      stopBreath();
      return;
    }
    const dy = Math.round(Math.sin(breathPhase) * 4);
    // Move sprite + dock together so breath never peels the dock off
    petStack.style.transform = `translate3d(0, ${dy}px, 0)`;
    breathRaf = requestAnimationFrame(tick);
  };
  breathRaf = requestAnimationFrame(tick);
}

function showDock() {
  dock.hidden = false;
  requestAnimationFrame(() => dock.classList.add('show'));
  clearTimeout(hideTimer);
  window.petAPI.setIgnoreMouse(false);
}

function scheduleHideDock() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    dock.classList.remove('show');
    window.petAPI.setIgnoreMouse(true);
  }, 900);
}

function onState(data) {
  roster = data.roster || [];
  index = data.index || 0;
  variantIndex = data.variantIndex || 0;
  displayHeight = data.displayHeight || 420;
  character = data.character || null;
  applyCharacter();
}

window.petAPI.getState().then(onState);
window.petAPI.onPetState(onState);

img.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  stopBreath();
  e.preventDefault();
  img.classList.add('dragging');

  dragOrigin = {
    startScreenX: e.screenX,
    startScreenY: e.screenY,
    winX: 0,
    winY: 0,
    ready: false,
  };

  const getPos = window.petAPI.getPetPosition;
  if (typeof getPos === 'function') {
    Promise.resolve(getPos()).then((pos) => {
      if (!dragOrigin) return;
      dragOrigin.winX = (pos && Number.isFinite(pos.x)) ? pos.x : 0;
      dragOrigin.winY = (pos && Number.isFinite(pos.y)) ? pos.y : 0;
      dragOrigin.ready = true;
    }).catch(() => {
      if (!dragOrigin) return;
      dragOrigin.legacy = { x: e.screenX, y: e.screenY };
      dragOrigin.ready = true;
    });
  } else {
    dragOrigin.legacy = { x: e.screenX, y: e.screenY };
    dragOrigin.ready = true;
  }
});

window.addEventListener('mousemove', (e) => {
  if (!dragOrigin || !dragOrigin.ready) return;
  if (dragOrigin.legacy) {
    const dx = e.screenX - dragOrigin.legacy.x;
    const dy = e.screenY - dragOrigin.legacy.y;
    dragOrigin.legacy = { x: e.screenX, y: e.screenY };
    if (dx || dy) window.petAPI.drag(dx, dy);
    return;
  }
  const x = Math.round(dragOrigin.winX + (e.screenX - dragOrigin.startScreenX));
  const y = Math.round(dragOrigin.winY + (e.screenY - dragOrigin.startScreenY));
  if (typeof window.petAPI.movePet === 'function') window.petAPI.movePet(x, y);
  else window.petAPI.drag(e.movementX || 0, e.movementY || 0);
});

window.addEventListener('mouseup', () => {
  const wasDragging = !!dragOrigin;
  dragOrigin = null;
  img.classList.remove('dragging');
  if (wasDragging) startBreath();
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.petAPI.contextMenu();
});

window.addEventListener('dblclick', (e) => {
  if (e.button === 0) window.petAPI.nextVariant();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    window.petAPI.next();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    window.petAPI.prev();
  }
});

document.getElementById('stage').addEventListener('mouseenter', showDock);
document.getElementById('stage').addEventListener('mouseleave', scheduleHideDock);
dock.addEventListener('mouseenter', showDock);
dock.addEventListener('mouseleave', scheduleHideDock);

dockToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  window.petAPI.hidePetSelf();
});
dockVariant.addEventListener('click', (e) => {
  e.stopPropagation();
  window.petAPI.nextVariant();
});
dockManage.addEventListener('click', (e) => {
  e.stopPropagation();
  window.petAPI.openManager();
});

dockGrok.addEventListener('click', (e) => {
  e.stopPropagation();
  if (window.petAPI && window.petAPI.openGrok) window.petAPI.openGrok();
});
