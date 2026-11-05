'use strict';

const grid = document.getElementById('grid');
const toggleBtn = document.getElementById('toggleBtn');
const quitBtn = document.getElementById('quitBtn');
const countEl = document.getElementById('count');
const searchEl = document.getElementById('search');
const heroImg = document.getElementById('heroImg');
const heroName = document.getElementById('heroName');
const heroTitle = document.getElementById('heroTitle');
const variantBar = document.getElementById('variantBar');
const variantChip = document.getElementById('variantChip');
const footerSel = document.getElementById('footerSel');
const sizeRange = document.getElementById('sizeRange');
const sizeVal = document.getElementById('sizeVal');
const topCheck = document.getElementById('topCheck');
const throughCheck = document.getElementById('throughCheck');
const hotkeyLabel = document.getElementById('hotkeyLabel');
const minBtn = document.getElementById('minBtn');
const closeBtn = document.getElementById('closeBtn');
const appearance = document.getElementById('appearance');
const appearToggle = document.getElementById('appearToggle');
const appearHint = document.getElementById('appearHint');
const appearChevron = document.getElementById('appearChevron');
const cropEditBtn = document.getElementById('cropEditBtn');
const heroArtBtn = document.getElementById('heroArtBtn');
const openGrokBtn = document.getElementById('openGrokBtn');
const addCharBtn = document.getElementById('addCharBtn');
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
const renameCharBtn = document.getElementById('renameCharBtn');
const cropModal = document.getElementById('cropModal');
const cropCloseBtn = document.getElementById('cropCloseBtn');
const cropCancelBtn = document.getElementById('cropCancelBtn');
const cropSaveBtn = document.getElementById('cropSaveBtn');
const cropResetBtn = document.getElementById('cropResetBtn');
const cropImg = document.getElementById('cropImg');
const cropViewport = document.getElementById('cropViewport');
const cropZoom = document.getElementById('cropZoom');
const cropZoomVal = document.getElementById('cropZoomVal');
const cropSub = document.getElementById('cropSub');

let roster = [];
let index = 0;
let variantIndex = 0;
let petVisible = true;
let query = '';
/** @type {Record<string, {ox:number, oy:number, scale:number}>} */
let avatarCrops = {};
const avatarCache = new Map();
const APPEAR_KEY = 'xuanjian.appearCollapsed';
const SCALE_MIN = 0.5;
const SCALE_MAX = 3.5;

let cropSession = null;
/** @type {{ mode: 'character'|'variant'|'rename-character'|'rename-variant', imagePath: string|null, variantIndex?: number }} */
let addSession = null;

function ellipsize(s, n) {
  if (!s) return '';
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}

function hotkeyPretty(accel) {
  if (!accel) return 'Win+Alt+P';
  return accel
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/Super/g, 'Win')
    .replace(/\+/g, '+');
}

function cropKey(charId, vIdx) {
  return `${charId}::${vIdx || 0}`;
}

function getCrop(charId, vIdx) {
  return avatarCrops[cropKey(charId, vIdx)] || null;
}

function cacheKey(url, crop) {
  if (!crop) return url + '|auto';
  return `${url}|${crop.ox.toFixed(4)},${crop.oy.toFixed(4)},${crop.scale.toFixed(3)}`;
}

function clamp(n, a, b) {
  return Math.min(b, Math.max(a, n));
}

/** Strip leading "Name·" so 溪上翁·萧初庭 under name 溪上翁 → 萧初庭 */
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

function footerText(ch, v) {
  if (!ch) return '未选择';
  const sub = secondaryLabel(ch.name, ch.title, v && v.label);
  return sub ? `当前：${ch.name} · ${sub}` : `当前：${ch.name}`;
}

/**
 * Shared crop math used by BOTH the live editor preview and makeAvatar.
 * ox/oy = focal point in image UV (0..1 = within image; may go outside for free pan)
 * scale = zoom vs cover-fit of full image into the circle
 * Returns { left, top, dispW, dispH } in circle pixels for a circle of diameter D.
 */
