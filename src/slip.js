'use strict';

(function () {
  const F = window.XJFormat;
  const slip = document.getElementById('slip');
  const sealWrap = document.getElementById('sealWrap');
  const seal = document.getElementById('seal');
  const sealTime = document.getElementById('sealTime');
  const lineEl = document.getElementById('line');
  const digits = document.getElementById('digits');
  const digitsInput = document.getElementById('digitsInput');
  const labelFocus = document.getElementById('labelFocus');
  const labelBreak = document.getElementById('labelBreak');
  const pomoAction = document.getElementById('pomoAction');
  const pomoRestart = document.getElementById('pomoRestart');
  const colPomo = document.getElementById('colPomo');
  const taskList = document.getElementById('taskList');
  const taskForm = document.getElementById('taskForm');
  const taskAdd = document.getElementById('taskAdd');
  const taskError = document.getElementById('taskError');
  const sealInternal = document.getElementById('sealInternal');
  const sealExtend = document.getElementById('sealExtend');

  let state = null;
  let mode = 'collapsed';
  let memoReturn = 'collapsed';
  let viewing = 'focus';
  let editing = false;
  let editingWhich = 'focus';
  let formMode = null;
  let taskSig = '';
  const history = { cpu: [], mem: [], gpu: [], net: [] };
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

  function focusSession(s) {
    return !!(s && s.phase === 'focus' && (s.status === 'running' || s.status === 'paused'));
  }

  function syncMode(prev, next) {
    const nowFocus = focusSession(next);
    const wasFocus = focusSession(prev);
    if (nowFocus && !wasFocus && mode !== 'memo') mode = 'seal';
    if (!nowFocus && mode === 'seal') mode = 'collapsed';
    if (nowFocus && mode === 'collapsed') mode = 'seal';
  }

  function applyChrome() {
    const session = focusSession(state);
    if (mode === 'seal' && !session) mode = 'collapsed';
    slip.hidden = mode === 'seal';
    slip.classList.toggle('is-collapsed', mode === 'collapsed');
    slip.classList.toggle('is-expanded', mode === 'expanded');
    slip.classList.toggle('is-memo', mode === 'memo');
    sealWrap.hidden = mode !== 'seal';
    const active = state && state.displays ? state.displays.active : 'internal';
    const cinnabarSeal = mode === 'expanded';
    sealInternal.classList.toggle('is-cinnabar', cinnabarSeal && active === 'internal');
    sealInternal.classList.toggle('hollow', !(cinnabarSeal && active === 'internal'));
    sealExtend.classList.toggle('is-cinnabar', cinnabarSeal && active === 'extend');
    sealExtend.classList.toggle('hollow', !(cinnabarSeal && active === 'extend'));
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

  function liveClock() {
    if (!state) return F.formatMinutes(25);
    if (state.status === 'running' || state.status === 'paused') return F.formatClock(state.remainingMs);
    if (state.status === 'ended') return '00:00';
    if (state.armed === 'break') return F.formatMinutes(state.breakMinutes);
    if (state.armed === 'focus') return F.formatMinutes(state.focusMinutes);
    return F.formatMinutes(state.focusMinutes);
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

  function renderPomo() {
    const which = displayWhich();
    labelFocus.classList.toggle('is-current', which === 'focus');
    labelBreak.classList.toggle('is-current', which === 'break');
    if (!editing) digits.textContent = digitText();
    digits.hidden = editing;
    digitsInput.hidden = !editing;
    pomoAction.textContent = actionText();
    const inRound = !!(state && (state.status === 'running' || state.status === 'paused'));
    pomoRestart.hidden = !inRound;
    colPomo.textContent = liveClock();
    sealTime.textContent = state && (state.status === 'running' || state.status === 'paused')
      ? F.formatClock(state.remainingMs)
      : digitText();
    seal.dataset.paused = state && state.status === 'paused' ? '1' : '0';
  }

  function taskSignature(tasks) {
    return (tasks || []).map((t) => [t.id, t.dueAt, t.text, t.overdue ? 1 : 0].join('|')).join('\n');
  }

  function renderTasks() {
    const tasks = (state && state.tasks) || [];
    const sig = taskSignature(tasks);
    if (sig === taskSig) return;
    taskSig = sig;
    const scroller = document.getElementById('taskScroll');
    const top = scroller.scrollTop;
    taskList.textContent = '';
    if (!tasks.length) {
      const li = document.createElement('li');
      li.className = 'task-empty';
      li.textContent = '尚无备忘';
      taskList.appendChild(li);
    } else {
      tasks.forEach((task) => {
        const li = document.createElement('li');
        li.className = 'task' + (task.overdue ? ' is-overdue' : '');
        const tick = document.createElement('button');
        tick.type = 'button';
        tick.className = 'tick';
        tick.setAttribute('aria-label', '完成');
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
        text.title = task.text;
        text.addEventListener('click', (e) => {
          e.stopPropagation();
          openForm(task);
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'task-del';
        del.textContent = '删';
        del.addEventListener('mousedown', (e) => e.stopPropagation());
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          act({ type: 'delete-task', id: task.id });
        });
        li.appendChild(tick);
        li.appendChild(time);
        li.appendChild(text);
        li.appendChild(del);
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

  function applyState(next) {
    if (!next || typeof next !== 'object' || next.error) return;
    const prev = state;
    if (prev && prev.status !== 'ended' && next.status === 'ended') {
      viewing = next.phase === 'focus' ? 'break' : 'focus';
    }
    if (next.armed === 'focus' || next.armed === 'break') viewing = next.armed;
    state = next;
    syncMode(prev, next);
    render();
  }

  function errorText(code) {
    if (code === 'bad-when') return '日期或时刻未合';
    if (code === 'bad-text') return '请写一句';
    if (code === 'bad-minutes') return '分钟未合';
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
    document.getElementById('formKicker').textContent = task ? '改一句' : '添一笔';
    document.getElementById('taskSave').textContent = '记下';
    taskError.hidden = true;
    taskForm.hidden = false;
    taskAdd.hidden = true;
    taskList.hidden = true;
    queueFit();
    const focusEl = task ? document.getElementById('taskText') : document.getElementById('taskDate');
    if (focusEl) focusEl.focus();
  }

  function openMemo(from) {
    memoReturn = from === 'expanded' ? 'expanded' : 'collapsed';
    mode = 'memo';
    render();
  }

  function closeMemo() {
    mode = memoReturn === 'expanded' ? 'expanded' : 'collapsed';
    if (focusSession(state) && mode !== 'expanded') mode = 'seal';
    closeForm();
    render();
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

  function sparkline(values, pct) {
    const w = 36;
    const h = 12;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.setAttribute('aria-hidden', 'true');
    const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (nums.length < 2) return svg;
    const min = pct ? 0 : 0;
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
    pl.setAttribute('stroke', 'rgba(44,38,31,0.55)');
    pl.setAttribute('stroke-width', '1');
    pl.setAttribute('stroke-linejoin', 'miter');
    pl.setAttribute('stroke-linecap', 'square');
    svg.appendChild(pl);
    return svg;
  }

  function paintSpark(id, values, pct) {
    const host = document.getElementById(id);
    host.textContent = '';
    host.appendChild(sparkline(values, pct));
  }

  function onHardware(sample) {
    if (!sample) return;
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
    paintSpark('sparkCpu', history.cpu, true);
    paintSpark('sparkMem', history.mem, true);
    paintSpark('sparkGpu', history.gpu, true);
    paintSpark('sparkNet', history.net, false);
  }

  slip.addEventListener('mousedown', (e) => e.stopPropagation());
  sealWrap.addEventListener('mousedown', (e) => e.stopPropagation());
  slip.addEventListener('dblclick', (e) => e.stopPropagation());
  sealWrap.addEventListener('dblclick', (e) => e.stopPropagation());

  document.querySelector('.slip-collapsed').addEventListener('click', (e) => {
    if (e.target.closest('#colPomo, #memoOpenCollapsed')) return;
    mode = 'expanded';
    render();
  });

  document.getElementById('memoOpenCollapsed').addEventListener('click', (e) => {
    e.stopPropagation();
    openMemo('collapsed');
  });
  document.getElementById('memoOpen').addEventListener('click', (e) => {
    e.stopPropagation();
    openMemo('expanded');
  });
  document.getElementById('memoClose').addEventListener('click', (e) => {
    e.stopPropagation();
    closeMemo();
  });

  colPomo.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'toggle' });
  });

  document.getElementById('collapseBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    mode = focusSession(state) ? 'seal' : 'collapsed';
    render();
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

  pomoAction.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'toggle' });
  });
  pomoRestart.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'restart' });
  });

  let sealTimer = 0;
  seal.addEventListener('click', (e) => {
    e.stopPropagation();
    if (sealTimer) {
      clearTimeout(sealTimer);
      sealTimer = 0;
      mode = 'expanded';
      render();
      return;
    }
    sealTimer = window.setTimeout(() => {
      sealTimer = 0;
      act({ type: 'toggle' });
    }, 260);
  });
  seal.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  taskAdd.addEventListener('click', (e) => {
    e.stopPropagation();
    openForm(null);
  });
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
    act({ type: 'display', mode: 'internal' });
  });
  sealExtend.addEventListener('click', (e) => {
    e.stopPropagation();
    act({ type: 'display', mode: 'extend' });
  });

  ['slip', 'sealWrap', 'digitsInput', 'taskDate', 'taskTime', 'taskText'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('keydown', (e) => e.stopPropagation());
  });

  function boot() {
    slip.hidden = false;
    render();
    if (!window.petAPI || typeof window.petAPI.getTools !== 'function') return;
    window.petAPI.getTools().then(applyState).catch(() => {});
    if (typeof window.petAPI.onToolsState === 'function') window.petAPI.onToolsState(applyState);
    if (typeof window.petAPI.onToolsLine === 'function') {
      window.petAPI.onToolsLine((payload) => enqueueLine(payload && payload.text));
    }
    if (typeof window.petAPI.onHardware === 'function') window.petAPI.onHardware(onHardware);
  }

  boot();
})();
