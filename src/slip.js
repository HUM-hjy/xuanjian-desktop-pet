'use strict';

(function () {
  const F = window.XJFormat;
  const panel = document.getElementById('panel');
  const pomoPill = document.getElementById('pomoPill');
  const pillTime = document.getElementById('pillTime');
  const pillToggle = document.getElementById('pillToggle');
  const pillExpand = document.getElementById('pillExpand');
  const pillProgressBar = document.getElementById('pillProgressBar');
  const lineEl = document.getElementById('line');

  const digits = document.getElementById('digits');
  const digitsInput = document.getElementById('digitsInput');
  const labelFocus = document.getElementById('labelFocus');
  const labelBreak = document.getElementById('labelBreak');
  const pomoProgressBar = document.getElementById('pomoProgressBar');
  const pomoAction = document.getElementById('pomoAction');
  const pomoActionText = document.getElementById('pomoActionText');
  const pomoRestart = document.getElementById('pomoRestart');
  const pomoMinimize = document.getElementById('pomoMinimize');
  const presetBtns = Array.from(document.querySelectorAll('.preset-btn'));

  const dockMemo = document.getElementById('dockMemo');
  const memoCount = document.getElementById('memoCount');
  const taskList = document.getElementById('taskList');
  const taskForm = document.getElementById('taskForm');
  const taskAdd = document.getElementById('taskAdd');
  const taskAddHead = document.getElementById('taskAddHead');
  const taskError = document.getElementById('taskError');

  const sealInternal = document.getElementById('sealInternal');
  const sealExtend = document.getElementById('sealExtend');

  const dockPanelBtns = Array.from(document.querySelectorAll('.dock-btn[data-panel]'));
  const dockAgents = document.getElementById('dockAgents');
  const agentItems = Array.from(document.querySelectorAll('.agent-item[data-agent]'));

  let state = null;
  let activePanel = null; // null | 'pomo' | 'memo' | 'desk' | 'agents'
  let viewing = 'focus';
  let editing = false;
  let editingWhich = 'focus';
  let formMode = null;
  let taskSig = '';
  const history = { cpu: [], mem: [], gpu: [], net: [] };
  let lastHwSample = null;
  const lineQueue = [];
  let lineTimer = 0;
  let fitQueued = false;

  function queueFit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => {
      fitQueued = false;
      if (typeof window.requestPetFit === 'function') window.requestPetFit();
    });
  }

  async function openPanel(name) {
    if (!name) {
      closePanel();
      return;
    }
    const wasHidden = !activePanel;
    if (wasHidden && window.petAPI && typeof window.petAPI.getAnchorSide === 'function') {
      try {
        const side = await window.petAPI.getAnchorSide();
        if (typeof window.setPetPanelSide === 'function') window.setPetPanelSide(side);
      } catch (_) {}
    }
    activePanel = name;
    if (window.petAPI && typeof window.petAPI.setAgentsPanelOpen === 'function') {
      window.petAPI.setAgentsPanelOpen(name === 'agents');
    }
    if (name === 'agents' && window.petAPI && typeof window.petAPI.getAgentStatuses === 'function') {
      window.petAPI.getAgentStatuses().then(applyAgentStatuses).catch(() => {});
    }
    if (typeof window.onPetPanelVisibilityChange === 'function') {
      window.onPetPanelVisibilityChange(true);
    }
    render();
  }

  function closePanel() {
    if (editing) closeEditor(false);
    if (formMode) closeForm();
    activePanel = null;
    if (window.petAPI && typeof window.petAPI.setAgentsPanelOpen === 'function') {
      window.petAPI.setAgentsPanelOpen(false);
    }
    if (typeof window.onPetPanelVisibilityChange === 'function') {
      window.onPetPanelVisibilityChange(false);
    }
    if (typeof window.setPetPanelSide === 'function') window.setPetPanelSide(null);
    render();
  }

  function togglePanel(name) {
    if (activePanel === name) closePanel();
    else openPanel(name);
  }

  function applyChrome() {
    panel.hidden = !activePanel;
    panel.dataset.view = activePanel || '';

    dockPanelBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.panel === activePanel);
    });

    const active = state && state.displays ? state.displays.active : null;
    sealInternal.classList.toggle('is-cinnabar', active === 'external');
    sealInternal.classList.toggle('hollow', active !== 'external');
    sealExtend.classList.toggle('is-cinnabar', active === 'extend');
    sealExtend.classList.toggle('hollow', active !== 'extend');

    const inRound = !!(state && (state.status === 'running' || state.status === 'paused'));
    pomoPill.hidden = !inRound || activePanel === 'pomo';
  }

  function displayWhich() {
    if (editing) return editingWhich;
    if (state && (state.status === 'running' || state.status === 'paused')) return state.phase === 'break' ? 'break' : 'focus';
    if (state && state.status === 'idle' && (state.armed === 'focus' || state.armed === 'break')) return state.armed;
    return viewing === 'break' ? 'break' : 'focus';
  }

  function minutesOf(which) {
    if (!state) return which === 'break' ? 5 : 25;
    return which === 'break' ? state.breakMinutes : state.focusMinutes;
  }

  function digitText() {
    if (!state) return F.formatMinutes(25);
    const which = displayWhich();
    const inRound = state.status === 'running' || state.status === 'paused';
    if (!editing && inRound && which === (state.phase === 'break' ? 'break' : 'focus')) {
      return F.formatClock(state.remainingMs);
    }
    return F.formatMinutes(minutesOf(which));
  }

  function actionText() {
    if (!state || state.status === 'idle') return '开始';
    if (state.status === 'running') return '暂停';
    if (state.status === 'paused') return '继续';
    return state.phase === 'focus' ? '开始休息' : '再专注';
  }

  function progressRatio() {
    if (!state) return 0;
    if (state.status === 'ended') return 1;
    if (state.status !== 'running' && state.status !== 'paused') return 0;
    const totalMs = Math.max(1, minutesOf(state.phase === 'break' ? 'break' : 'focus') * 60000);
    return Math.min(1, Math.max(0, (totalMs - state.remainingMs) / totalMs));
  }

  function renderPomo() {
    const which = displayWhich();
    labelFocus.classList.toggle('is-current', which === 'focus');
    labelBreak.classList.toggle('is-current', which === 'break');
    if (!editing) digits.textContent = digitText();
    digits.hidden = editing;
    digitsInput.hidden = !editing;

    pomoActionText.textContent = actionText();
    pomoAction.dataset.running = state && state.status === 'running' ? '1' : '0';

    const inRound = !!(state && (state.status === 'running' || state.status === 'paused'));
    pomoRestart.hidden = !inRound;
    pomoMinimize.hidden = !inRound;

    const currentMin = minutesOf(which);
    presetBtns.forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.min) === currentMin);
    });

    const pct = (progressRatio() * 100).toFixed(1) + '%';
    pomoProgressBar.style.width = pct;
    pillProgressBar.style.width = pct;

    const clockText = state && inRound ? F.formatClock(state.remainingMs) : digitText();
    pillTime.textContent = clockText;
    pomoPill.dataset.phase = state && state.phase === 'break' ? 'break' : 'focus';
    pomoPill.dataset.paused = state && state.status === 'paused' ? '1' : '0';
  }

  function taskSignature(tasks) {
    return (tasks || []).map((t) => [t.id, t.dueAt, t.text, t.overdue ? 1 : 0].join('|')).join('\n');
  }

  function makeTrashSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l1.setAttribute('x1', '6'); l1.setAttribute('y1', '6'); l1.setAttribute('x2', '18'); l1.setAttribute('y2', '18');
    const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l2.setAttribute('x1', '18'); l2.setAttribute('y1', '6'); l2.setAttribute('x2', '6'); l2.setAttribute('y2', '18');
    svg.append(l1, l2);
    return svg;
  }

  function renderTasks() {
    const tasks = (state && state.tasks) || [];
    const hasTasks = tasks.length > 0;
    if (dockMemo) dockMemo.dataset.hasTasks = hasTasks ? '1' : '0';
    if (memoCount) memoCount.textContent = String(tasks.length);

    const sig = taskSignature(tasks);
    if (sig === taskSig) return;
    taskSig = sig;
    const scroller = document.getElementById('taskScroll');
    const top = scroller.scrollTop;
    taskList.textContent = '';
    if (!tasks.length) {
      const li = document.createElement('li');
      li.className = 'task-empty';
      li.textContent = '尚无备忘事项';
      taskList.appendChild(li);
    } else {
      tasks.forEach((task) => {
        const li = document.createElement('li');
        li.className = 'task' + (task.overdue ? ' is-overdue' : '');
        const tick = document.createElement('button');
        tick.type = 'button';
        tick.className = 'tick';
        tick.setAttribute('aria-label', '完成');
        tick.title = '标记完成';
        tick.addEventListener('mousedown', (e) => e.stopPropagation());
        tick.addEventListener('click', (e) => {
          e.stopPropagation();
          act({ type: 'complete-task', id: task.id });
        });
        const time = document.createElement('span');
        time.className = 'task-time';
        time.textContent = F.formatTaskWhen(task.date, task.time);
        const text = document.createElement('button');
        text.type = 'button';
        text.className = 'task-text';
        text.textContent = task.text;
        text.title = task.text + '（点击编辑）';
        text.addEventListener('click', (e) => {
          e.stopPropagation();
          openForm(task);
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'task-del';
        del.title = '删除';
        del.appendChild(makeTrashSvg());
        del.addEventListener('mousedown', (e) => e.stopPropagation());
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          act({ type: 'delete-task', id: task.id });
        });
        li.append(tick, time, text, del);
        taskList.appendChild(li);
      });
    }
    scroller.scrollTop = top;
  }

  function render() {
    applyChrome();
    renderPomo();
    renderTasks();
    queueFit();
  }

  function applyAgentStatuses(statuses) {
    if (!statuses || typeof statuses !== 'object') return;
    let anyOnline = false;
    agentItems.forEach((btn) => {
      const id = btn.dataset.agent;
      const st = statuses[id];
      const online = !!(st && st.running);
      if (online) anyOnline = true;
      const badge = btn.querySelector('.agent-status');
      const txt = btn.querySelector('.agent-status-text');
      if (badge) badge.dataset.status = online ? 'online' : 'offline';
      if (txt) txt.textContent = (st && st.label) || (online ? '运行中' : '未启动');
    });
    if (dockAgents) dockAgents.dataset.anyOnline = anyOnline ? '1' : '0';
  }

  function applyState(next) {
    if (!next || typeof next !== 'object' || next.error) return;
    const prev = state;
    if (prev && prev.status !== 'ended' && next.status === 'ended') {
      viewing = next.phase === 'focus' ? 'break' : 'focus';
    }
    if (prev && typeof window.showPetQuote === 'function') {
      if (prev.status === 'idle' && next.status === 'running' && next.phase === 'focus') {
        window.showPetQuote('pomo-start');
      } else if (prev.status !== 'ended' && next.status === 'ended') {
        window.showPetQuote(next.phase === 'break' ? 'break-end' : 'pomo-end');
      }
    }
    if (next.armed === 'focus' || next.armed === 'break') viewing = next.armed;
    state = next;
    render();
  }

  function errorText(code) {
    if (code === 'bad-when') return '日期或时刻格式有误（如 2026-12-08 / 19:30）';
    if (code === 'bad-text') return '请填写备忘内容';
    if (code === 'bad-minutes') return '分钟数应在 1–180 之间';
    return '';
  }

  async function act(action) {
    if (!window.petAPI || typeof window.petAPI.toolsAction !== 'function') return null;
    const res = await window.petAPI.toolsAction(action);
    if (res && !res.error) applyState(res);
    if (res && res.error) {
      const msg = errorText(res.error);
      if (msg) {
        taskError.hidden = false;
        taskError.textContent = msg;
      }
    }
    return res;
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function defaultWhen() {
    const t = new Date(Date.now() + 60 * 60 * 1000);
    return {
      date: t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()),
      time: pad(t.getHours()) + ':' + pad(t.getMinutes()),
      text: '',
    };
  }

  function openForm(task) {
    formMode = task ? task.id : 'new';
    const seed = task || defaultWhen();
    document.getElementById('taskDate').value = seed.date || '';
    document.getElementById('taskTime').value = seed.time || '';
    document.getElementById('taskText').value = seed.text || '';
    document.getElementById('formKicker').textContent = task ? '编辑备忘' : '添一笔';
    taskError.hidden = true;
    taskForm.hidden = false;
    taskAdd.hidden = true;
    taskList.hidden = true;
    queueFit();
    const focusEl = task ? document.getElementById('taskText') : document.getElementById('taskDate');
    if (focusEl) focusEl.focus();
  }

  function closeForm() {
    formMode = null;
    taskForm.hidden = true;
    taskAdd.hidden = false;
    taskList.hidden = false;
    taskError.hidden = true;
    queueFit();
  }

  function openEditor(which) {
    editing = true;
    editingWhich = which === 'break' ? 'break' : 'focus';
    digits.hidden = true;
    digitsInput.hidden = false;
    digitsInput.value = String(minutesOf(editingWhich));
    renderPomo();
    digitsInput.focus();
    digitsInput.select();
  }

  function closeEditor(commit) {
    const which = editingWhich;
    const raw = digitsInput.value.trim();
    editing = false;
    digits.hidden = false;
    digitsInput.hidden = true;
    if (!commit || !/^\d{1,3}$/.test(raw)) {
      renderPomo();
      return;
    }
    act({ type: 'set-minutes', which, minutes: Number(raw) });
  }

  function enqueueLine(text) {
    if (!text) return;
    lineQueue.push(String(text));
    pumpLine();
  }

  function pumpLine() {
    if (lineTimer) return;
    const text = lineQueue.shift();
    if (!text) return;
    lineEl.hidden = false;
    lineEl.textContent = text;
    lineTimer = window.setTimeout(() => {
      lineTimer = 0;
      if (lineQueue.length) pumpLine();
      else {
        lineEl.hidden = true;
        lineEl.textContent = '';
      }
    }, 4600);
  }

  function pushHist(key, value) {
    const arr = history[key];
    arr.push(value);
    if (arr.length > 36) arr.shift();
  }

  function sparkColor() {
    const c = getComputedStyle(document.documentElement).getPropertyValue('--p-spark').trim();
    return c || 'rgba(214, 182, 118, 0.65)';
  }

  function sparkline(values, pct) {
    const w = 40;
    const h = 13;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.setAttribute('aria-hidden', 'true');
    const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (nums.length < 2) return svg;
    const min = 0;
    const max = pct ? 100 : Math.max.apply(null, nums.concat([1]));
    const span = max - min || 1;
    const pts = [];
    values.forEach((v, i) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return;
      const x = values.length === 1 ? 0 : (i / (values.length - 1)) * (w - 1);
      const y = (h - 1) - ((v - min) / span) * (h - 2);
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    });
    if (pts.length < 2) return svg;
    const pl = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    pl.setAttribute('points', pts.join(' '));
    pl.setAttribute('fill', 'none');
    pl.setAttribute('stroke', sparkColor());
    pl.setAttribute('stroke-width', '1.15');
    pl.setAttribute('stroke-linejoin', 'round');
    pl.setAttribute('stroke-linecap', 'round');
    svg.appendChild(pl);
    return svg;
  }

  function paintSpark(id, values, pct) {
    const host = document.getElementById(id);
    if (!host) return;
    host.textContent = '';
    host.appendChild(sparkline(values, pct));
  }

  function renderSparks() {
    paintSpark('sparkCpu', history.cpu, true);
    paintSpark('sparkMem', history.mem, true);
    paintSpark('sparkGpu', history.gpu, true);
    paintSpark('sparkNet', history.net, false);
  }

  function onHardware(sample) {
    if (!sample) return;
    lastHwSample = sample;
    const cpu = Number.isFinite(sample.cpu) ? sample.cpu : null;
    const mem = Number.isFinite(sample.mem) ? sample.mem : null;
    const gpu = Number.isFinite(sample.gpu) ? sample.gpu : null;
    const up = Number.isFinite(sample.up) ? sample.up : null;
    const down = Number.isFinite(sample.down) ? sample.down : null;
    pushHist('cpu', cpu);
    pushHist('mem', mem);
    pushHist('gpu', gpu);
    pushHist('net', up == null || down == null ? null : up + down);
    document.getElementById('hwCpu').textContent = F.formatPercent(cpu);
    document.getElementById('hwMem').textContent = F.formatPercent(mem);
    document.getElementById('hwGpu').textContent = gpu == null ? '读不到' : F.formatPercent(gpu);
    document.getElementById('hwNet').textContent = F.formatNet(up, down);
    renderSparks();
  }

  window.onPetThemeChange = function () {
    if (lastHwSample) renderSparks();
  };

  panel.addEventListener('mousedown', (e) => e.stopPropagation());
  pomoPill.addEventListener('mousedown', (e) => e.stopPropagation());
  panel.addEventListener('dblclick', (e) => e.stopPropagation());
  pomoPill.addEventListener('dblclick', (e) => e.stopPropagation());

  dockPanelBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePanel(btn.dataset.panel);
    });
  });

  document.querySelectorAll('[data-close-panel]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closePanel();
    });
  });

  pillToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'toggle' });
  });

  pillExpand.addEventListener('click', (e) => {
    e.stopPropagation();
    openPanel('pomo');
  });

  pomoMinimize.addEventListener('click', (e) => {
    e.stopPropagation();
    closePanel();
  });

  labelFocus.addEventListener('click', () => {
    viewing = 'focus';
    if (state && (state.status === 'running' || state.status === 'paused')) openEditor('focus');
    else renderPomo();
  });

  labelBreak.addEventListener('click', () => {
    viewing = 'break';
    if (state && (state.status === 'running' || state.status === 'paused')) openEditor('break');
    else renderPomo();
  });

  digits.addEventListener('click', (e) => {
    e.stopPropagation();
    openEditor(displayWhich());
  });

  digitsInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      closeEditor(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeEditor(false);
    }
  });

  digitsInput.addEventListener('blur', () => {
    if (editing) closeEditor(false);
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const mins = Number(btn.dataset.min);
      if (!Number.isFinite(mins) || mins < 1) return;
      act({ type: 'set-minutes', which: displayWhich(), minutes: mins });
    });
  });

  pomoAction.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'toggle' });
  });

  pomoRestart.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'restart' });
  });

  taskAdd.addEventListener('click', (e) => {
    e.stopPropagation();
    openForm(null);
  });

  if (taskAddHead) {
    taskAddHead.addEventListener('click', (e) => {
      e.stopPropagation();
      openForm(null);
    });
  }

  document.getElementById('taskCancel').addEventListener('click', (e) => {
    e.stopPropagation();
    closeForm();
  });

  taskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const date = document.getElementById('taskDate').value.trim();
    const time = document.getElementById('taskTime').value.trim();
    const text = document.getElementById('taskText').value.trim();
    const payload = formMode && formMode !== 'new'
      ? { type: 'update-task', id: formMode, date, time, text }
      : { type: 'add-task', date, time, text };
    act(payload).then((res) => {
      if (res && !res.error) closeForm();
    });
  });

  sealInternal.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'display', mode: 'external' });
  });

  sealExtend.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'display', mode: 'extend' });
  });

  agentItems.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.agent;
      const nameEl = btn.querySelector('.agent-meta strong');
      const agentName = nameEl ? nameEl.textContent : id;
      if (window.petAPI && typeof window.petAPI.openAgent === 'function') {
        window.petAPI.openAgent(id);
      }
      if (typeof window.showPetQuote === 'function') {
        window.showPetQuote('agent', { agentName });
      }
      closePanel();
    });
  });

  ['panel', 'pomoPill', 'digitsInput', 'taskDate', 'taskTime', 'taskText'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('keydown', (e) => e.stopPropagation());
  });

  function boot() {
    render();
    if (!window.petAPI) return;
    if (typeof window.petAPI.getTools === 'function') {
      window.petAPI.getTools().then(applyState).catch(() => {});
    }
    if (typeof window.petAPI.getAgentStatuses === 'function') {
      window.petAPI.getAgentStatuses().then(applyAgentStatuses).catch(() => {});
    }
    if (typeof window.petAPI.onAgentStatuses === 'function') {
      window.petAPI.onAgentStatuses(applyAgentStatuses);
    }
    if (typeof window.petAPI.onToolsState === 'function') window.petAPI.onToolsState(applyState);
    if (typeof window.petAPI.onToolsLine === 'function') {
      window.petAPI.onToolsLine((payload) => enqueueLine(payload && payload.text));
    }
    if (typeof window.petAPI.onHardware === 'function') window.petAPI.onHardware(onHardware);
    if (typeof window.petAPI.onOpenPanel === 'function') {
      window.petAPI.onOpenPanel((name) => openPanel(name));
    }
  }

  boot();
})();