function layoutInCircle(w, h, crop, D) {
  const scale = clamp(Number(crop && crop.scale) || 1, SCALE_MIN, SCALE_MAX);
  const ox = Number(crop && crop.ox);
  const oy = Number(crop && crop.oy);
  const fx = Number.isFinite(ox) ? ox : 0.5;
  const fy = Number.isFinite(oy) ? oy : 0.22;
  const cover = Math.max(D / w, D / h) * scale;
  const dispW = w * cover;
  const dispH = h * cover;
  const left = D / 2 - fx * dispW;
  const top = D / 2 - fy * dispH;
  return { left, top, dispW, dispH, scale, ox: fx, oy: fy };
}

/** Auto head-ish focal from opaque alpha bounds */
function autoCropParams(w, h, data, step, thr) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > thr) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) {
    return { ox: 0.5, oy: 0.22, scale: 1.15 };
  }
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  // Focus upper third of opaque figure (face / hat)
  const ox = (minX + bw / 2) / w;
  const oy = (minY + bh * 0.18) / h;
  // Zoom so roughly the head band fills ~70% of the circle
  const headBand = Math.max(bw * 0.55, bh * 0.28);
  const coverBase = Math.max(1 / w, 1 / h); // relative
  // At scale=1, cover uses max(D/w,D/h). Prefer face filling circle:
  const faceFill = Math.max(w, h) / Math.max(32, headBand);
  const scale = clamp(faceFill * 0.55, 0.85, 2.2);
  void coverBase;
  return { ox, oy, scale };
}

async function makeAvatar(url, size = 96, crop = null) {
  const key = cacheKey(url, crop);
  if (avatarCache.has(key)) return avatarCache.get(key);
  const promise = (async () => {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode().catch(() => {});
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return url;

    let params = crop;
    if (!params) {
      const probe = document.createElement('canvas');
      probe.width = w;
      probe.height = h;
      const pctx = probe.getContext('2d', { willReadFrequently: true });
      pctx.drawImage(img, 0, 0);
      const data = pctx.getImageData(0, 0, w, h).data;
      const step = Math.max(1, Math.floor(Math.min(w, h) / 400));
      params = autoCropParams(w, h, data, step, 16);
    }

    const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
    const px = size * dpr;
    const out = document.createElement('canvas');
    out.width = px;
    out.height = px;
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.beginPath();
    octx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
    octx.closePath();
    octx.clip();
    octx.fillStyle = '#141418';
    octx.fillRect(0, 0, px, px);

    const lay = layoutInCircle(w, h, params, px);
    octx.drawImage(img, lay.left, lay.top, lay.dispW, lay.dispH);
    return out.toDataURL('image/png');
  })();
  avatarCache.set(key, promise);
  return promise;
}

function invalidateAvatarCacheFor(url) {
  for (const k of [...avatarCache.keys()]) {
    if (k === url || k.startsWith(url + '|')) avatarCache.delete(k);
  }
}

function currentChar() {
  return roster[index] || null;
}

