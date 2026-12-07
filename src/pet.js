'use strict';

const img = document.getElementById('pet');
const petStack = document.getElementById('petStack');
const petMotion = document.getElementById('petMotion');
const petFx = document.getElementById('petFx');
const quoteBubble = document.getElementById('quoteBubble');
const dock = document.getElementById('dock');
const dockToggle = document.getElementById('dockToggle');
const dockVariant = document.getElementById('dockVariant');
const dockManage = document.getElementById('dockManage');

let roster = [];
let index = 0;
let variantIndex = 0;
let displayHeight = 420;
let dragOrigin = null;
let hideTimer = null;
let peekTimer = null;
let tapTimer = null;
let quoteTimer = null;
let quoteHideTimer = null;
let bounceTimer = null;
let character = null;
let lastFitKey = '';
let lastHot = null;
let overPet = false;
let clickThroughMode = false;
let idleBreathEnabled = true;
let edgePeekEnabled = true;
let quoteBubblesEnabled = true;
let dockedEdge = null; // 'left' | 'right' | null
let isPeeked = false;
let lockedSide = null; // 'left' | 'right' | null
let prevStackLeft = 0;
let lastUrl = '';
let lastCharKey = '';
let booted = false;
let lastQuoteText = '';
const DOCK_H = 44;

// Pixel-alpha hit-test map
const MAX_HIT_SIDE = 256;
const hitCanvas = document.createElement('canvas');
const hitCtx = hitCanvas.getContext('2d', { willReadFrequently: true });
let hitData = null;
let hitW = 0;
let hitH = 0;

// Drag tilt & spring state
let tiltAngle = 0;
let tiltVel = 0;
let tiltRaf = 0;

function panelVisible() {
  const panel = document.getElementById('panel');
  return !!(panel && !panel.hidden);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function applyTilt(deg) {
  tiltAngle = deg;
  if (petMotion) {
    petMotion.style.setProperty('--drag-tilt', deg.toFixed(2) + 'deg');
  }
}

function stopTiltSpring() {
  if (tiltRaf) {
    cancelAnimationFrame(tiltRaf);
    tiltRaf = 0;
  }
  tiltVel = 0;
  applyTilt(0);
}

function startTiltSpring() {
  if (tiltRaf) cancelAnimationFrame(tiltRaf);
  const step = () => {
    if (dragOrigin) {
      tiltRaf = 0;
      return;
    }
    const force = -tiltAngle * 0.22;
    tiltVel = (tiltVel + force) * 0.72;
    tiltAngle += tiltVel;
    applyTilt(tiltAngle);
    if (Math.abs(tiltAngle) < 0.08 && Math.abs(tiltVel) < 0.08) {
      applyTilt(0);
      tiltVel = 0;
      tiltRaf = 0;
      return;
    }
    tiltRaf = requestAnimationFrame(step);
  };
  tiltRaf = requestAnimationFrame(step);
}

function buildHitMap() {
  hitData = null;
  hitW = 0;
  hitH = 0;
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh || !hitCtx) return;
  const scale = Math.min(1, MAX_HIT_SIDE / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  hitCanvas.width = w;
  hitCanvas.height = h;
  try {
    hitCtx.clearRect(0, 0, w, h);
    hitCtx.drawImage(img, 0, 0, w, h);
    const imgData = hitCtx.getImageData(0, 0, w, h);
    hitData = imgData.data;
    hitW = w;
    hitH = h;
  } catch (_) {
    hitData = null;
  }
}

function isPetPixelOpaque(clientX, clientY) {
  const rect = img.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return false;
  if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) {
    return false;
  }
  if (!hitData || !hitW || !hitH) return true;
  const nx = (clientX - rect.left) / rect.width;
  const ny = (clientY - rect.top) / rect.height;
  const cx = clamp(Math.floor(nx * hitW), 0, hitW - 1);
  const cy = clamp(Math.floor(ny * hitH), 0, hitH - 1);
  for (let dy = -1; dy <= 1; dy++) {
    const py = cy + dy;
    if (py < 0 || py >= hitH) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const px = cx + dx;
      if (px < 0 || px >= hitW) continue;
      const alpha = hitData[(py * hitW + px) * 4 + 3];
      if (alpha > 16) return true;
    }
  }
  return false;
}

function applyPeek(peek) {
  clearTimeout(peekTimer);
  const shouldPeek = !!(
    peek &&
    edgePeekEnabled &&
    dockedEdge &&
    !panelVisible() &&
    !dragOrigin &&
    !overPet
  );
  isPeeked = shouldPeek;
  if (!petStack) return;
  if (shouldPeek) {
    const petW = Math.max(140, Math.round(img.offsetWidth || displayHeight * 0.55));
    const offset = Math.round(petW * 0.54);
    const px = dockedEdge === 'left' ? -offset : offset;
    petStack.style.setProperty('--peek-x', px + 'px');
    petStack.classList.add('is-peeked');
  } else {
    petStack.style.setProperty('--peek-x', '0px');
    petStack.classList.remove('is-peeked');
  }
}

