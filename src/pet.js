'use strict';

const img = document.getElementById('pet');
const petStack = document.getElementById('petStack');
const dock = document.getElementById('dock');
const dockToggle = document.getElementById('dockToggle');
const dockVariant = document.getElementById('dockVariant');
const dockManage = document.getElementById('dockManage');

let roster = [];
let index = 0;
let variantIndex = 0;
let displayHeight = 420;
let dragOrigin = null; // { startScreenX, startScreenY, winX, winY, ready, legacy }
let breathRaf = 0;
let breathPhase = 0;
let breathing = false;
let hideTimer = null;
let dockWatchTimer = null;
let character = null;
let lastFitKey = '';
let lastHot = null;
let overPet = false;
let clickThroughMode = false;
let lockedSide = null; // 'left' | 'right' | null
let prevStackLeft = 0;
let lastUrl = '';
const DOCK_H = 44;

function panelVisible() {
  const panel = document.getElementById('panel');
  return !!(panel && !panel.hidden);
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

function setLockedSide(side) {
  lockedSide = side === 'left' ? 'left' : side === 'right' ? 'right' : null;
}

window.setPetPanelSide = setLockedSide;

function requestPetFit() {
  if (dragOrigin) return;
  const petW = Math.max(0, Math.round(img.offsetWidth || 0));
  const petH = Math.max(0, Math.round(img.offsetHeight || 0));
  if (petW < 2 || petH < 2) return;
  document.documentElement.style.setProperty('--pet-h', petH + 'px');
  document.documentElement.style.setProperty('--pet-w', petW + 'px');

  const panel = document.getElementById('panel');
  const stackW = Math.max(petW, Math.ceil(petStack.offsetWidth));
  const stackH = Math.ceil(petStack.offsetHeight) + (dock.hidden ? DOCK_H : 0);

  let nextStackLeft = 0;
  let w = stackW;
  let h = stackH;

  if (panel && !panel.hidden) {
    const pw = Math.ceil(panel.offsetWidth);
    const ph = Math.ceil(panel.offsetHeight);
    const gap = 10;
    const side = lockedSide || 'right';
    const panelTop = Math.max(0, petH - ph);

    if (side === 'left') {
      nextStackLeft = pw + gap;
      panel.style.left = '0px';
      w = pw + gap + stackW;
    } else {
      nextStackLeft = 0;
      panel.style.left = (stackW + gap) + 'px';
      w = stackW + gap + pw;
    }
    panel.style.top = panelTop + 'px';
    h = Math.max(stackH, panelTop + ph);
  } else {
    lockedSide = null;
  }

  petStack.style.left = nextStackLeft + 'px';
  const dx = prevStackLeft - nextStackLeft;
  prevStackLeft = nextStackLeft;

  w = Math.max(80, w);
  h = Math.max(80, h);
  const key = w + 'x' + h + '@' + nextStackLeft;
  if (key === lastFitKey && dx === 0) return;
  lastFitKey = key;
  window.petAPI.resized(w, h, dx);
}

window.requestPetFit = requestPetFit;

function resizePetVisual() {
  const naturalH = img.naturalHeight;
  const naturalW = img.naturalWidth;
  if (!naturalH) return;
  const h = Math.max(180, Math.min(720, displayHeight || 420));
  const scale = h / naturalH;
  const logicW = Math.max(1, Math.round(naturalW * scale));
  img.style.width = logicW + 'px';
  img.style.height = h + 'px';
  stopBreath();
  lastFitKey = '';
  requestPetFit();
}

function applyCharacter() {
  const ch = character || roster[index];
  if (!ch) return;
  const url = ch.petUrl || (roster[index] && roster[index].petUrl);
  if (!url) return;

  if (url !== lastUrl) {
    lastUrl = url;
    img.style.opacity = '0';
    img.onload = () => {
      resizePetVisual();
      requestAnimationFrame(() => {
        img.style.opacity = '1';
      });
    };
    img.src = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
  } else {
    resizePetVisual();
  }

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
    petStack.style.transform = `translate3d(0, ${dy}px, 0)`;
    breathRaf = requestAnimationFrame(tick);
  };
  breathRaf = requestAnimationFrame(tick);
}