function renderHero() {
  const ch = currentChar();
  if (!ch) {
    heroName.textContent = '—';
    heroTitle.textContent = '尚未选择角色';
    heroImg.removeAttribute('src');
    variantBar.hidden = true;
    variantChip.textContent = '';
    footerSel.textContent = '未选择';
    if (renameCharBtn) renameCharBtn.hidden = true;
    return;
  }
  const variants = ch.variants || [];
  const v = variants[variantIndex] || variants[0];
  const url = (v && v.petUrl) || ch.petUrl;
  const crop = getCrop(ch.id, variantIndex);
  heroName.textContent = ch.name;
  heroTitle.textContent = displayTitle(ch, v);
  makeAvatar(url, 160, crop).then((src) => { heroImg.src = src; });
  footerSel.textContent = footerText(ch, v);

  if (renameCharBtn) {
    renameCharBtn.hidden = !ch.custom;
  }

  variantBar.hidden = false;
  variantBar.innerHTML = '';
  const showAllVariants = variants.length > 1 || variants.some((vv) => vv.custom);
  if (showAllVariants) {
    variants.forEach((vv, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'variant-btn' + (i === variantIndex ? ' active' : '') + (vv.custom ? ' custom-variant' : '');
      const label = secondaryLabel(ch.name, ch.title, vv.label) || vv.label || `造型 ${i + 1}`;
      b.textContent = label;
      if (vv.custom || ch.custom) {
        b.title = '单击切换；点 ✎ 改名';
        const edit = document.createElement('span');
        edit.className = 'v-edit';
        edit.textContent = '✎';
        b.appendChild(edit);
        b.addEventListener('click', (e) => {
          // click near right edge → rename
          const rect = b.getBoundingClientRect();
          if (e.clientX >= rect.right - 28) {
            e.stopPropagation();
            openRenameVariantModal(i, vv.label || label);
            return;
          }
          window.petAPI.setVariant(i);
          window.petAPI.showPet();
        });
        b.addEventListener('dblclick', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openRenameVariantModal(i, vv.label || label);
        });
      } else {
        b.addEventListener('click', () => {
          window.petAPI.setVariant(i);
          window.petAPI.showPet();
        });
      }
      variantBar.appendChild(b);
    });
  }
  const addV = document.createElement('button');
  addV.type = 'button';
  addV.className = 'variant-btn add-variant';
  addV.textContent = '＋ 添加造型';
  addV.title = '为当前角色添加一套衣服/造型';
  addV.addEventListener('click', (e) => {
    e.stopPropagation();
    openAddModal('variant');
  });
  variantBar.appendChild(addV);
  variantChip.textContent = variants.length > 1 ? `${variants.length} 套造型` : '单套立绘';
}

function filteredRoster() {
  const q = query.trim().toLowerCase();
  if (!q) return roster;
  return roster.filter((c) => {
    const blob = `${c.name} ${c.title || ''} ${(c.variants || []).map((v) => v.label).join(' ')}`.toLowerCase();
    return blob.includes(q);
  });
}

async function renderGrid() {
  const list = filteredRoster();
  countEl.textContent = query.trim()
    ? `显示 ${list.length} / ${roster.length}`
    : `${roster.length} 位角色`;
  grid.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const ch of list) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card' + (ch.index === index ? ' selected' : '');
    const subClean = secondaryLabel(ch.name, ch.title, null);
    card.title = ch.name + (subClean ? ' · ' + subClean : '');

    const check = document.createElement('span');
    check.className = 'check';
    check.textContent = '✓';

    const ring = document.createElement('div');
    ring.className = 'avatar-ring';
    const av = document.createElement('img');
    av.className = 'avatar';
    av.alt = ch.name;
    av.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const crop = getCrop(ch.id, ch.index === index ? variantIndex : 0);
    makeAvatar(ch.petUrl, 96, crop).then((url) => { av.src = url; });
    ring.appendChild(av);

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = ellipsize(ch.name, 8);

    const sub = document.createElement('div');
    sub.className = 'sub';
    sub.textContent = ellipsize(subClean || '水墨立绘', 14);

    card.append(check, ring, name, sub);
    if ((ch.variantCount || 1) > 1) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = `${ch.variantCount} 套`;
      card.appendChild(tag);
    }
    if (ch.custom) {
      const ren = document.createElement('button');
      ren.type = 'button';
      ren.className = 'rename-chip';
      ren.textContent = '改名';
      ren.title = '修改自定义角色名称';
      ren.addEventListener('click', (e) => {
        e.stopPropagation();
        window.petAPI.select(ch.index);
        openRenameCharacterModal(ch);
      });
      card.appendChild(ren);
    }

    card.addEventListener('click', () => {
      window.petAPI.select(ch.index);
      window.petAPI.showPet();
    });
    frag.appendChild(card);
  }

  // Always reserve a visible entry to add characters
  const addCard = document.createElement('button');
  addCard.type = 'button';
  addCard.className = 'card add-card';
  addCard.title = '添加自定义角色';
  const plus = document.createElement('div');
  plus.className = 'add-plus';
  plus.textContent = '＋';
  const addLab = document.createElement('div');
  addLab.className = 'add-label';
  addLab.textContent = '添加角色';
  const addHint = document.createElement('div');
  addHint.className = 'add-hint';
  addHint.textContent = '导入 PNG 立绘';
  addCard.append(plus, addLab, addHint);
  addCard.addEventListener('click', () => openAddModal('character'));
  frag.appendChild(addCard);

  grid.appendChild(frag);
}