function schedulePeek(delayMs) {
  clearTimeout(peekTimer);
  if (!edgePeekEnabled || !dockedEdge || panelVisible() || dragOrigin || overPet) return;
  peekTimer = setTimeout(() => {
    applyPeek(true);
  }, delayMs || 700);
}

window.onPetPanelVisibilityChange = function (open) {
  if (open) {
    applyPeek(false);
  } else if (dockedEdge && edgePeekEnabled) {
    schedulePeek(650);
  }
};

function spawnTapFx(clientX, clientY) {
  if (!petFx || !petMotion) return;
  const rect = petMotion.getBoundingClientRect();
  const x = clamp(clientX - rect.left, 16, Math.max(24, rect.width - 16));
  const y = clamp(clientY - rect.top, 16, Math.max(24, rect.height - 16));

  const ripple = document.createElement('span');
  ripple.className = 'ink-ripple';
  ripple.style.left = x + 'px';
  ripple.style.top = y + 'px';
  petFx.appendChild(ripple);

  const dirs = [
    [-22, -24],
    [22, -22],
    [-16, -34],
    [14, -32],
  ];
  const motes = dirs.map(([mx, my]) => {
    const m = document.createElement('span');
    m.className = 'ink-mote';
    m.style.left = x + 'px';
    m.style.top = y + 'px';
    m.style.setProperty('--mx', mx + 'px');
    m.style.setProperty('--my', my + 'px');
    petFx.appendChild(m);
    return m;
  });

  setTimeout(() => {
    ripple.remove();
    motes.forEach((m) => m.remove());
  }, 700);

  petMotion.classList.remove('is-tap-bounce');
  void petMotion.offsetWidth;
  petMotion.classList.add('is-tap-bounce');
  clearTimeout(bounceTimer);
  bounceTimer = setTimeout(() => {
    petMotion.classList.remove('is-tap-bounce');
  }, 320);
}

function hideQuoteBubble() {
  if (!quoteBubble) return;
  clearTimeout(quoteTimer);
  clearTimeout(quoteHideTimer);
  quoteBubble.classList.remove('show');
  quoteHideTimer = setTimeout(() => {
    quoteBubble.hidden = true;
  }, 220);
}

function showPetQuote(event, extra) {
  if (!quoteBubblesEnabled || !quoteBubble || !window.XJQuotes) return;
  const ch = character || roster[index];
  const charId = (ch && (ch.id || ch.name)) || '';
  const charName = (ch && ch.name) || '';
  const text = window.XJQuotes.pickQuote(charId, event || 'tap', {
    lastText: lastQuoteText,
    charName,
    agentName: extra && extra.agentName,
  });
  if (!text) return;
  lastQuoteText = text;
  clearTimeout(quoteTimer);
  clearTimeout(quoteHideTimer);
  quoteBubble.textContent = text;
  quoteBubble.hidden = false;
  quoteBubble.classList.remove('show');
  void quoteBubble.offsetWidth;
  quoteBubble.classList.add('show');
  quoteTimer = setTimeout(hideQuoteBubble, 3400);
}

window.showPetQuote = showPetQuote;

if (quoteBubble) {
  quoteBubble.addEventListener('mousedown', (e) => e.stopPropagation());
  quoteBubble.addEventListener('click', (e) => {
    e.stopPropagation();
    hideQuoteBubble();
  });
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
    hitData = null;
    img.style.opacity = '0';
    img.onload = () => {
      buildHitMap();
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
    if (panelVisible()) return;
    dock.classList.remove('show');
    if (dockedEdge && edgePeekEnabled) schedulePeek(350);
    if (!window.petAPI || typeof window.petAPI.setIgnoreMouse !== 'function') return;
    if (clickThroughMode) window.petAPI.setIgnoreMouse(true);
    else if (!lastHot) window.petAPI.setIgnoreMouse(true, { transparent: true });
  }, 900);
}

function hotElement(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el || !el.closest) return null;
  if (el.closest('#quoteBubble')) return 'bubble';
  if (el.closest('#panel')) return 'panel';
  if (el.closest('#pomoPill')) return 'pill';
  if (el.closest('#dock')) return 'dock';
  if (el.closest('#pet')) {
    return isPetPixelOpaque(e.clientX, e.clientY) ? 'pet' : null;
  }
  return null;
}