function stopDockWatch() {
  if (dockWatchTimer) {
    clearInterval(dockWatchTimer);
    dockWatchTimer = null;
  }
}

function startDockWatch() {
  if (dockWatchTimer) return;
  if (!window.petAPI || typeof window.petAPI.isCursorOverPet !== 'function') return;
  dockWatchTimer = setInterval(() => {
    if (!dock.classList.contains('show')) {
      stopDockWatch();
      return;
    }
    if (dragOrigin || panelVisible()) return;
    window.petAPI.isCursorOverPet().then((inside) => {
      if (!inside && !dragOrigin && !panelVisible() && dock.classList.contains('show')) {
        overPet = false;
        lastHot = null;
        scheduleHideDock(180);
      }
    }).catch(() => {});
  }, 400);
}

function showDock() {
  const wasHidden = dock.hidden || !dock.classList.contains('show');
  dock.hidden = false;
  clearTimeout(hideTimer);
  if (!dock.classList.contains('show')) {
    requestAnimationFrame(() => dock.classList.add('show'));
  }
  startDockWatch();
  if (wasHidden) {
    lastFitKey = '';
    requestPetFit();
  }
}

function scheduleHideDock(delayMs) {
  const ms = (typeof delayMs === 'number' && Number.isFinite(delayMs)) ? delayMs : 550;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (panelVisible() || dragOrigin) return;
    dock.classList.remove('show');
    stopDockWatch();
    if (!window.petAPI || typeof window.petAPI.setIgnoreMouse !== 'function') return;
    if (clickThroughMode) window.petAPI.setIgnoreMouse(true);
    else if (!lastHot) window.petAPI.setIgnoreMouse(true, { transparent: true });
  }, ms);
}

window.scheduleHidePetDock = scheduleHideDock;

function onPointerLeaveWindow() {
  if (dragOrigin) return;
  overPet = false;
  lastHot = null;
  scheduleHideDock(320);
}

function hotElement(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el || !el.closest) return null;
  if (el.closest('#panel')) return 'panel';
  if (el.closest('#pomoPill')) return 'pill';
  if (el.closest('#dock')) return 'dock';
  if (el.closest('#pet')) return 'pet';
  return null;
}

function updateHot(e) {
  if (dragOrigin) return;
  const hot = hotElement(e);
  if (hot !== lastHot && window.petAPI && typeof window.petAPI.setIgnoreMouse === 'function') {
    lastHot = hot;
    window.petAPI.setIgnoreMouse(!hot, { transparent: true });
  }
  const onFigure = hot === 'pet' || hot === 'dock' || hot === 'pill';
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
  document.documentElement.dataset.theme = data.theme === 'paper' ? 'paper' : 'ink';
  applyCharacter();
  if (typeof window.onPetThemeChange === 'function') window.onPetThemeChange();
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

window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  if (!e.target || !e.target.closest || !e.target.closest('#petStack')) return;
  e.preventDefault();
  const step = e.deltaY < 0 ? 20 : -20;
  const next = Math.max(180, Math.min(720, Math.round((displayHeight || 420) + step)));
  if (next === displayHeight) return;
  displayHeight = next;
  resizePetVisual();
  if (window.petAPI && typeof window.petAPI.setHeight === 'function') {
    window.petAPI.setHeight(next);
  }
}, { passive: false });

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
  if (e.target && e.target.closest && e.target.closest('#panel, #pomoPill, input, textarea')) return;
  if (e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    window.petAPI.next();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    window.petAPI.prev();
  }
});

dock.addEventListener('mouseenter', showDock);
dock.addEventListener('mouseleave', () => scheduleHideDock());
document.documentElement.addEventListener('mouseleave', onPointerLeaveWindow);
window.addEventListener('mouseout', (e) => {
  if (!e.relatedTarget) onPointerLeaveWindow();
});
window.addEventListener('blur', () => {
  if (!panelVisible()) onPointerLeaveWindow();
});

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

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    lastFitKey = '';
    requestPetFit();
  }).catch(() => {});
}