function renderControls(state) {
  toggleBtn.textContent = petVisible ? '隐藏桌宠' : '显示桌宠';
  sizeRange.value = String(state.displayHeight || 420);
  sizeVal.textContent = String(state.displayHeight || 420);
  topCheck.checked = state.alwaysOnTop !== false;
  throughCheck.checked = !!state.clickThrough;
  const pretty = hotkeyPretty(state.hotkey);
  const parts = pretty.split('+');
  hotkeyLabel.textContent = parts[0] || 'Win';
  const kbds = document.querySelectorAll('.hotkey-hint kbd');
  if (kbds.length >= 3) {
    kbds[0].textContent = parts[0] || 'Win';
    kbds[1].textContent = parts[1] || 'Alt';
    kbds[2].textContent = parts[2] || 'P';
  }
}

function applyAppearCollapsed(collapsed) {
  appearance.classList.toggle('collapsed', !!collapsed);
  appearToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  appearHint.textContent = collapsed ? '点击展开' : '点击收起';
  appearChevron.textContent = collapsed ? '▸' : '▾';
}

function loadAppearCollapsed() {
  try {
    return localStorage.getItem(APPEAR_KEY) === '1';
  } catch (_) {
    return false;
  }
}

function saveAppearCollapsed(v) {
  try {
    localStorage.setItem(APPEAR_KEY, v ? '1' : '0');
  } catch (_) {}
}

function onState(data) {
  roster = data.roster || [];
  index = data.index || 0;
  variantIndex = data.variantIndex || 0;
  petVisible = !!data.petVisible;
  if (data.avatarCrops && typeof data.avatarCrops === 'object') {
    avatarCrops = data.avatarCrops;
  }
  renderHero();
  renderControls(data);
  renderGrid();
}

/* ---------- crop editor (same math as makeAvatar) ---------- */

function softClampFocal(ox, oy) {
  // Allow well past edges so cutouts can sit anywhere in the circle
  return {
    ox: clamp(ox, -1.2, 2.2),
    oy: clamp(oy, -1.2, 2.2),
  };
}

async function computeAutoDraft(url) {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const probe = document.createElement('canvas');
    probe.width = w;
    probe.height = h;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;
    const step = Math.max(1, Math.floor(Math.min(w, h) / 400));
    return autoCropParams(w, h, data, step, 16);
  } catch (_) {
    return { ox: 0.5, oy: 0.22, scale: 1.15 };
  }
}

async function openCropEditor() {
  const ch = currentChar();
  if (!ch) return;
  const variants = ch.variants || [];
  const v = variants[variantIndex] || variants[0];
  const url = (v && v.petUrl) || ch.petUrl;
  if (!url) return;

  const existing = getCrop(ch.id, variantIndex);
  const draft = existing
    ? { ox: existing.ox, oy: existing.oy, scale: existing.scale }
    : await computeAutoDraft(url);

  cropSession = {
    charId: ch.id,
    variantIndex,
    url,
    draft,
    dragging: false,
    lastX: 0,
    lastY: 0,
    naturalW: 0,
    naturalH: 0,
  };

  const sub = secondaryLabel(ch.name, ch.title, v && v.label);
  cropSub.textContent = sub
    ? `${ch.name} · ${sub} — 拖动取景，滚轮缩放`
    : `${ch.name} — 拖动取景，滚轮缩放`;
  cropZoom.value = String(Math.round((draft.scale || 1) * 100));
  cropZoomVal.textContent = `${(draft.scale || 1).toFixed(2)}×`;
  cropModal.hidden = false;

  cropImg.onload = () => {
    cropSession.naturalW = cropImg.naturalWidth;
    cropSession.naturalH = cropImg.naturalHeight;
    layoutCropImage();
  };
  if (cropImg.src === url && cropImg.complete && cropImg.naturalWidth) {
    cropSession.naturalW = cropImg.naturalWidth;
    cropSession.naturalH = cropImg.naturalHeight;
    layoutCropImage();
  } else {
    cropImg.src = url;
  }
}

