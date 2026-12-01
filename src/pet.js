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
let lastFitKey = '';
let lastHot = null;
let overPet = false;
let clickThroughMode = false;
const DOCK_H = 42;

function sealVisible() {
  const sealWrap = document.getElementById('sealWrap');
  return !!(sealWrap && !sealWrap.hidden);
}

function stopBreath() {
  breathing = false;
  if (breathRaf) {
    cancelAnimationFrame(breathRaf);
    breathRaf = 0;
  }
  img.style.transform = '';
  if (petStack) petStack.style.transform = 'translate3d(0, 0, 0)';
}

function requestPetFit() {
  if (dragOrigin) return;
  const petW = Math.max(0, Math.round(img.offsetWidth || 0));
  const petH = Math.max(0, Math.round(img.offsetHeight || 0));
  if (petW < 2 || petH < 2) return;
  document.documentElement.style.setProperty('--pet-h', petH + 'px');
  document.documentElement.style.setProperty('--pet-w', petW + 'px');

  const slip = document.getElementById('slip');
  const imgRight = Math.round(img.offsetLeft + petW);
  const imgTop = Math.round(img.offsetTop);
  let w = Math.max(petW, Math.ceil(petStack.offsetWidth));
  let h = Math.ceil(petStack.offsetHeight);
  if (dock.hidden) h += DOCK_H;

  if (slip && !slip.hidden) {
    const sw = Math.ceil(slip.offsetWidth);
    const sh = Math.ceil(slip.offsetHeight);
    const gap = 10;
    let topWithin;
    if (slip.classList.contains('is-expanded')) topWithin = Math.max(0, petH - sh);
    else topWithin = Math.max(0, Math.round(petH * 0.62));
    const left = imgRight + gap;
    const top = imgTop + topWithin;
    slip.style.left = left + 'px';
    slip.style.top = top + 'px';
    w = Math.max(w, left + sw);
    h = Math.max(h, top + sh);
  }

  w = Math.max(80, w);
  h = Math.max(80, h);
  const key = w + 'x' + h;
  if (key === lastFitKey) return;
  lastFitKey = key;
  window.petAPI.resized(w, h);
}

window.requestPetFit = requestPetFit;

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
    stopBreath();
    lastFitKey = '';
    requestPetFit();
  };
  img.src = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
  const name = ch.name || (roster[index] && roster[index].name) || '';
  const title = ch.variantLabel || ch.title || '';
  document.title = '桌宠 · ' + name + (title ? ' · ' + title : '');

  const count = ch.variantCount || (roster[index] && roster[index].variantCount) || 1;
  dockVariant.style.display = count > 1 ? '' : 'none';
}

function startBreath() {
  if (dragOrigin || breathing || sealVisible()) return;
  breathing = true;
  breathPhase = 0;
  const tick = () => {
    if (!breathing || dragOrigin || sealVisible()) {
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
  const wasHidden = dock.hidden || !dock.classList.contains('show');
  dock.hidden = false;
  clearTimeout(hideTimer);
  if (!dock.classList.contains('show')) {
    requestAnimationFrame(() => dock.classList.add('show'));
  }
  if (wasHidden) {
    lastFitKey = '';
    requestPetFit();
  }
}

function scheduleHideDock() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    dock.classList.remove('show');
    if (!window.petAPI || typeof window.petAPI.setIgnoreMouse !== 'function') return;
    if (clickThroughMode) window.petAPI.setIgnoreMouse(true);
    else if (!lastHot) window.petAPI.setIgnoreMouse(true, { transparent: true });
  }, 900);
}

function hotElement(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el || !el.closest) return null;
  if (el.closest('#slip')) return 'slip';
  if (el.closest('#sealWrap')) return 'seal';
  if (el.closest('#dock')) return 'dock';
  if (el.closest('#pet')) return 'pet';
  return null;
}

function updateHot(e) {
  if (dragOrigin) return;
  const hot = hotElement(e);
  if (hot !== lastHot && window.petAPI && typeof window.petAPI.setIgnoreMouse === 'function') {
    lastHot = hot;
    // Empty paper around the sprite passes the click through. The pet, dock, and 笺 do not.
    window.petAPI.setIgnoreMouse(!hot, { transparent: true });
  }
  const onFigure = hot === 'pet' || hot === 'dock' || hot === 'seal';
  if (onFigure) {
    overPet = true;
    showDock();
  } else if (overPet) {
    overPet = false;
    scheduleHideDock();
  }
}

function onState(data) {
  roster = data.roster || [];
  index = data.index || 0;
  variantIndex = data.variantIndex || 0;
  displayHeight = data.displayHeight || 420;
  character = data.character || null;
  clickThroughMode = !!data.clickThrough;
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
  updateHot(e);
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
  if (wasDragging) {
    lastFitKey = '';
    requestPetFit();
    startBreath();
  }
});

window.addEventListener('contextmenu', (e) => {
  if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
  e.preventDefault();
  window.petAPI.contextMenu();
});

window.addEventListener('dblclick', (e) => {
  if (e.button !== 0) return;
  if (!e.target || e.target !== img) return;
  window.petAPI.nextVariant();
});

window.addEventListener('keydown', (e) => {
  if (e.target && e.target.closest && e.target.closest('#slip, #sealWrap, input, textarea')) return;
  if (e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    window.petAPI.next();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    window.petAPI.prev();
  }
});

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

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    lastFitKey = '';
    requestPetFit();
  }).catch(() => {});
}