function updateHot(e) {
  if (dragOrigin) return;
  const hot = hotElement(e);
  if (hot !== lastHot && window.petAPI && typeof window.petAPI.setIgnoreMouse === 'function') {
    lastHot = hot;
    window.petAPI.setIgnoreMouse(!hot, { transparent: true });
  }
  const onFigure = hot === 'pet' || hot === 'dock' || hot === 'pill' || hot === 'bubble';
  if (onFigure) {
    overPet = true;
    applyPeek(false);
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
  idleBreathEnabled = data.idleBreath !== false;
  edgePeekEnabled = data.edgePeek !== false;
  quoteBubblesEnabled = data.quoteBubbles !== false;

  document.documentElement.dataset.theme = data.theme === 'paper' ? 'paper' : 'ink';
  document.documentElement.dataset.breath = idleBreathEnabled ? '1' : '0';

  if (!edgePeekEnabled) {
    dockedEdge = null;
    applyPeek(false);
  }
  if (!quoteBubblesEnabled) {
    hideQuoteBubble();
  }

  const nextCharKey = (character ? character.id + ':' + (character.variantLabel || variantIndex) : String(index));
  const changedChar = booted && lastCharKey && nextCharKey !== lastCharKey;
  const firstBoot = !booted && !!character;
  lastCharKey = nextCharKey;
  if (character) booted = true;

  applyCharacter();
  if (typeof window.onPetThemeChange === 'function') window.onPetThemeChange();

  if (changedChar) {
    showPetQuote('switch');
  } else if (firstBoot) {
    setTimeout(() => {
      if (!panelVisible() && quoteBubblesEnabled) showPetQuote('greeting');
    }, 900);
  }
}

window.petAPI.getState().then(onState);
window.petAPI.onPetState(onState);

img.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (!isPetPixelOpaque(e.clientX, e.clientY)) return;
  e.preventDefault();
  applyPeek(false);
  clearTimeout(tapTimer);
  if (tiltRaf) {
    cancelAnimationFrame(tiltRaf);
    tiltRaf = 0;
  }
  img.classList.add('dragging');
  if (petStack) petStack.classList.add('is-dragging');

  dragOrigin = {
    startScreenX: e.screenX,
    startScreenY: e.screenY,
    lastScreenX: e.screenX,
    lastClientX: e.clientX,
    lastClientY: e.clientY,
    distSq: 0,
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

  const dxStart = e.screenX - dragOrigin.startScreenX;
  const dyStart = e.screenY - dragOrigin.startScreenY;
  dragOrigin.distSq = Math.max(dragOrigin.distSq, dxStart * dxStart + dyStart * dyStart);
  dragOrigin.lastClientX = e.clientX;
  dragOrigin.lastClientY = e.clientY;

  const vx = clamp(e.screenX - dragOrigin.lastScreenX, -28, 28);
  dragOrigin.lastScreenX = e.screenX;
  if (dragOrigin.distSq > 25) {
    dockedEdge = null;
    const targetTilt = clamp(-vx * 0.42, -10, 10);
    applyTilt(tiltAngle + (targetTilt - tiltAngle) * 0.34);
  }

  if (dragOrigin.legacy) {
    const dx = e.screenX - dragOrigin.legacy.x;
    const dy = e.screenY - dragOrigin.legacy.y;
    dragOrigin.legacy = { x: e.screenX, y: e.screenY };
    if (dx || dy) window.petAPI.drag(dx, dy);
    return;
  }
  const x = Math.round(dragOrigin.winX + dxStart);
  const y = Math.round(dragOrigin.winY + dyStart);
  if (typeof window.petAPI.movePet === 'function') window.petAPI.movePet(x, y);
  else window.petAPI.drag(e.movementX || 0, e.movementY || 0);
});

window.addEventListener('mouseup', () => {
  const origin = dragOrigin;
  dragOrigin = null;
  img.classList.remove('dragging');
  if (petStack) petStack.classList.remove('is-dragging');
  if (!origin) return;

  lastFitKey = '';
  requestPetFit();
  startTiltSpring();

  if (origin.distSq <= 25) {
    const cx = origin.lastClientX;
    const cy = origin.lastClientY;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => {
      spawnTapFx(cx, cy);
      showPetQuote('tap');
    }, 220);
  } else if (edgePeekEnabled && window.petAPI && typeof window.petAPI.checkEdgeSnap === 'function') {
    window.petAPI.checkEdgeSnap().then((res) => {
      dockedEdge = res && (res.edge === 'left' || res.edge === 'right') ? res.edge : null;
      if (dockedEdge && !overPet && !panelVisible()) schedulePeek(650);
    }).catch(() => {});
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
  clearTimeout(tapTimer);
  if (!isPetPixelOpaque(e.clientX, e.clientY)) return;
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

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    lastFitKey = '';
    requestPetFit();
  }).catch(() => {});
}