function layoutCropImage() {
  if (!cropSession || !cropSession.naturalW) return;
  const vp = cropViewport.clientWidth;
  const { naturalW: w, naturalH: h, draft } = cropSession;
  const lay = layoutInCircle(w, h, draft, vp);
  // Soft-limit only; do NOT force cover-fill. Free pan for cutouts.
  const soft = softClampFocal(lay.ox, lay.oy);
  draft.ox = soft.ox;
  draft.oy = soft.oy;
  draft.scale = lay.scale;
  const again = layoutInCircle(w, h, draft, vp);

  cropImg.style.width = `${again.dispW}px`;
  cropImg.style.height = `${again.dispH}px`;
  cropImg.style.transform = `translate(${again.left}px, ${again.top}px)`;
  cropImg.style.left = '0';
  cropImg.style.top = '0';
}

function closeCropEditor() {
  cropModal.hidden = true;
  cropSession = null;
  cropViewport.classList.remove('dragging');
}

function saveCropEditor() {
  if (!cropSession) return;
  const { charId, variantIndex: vIdx, draft, url } = cropSession;
  const key = cropKey(charId, vIdx);
  avatarCrops = {
    ...avatarCrops,
    [key]: {
      ox: Number(draft.ox.toFixed(4)),
      oy: Number(draft.oy.toFixed(4)),
      scale: Number(clamp(draft.scale, SCALE_MIN, SCALE_MAX).toFixed(3)),
    },
  };
  invalidateAvatarCacheFor(url);
  window.petAPI.setAvatarCrop(charId, vIdx, avatarCrops[key]);
  closeCropEditor();
  renderHero();
  renderGrid();
}

async function resetCropEditor() {
  if (!cropSession) return;
  const { charId, variantIndex: vIdx, url } = cropSession;
  const key = cropKey(charId, vIdx);
  const next = { ...avatarCrops };
  delete next[key];
  avatarCrops = next;
  invalidateAvatarCacheFor(url);
  window.petAPI.clearAvatarCrop(charId, vIdx);
  cropSession.draft = await computeAutoDraft(url);
  cropZoom.value = String(Math.round(cropSession.draft.scale * 100));
  cropZoomVal.textContent = `${cropSession.draft.scale.toFixed(2)}×`;
  layoutCropImage();
  renderHero();
  renderGrid();
}

cropViewport.addEventListener('pointerdown', (e) => {
  if (!cropSession) return;
  cropSession.dragging = true;
  cropSession.lastX = e.clientX;
  cropSession.lastY = e.clientY;
  cropViewport.classList.add('dragging');
  cropViewport.setPointerCapture(e.pointerId);
});
cropViewport.addEventListener('pointermove', (e) => {
  if (!cropSession || !cropSession.dragging) return;
  const dx = e.clientX - cropSession.lastX;
  const dy = e.clientY - cropSession.lastY;
  cropSession.lastX = e.clientX;
  cropSession.lastY = e.clientY;
  const vp = cropViewport.clientWidth;
  const { naturalW: w, naturalH: h, draft } = cropSession;
  const lay = layoutInCircle(w, h, draft, vp);
  draft.ox -= dx / lay.dispW;
  draft.oy -= dy / lay.dispH;
  layoutCropImage();
});
function endDrag(e) {
  if (!cropSession) return;
  cropSession.dragging = false;
  cropViewport.classList.remove('dragging');
  try { cropViewport.releasePointerCapture(e.pointerId); } catch (_) {}
}
cropViewport.addEventListener('pointerup', endDrag);
cropViewport.addEventListener('pointercancel', endDrag);
cropViewport.addEventListener('wheel', (e) => {
  if (!cropSession) return;
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.08 : 0.08;
  cropSession.draft.scale = clamp((cropSession.draft.scale || 1) + delta, SCALE_MIN, SCALE_MAX);
  cropZoom.value = String(Math.round(cropSession.draft.scale * 100));
  cropZoomVal.textContent = `${cropSession.draft.scale.toFixed(2)}×`;
  layoutCropImage();
}, { passive: false });

cropZoom.addEventListener('input', () => {
  if (!cropSession) return;
  cropSession.draft.scale = clamp(Number(cropZoom.value) / 100, SCALE_MIN, SCALE_MAX);
  cropZoomVal.textContent = `${cropSession.draft.scale.toFixed(2)}×`;
  layoutCropImage();
});

cropEditBtn.addEventListener('click', () => { openCropEditor(); });
heroArtBtn.addEventListener('click', () => { openCropEditor(); });
cropCloseBtn.addEventListener('click', closeCropEditor);
cropCancelBtn.addEventListener('click', closeCropEditor);
cropSaveBtn.addEventListener('click', saveCropEditor);
cropResetBtn.addEventListener('click', () => { resetCropEditor(); });
cropModal.addEventListener('click', (e) => {
  if (e.target === cropModal) closeCropEditor();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && cropSession) closeCropEditor();
});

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
    if (!ch) {
      addError.textContent = '请先选择一个角色';
    }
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
    addSub.textContent = '选择一张透明底 PNG 立绘，将保存到本机自定义库并出现在角色列表';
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
    console.warn(err);
  }
}

async function confirmAdd() {
  addError.textContent = '';
  if (!addSession) return;
  addConfirmBtn.disabled = true;
  try {
    if (addSession.mode === 'rename-character') {
      const ch = currentChar();
      if (!ch || !ch.custom) {
        addError.textContent = '仅自定义角色可改名';
        addConfirmBtn.disabled = false;
        return;
      }
      const name = (addNameInput.value || '').trim();
      if (!name) {
        addError.textContent = '请填写角色名称';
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
      if (!ch) {
        addError.textContent = '请先选择角色';
        addConfirmBtn.disabled = false;
        return;
      }
      const label = (addLabelInput.value || '').trim();
      if (!label) {
        addError.textContent = '请填写造型名称';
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
      if (!ch) {
        addError.textContent = '请先选择角色';
        addConfirmBtn.disabled = false;
        return;
      }
      const label = (addLabelInput.value || '').trim();
      if (!label) {
        addError.textContent = '请填写造型名称';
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

addCharBtn.addEventListener('click', () => openAddModal('character'));
if (renameCharBtn) {
  renameCharBtn.addEventListener('click', () => openRenameCharacterModal());
}
addCloseBtn.addEventListener('click', closeAddModal);
addCancelBtn.addEventListener('click', closeAddModal);
addPickBtn.addEventListener('click', () => { pickAddImage(); });
addConfirmBtn.addEventListener('click', () => { confirmAdd(); });
addModal.addEventListener('click', (e) => {
  if (e.target === addModal) closeAddModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && addSession) closeAddModal();
});

openGrokBtn.addEventListener('click', () => {
  if (window.petAPI && typeof window.petAPI.openGrok === 'function') {
    window.petAPI.openGrok();
  }
});

appearToggle.addEventListener('click', () => {
  const next = !appearance.classList.contains('collapsed');
  applyAppearCollapsed(next);
  saveAppearCollapsed(next);
});
applyAppearCollapsed(loadAppearCollapsed());

let sizeTimer = null;
sizeRange.addEventListener('input', () => {
  sizeVal.textContent = sizeRange.value;
  clearTimeout(sizeTimer);
  sizeTimer = setTimeout(() => {
    window.petAPI.setHeight(Number(sizeRange.value));
  }, 80);
});

topCheck.addEventListener('change', () => {
  window.petAPI.setAlwaysOnTop(topCheck.checked);
});
throughCheck.addEventListener('change', () => {
  window.petAPI.setClickThrough(throughCheck.checked);
});

searchEl.addEventListener('input', () => {
  query = searchEl.value || '';
  renderGrid();
});

toggleBtn.addEventListener('click', () => window.petAPI.togglePet());
quitBtn.addEventListener('click', () => window.petAPI.quit());
minBtn.addEventListener('click', () => window.petAPI.minimizeManager());
closeBtn.addEventListener('click', () => window.petAPI.minimizeManager());

window.petAPI.getState().then(onState);
window.petAPI.onManagerState(onState);
