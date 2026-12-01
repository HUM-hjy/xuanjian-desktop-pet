'use strict';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;
const MIN_MINUTES = 1;
const MAX_MINUTES = 180;
const SUSPEND_GAP_MS = 3000;

function pad(n, width) {
  return String(n).padStart(width || 2, '0');
}

function clampMinutes(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < MIN_MINUTES) return null;
  return Math.min(MAX_MINUTES, n);
}

function cleanText(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 80);
}

function makeId(now) {
  return 't' + Number(now).toString(36) + Math.random().toString(36).slice(2, 7);
}

function parseWhen(date, time) {
  if (typeof date !== 'string' || typeof time !== 'string') return null;
  const dm = date.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tm = time.trim().match(/^(\d{2}):(\d{2})$/);
  if (!dm || !tm) return null;
  const y = Number(dm[1]);
  const mo = Number(dm[2]);
  const d = Number(dm[3]);
  const hh = Number(tm[1]);
  const mm = Number(tm[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return null;
  const dt = new Date(y, mo - 1, d, hh, mm, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return {
    date: pad(y, 4) + '-' + pad(mo) + '-' + pad(d),
    time: pad(hh) + ':' + pad(mm),
    dueAt: dt.getTime(),
  };
}

function fromDue(ms) {
  if (!Number.isFinite(ms)) return null;
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return null;
  return parseWhen(
    dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate()),
    pad(dt.getHours()) + ':' + pad(dt.getMinutes())
  );
}

function armReminders(dueAt, now) {
  const lead = dueAt - now;
  return {
    h24: lead >= DAY ? 'pending' : 'skipped',
    m60: lead >= HOUR ? 'pending' : 'skipped',
    due: lead > 0 ? 'pending' : 'skipped',
  };
}

function reconcileReminders(raw, dueAt, now) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const next = {};
  const plan = [
    ['h24', dueAt - DAY],
    ['m60', dueAt - HOUR],
    ['due', dueAt],
  ];
  for (const pair of plan) {
    const key = pair[0];
    const instant = pair[1];
    const value = src[key];
    if (value === 'fired') {
      next[key] = 'fired';
      continue;
    }
    if (value === 'skipped') {
      next[key] = 'skipped';
      continue;
    }
    if (value === 'pending' && instant <= now) {
      // The moment passed while this process was not running. Do not backfill.
      next[key] = 'skipped';
      continue;
    }
    next[key] = instant > now ? 'pending' : 'skipped';
  }
  return next;
}

function defaultState() {
  return {
    v: 1,
    focusMinutes: 25,
    breakMinutes: 5,
    phase: 'focus',
    status: 'idle',
    remainingMs: 25 * MIN,
    tasks: [],
    internalWarningShown: false,
    armed: null,
  };
}

function sanitizeTask(raw, now) {
  if (!raw || typeof raw !== 'object') return null;
  const parts = parseWhen(raw.date, raw.time) || fromDue(raw.dueAt);
  if (!parts) return null;
  const text = cleanText(raw.text);
  if (!text) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(now),
    date: parts.date,
    time: parts.time,
    dueAt: parts.dueAt,
    text,
    completed: !!raw.completed,
    reminders: reconcileReminders(raw.reminders, parts.dueAt, now),
  };
}

function loadState(raw, now) {
  const base = defaultState();
  const clock = Number.isFinite(now) ? now : Date.now();
  if (!raw || typeof raw !== 'object') return base;
  const focusMinutes = clampMinutes(raw.focusMinutes) || base.focusMinutes;
  const breakMinutes = clampMinutes(raw.breakMinutes) || base.breakMinutes;
  let status = raw.status;
  if (status !== 'idle' && status !== 'running' && status !== 'paused' && status !== 'ended') {
    status = 'idle';
  }
  // Wall clock while the app was closed is not consumed. A live round reopens paused.
  if (status === 'running') status = 'paused';
  const phase = raw.phase === 'break' ? 'break' : 'focus';
  let remainingMs = Number(raw.remainingMs);
  if (!Number.isFinite(remainingMs) || remainingMs < 0) {
    remainingMs = (phase === 'break' ? breakMinutes : focusMinutes) * MIN;
  }
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks.map((t) => sanitizeTask(t, clock)).filter(Boolean)
    : [];
  let armed = null;
  if (status === 'idle' && (raw.armed === 'focus' || raw.armed === 'break')) armed = raw.armed;
  return {
    v: 1,
    focusMinutes,
    breakMinutes,
    phase,
    status,
    remainingMs: Math.round(remainingMs),
    tasks,
    internalWarningShown: !!raw.internalWarningShown,
    armed,
  };
}

function endLine(phase) {
  return phase === 'break' ? '歇息够了。' : '这一炷香尽了。';
}

function tick(state, dtMs) {
  if (!state || state.status !== 'running') return { state, events: [] };
  if (!Number.isFinite(dtMs) || dtMs <= 0) return { state, events: [] };
  // A long gap means the machine slept. Do not eat the round.
  if (dtMs > SUSPEND_GAP_MS) return { state, events: [] };
  const remainingMs = state.remainingMs - dtMs;
  if (remainingMs > 0) {
    return { state: Object.assign({}, state, { remainingMs }), events: [] };
  }
  const phase = state.phase === 'break' ? 'break' : 'focus';
  return {
    state: Object.assign({}, state, { remainingMs: 0, status: 'ended', phase }),
    events: [{ type: 'line', text: endLine(phase), notify: true }],
  };
}

function toggle(state) {
  if (state.status === 'running') {
    return { state: Object.assign({}, state, { status: 'paused' }), events: [] };
  }
  if (state.status === 'paused') {
    return { state: Object.assign({}, state, { status: 'running' }), events: [] };
  }
  if (state.status === 'ended') {
    const phase = state.phase === 'focus' ? 'break' : 'focus';
    const minutes = phase === 'break' ? state.breakMinutes : state.focusMinutes;
    return {
      state: Object.assign({}, state, {
        phase,
        status: 'running',
        remainingMs: minutes * MIN,
        armed: null,
      }),
      events: [],
    };
  }
  if (state.status === 'idle' && (state.armed === 'focus' || state.armed === 'break')) {
    const phase = state.armed;
    const minutes = phase === 'break' ? state.breakMinutes : state.focusMinutes;
    return {
      state: Object.assign({}, state, {
        phase,
        status: 'running',
        remainingMs: minutes * MIN,
        armed: null,
      }),
      events: [],
    };
  }
  return {
    state: Object.assign({}, state, {
      phase: 'focus',
      status: 'running',
      remainingMs: state.focusMinutes * MIN,
      armed: null,
    }),
    events: [],
  };
}

function restart(state) {
  if (!state || (state.status !== 'running' && state.status !== 'paused')) {
    return { state, events: [], error: 'not-in-round' };
  }
  const phase = state.phase === 'break' ? 'break' : 'focus';
  const minutes = phase === 'break' ? state.breakMinutes : state.focusMinutes;
  return {
    state: Object.assign({}, state, {
      phase,
      status: 'idle',
      remainingMs: minutes * MIN,
      armed: phase,
    }),
    events: [],
  };
}

function setMinutes(state, which, minutes) {
  const m = clampMinutes(minutes);
  if (m == null) return { state, events: [], error: 'bad-minutes' };
  const phase = which === 'break' ? 'break' : 'focus';
  const next = Object.assign({}, state);
  if (phase === 'break') next.breakMinutes = m;
  else next.focusMinutes = m;
  const inRound = state.status === 'running' || state.status === 'paused';
  if (inRound && state.phase === phase) next.remainingMs = m * MIN;
  return { state: next, events: [] };
}

function addTask(state, action, now) {
  const parts = parseWhen(action && action.date, action && action.time);
  const text = cleanText(action && action.text);
  if (!parts) return { state, events: [], error: 'bad-when' };
  if (!text) return { state, events: [], error: 'bad-text' };
  const task = {
    id: makeId(now),
    date: parts.date,
    time: parts.time,
    dueAt: parts.dueAt,
    text,
    completed: false,
    reminders: armReminders(parts.dueAt, now),
  };
  return { state: Object.assign({}, state, { tasks: state.tasks.concat(task) }), events: [] };
}

function updateTask(state, action, now) {
  const parts = parseWhen(action && action.date, action && action.time);
  const text = cleanText(action && action.text);
  if (!parts) return { state, events: [], error: 'bad-when' };
  if (!text) return { state, events: [], error: 'bad-text' };
  let found = false;
  const tasks = state.tasks.map((t) => {
    if (!action || t.id !== action.id) return t;
    found = true;
    return {
      id: t.id,
      date: parts.date,
      time: parts.time,
      dueAt: parts.dueAt,
      text,
      completed: false,
      reminders: armReminders(parts.dueAt, now),
    };
  });
  if (!found) return { state, events: [], error: 'missing' };
  return { state: Object.assign({}, state, { tasks }), events: [] };
}

function removeTask(state, id) {
  const tasks = state.tasks.filter((t) => t.id !== id);
  if (tasks.length === state.tasks.length) return { state, events: [], error: 'missing' };
  return { state: Object.assign({}, state, { tasks }), events: [] };
}

function reduce(state, action, now) {
  const type = action && action.type;
  if (type === 'toggle') return toggle(state);
  if (type === 'restart') return restart(state);
  if (type === 'set-minutes') return setMinutes(state, action.which, action.minutes);
  if (type === 'add-task') return addTask(state, action, now);
  if (type === 'update-task') return updateTask(state, action, now);
  if (type === 'complete-task' || type === 'delete-task') return removeTask(state, action && action.id);
  return { state, events: [] };
}

function checkReminders(state, prevNow, now) {
  if (!state || !Number.isFinite(prevNow) || !Number.isFinite(now) || now <= prevNow) {
    return { state, events: [] };
  }
  const events = [];
  let changed = false;
  const tasks = state.tasks.map((t) => {
    if (t.completed) return t;
    const flags = t.reminders || {};
    const plan = [
      ['h24', t.dueAt - DAY, '距期限尚有一日。' + t.text],
      ['m60', t.dueAt - HOUR, '距期限尚有一小时。' + t.text],
      ['due', t.dueAt, '期限已至。' + t.text],
    ];
    let nextFlags = null;
    for (let i = 0; i < plan.length; i++) {
      const key = plan[i][0];
      const instant = plan[i][1];
      const text = plan[i][2];
      if (flags[key] !== 'pending') continue;
      if (prevNow < instant && now >= instant) {
        if (!nextFlags) nextFlags = { h24: flags.h24, m60: flags.m60, due: flags.due };
        nextFlags[key] = 'fired';
        events.push({ type: 'line', text, notify: true, taskId: t.id });
      }
    }
    if (!nextFlags) return t;
    changed = true;
    return Object.assign({}, t, { reminders: nextFlags });
  });
  if (!changed) return { state, events };
  return { state: Object.assign({}, state, { tasks }), events };
}

function present(state, now, displays) {
  const clock = Number.isFinite(now) ? now : Date.now();
  const tasks = (state.tasks || [])
    .filter((t) => !t.completed)
    .map((t) => ({
      id: t.id,
      date: t.date,
      time: t.time,
      dueAt: t.dueAt,
      text: t.text,
      overdue: t.dueAt <= clock,
    }))
    .sort((a, b) => a.dueAt - b.dueAt || (a.id < b.id ? -1 : 1));
  const screenInfo = displays || {
    count: 1,
    secondaryCount: 0,
    hasSecondary: false,
    active: 'internal',
  };
  return {
    focusMinutes: state.focusMinutes,
    breakMinutes: state.breakMinutes,
    phase: state.phase,
    status: state.status,
    remainingMs: Math.max(0, Math.round(state.remainingMs)),
    armed: state.armed === 'break' || state.armed === 'focus' ? state.armed : null,
    tasks,
    nearest: tasks[0] || null,
    displays: {
      count: screenInfo.count || 0,
      secondaryCount: screenInfo.secondaryCount || 0,
      hasSecondary: !!screenInfo.hasSecondary,
      active: screenInfo.hasSecondary ? 'extend' : 'internal',
    },
    internalWarningShown: !!state.internalWarningShown,
  };
}

function focusRunning(state) {
  return !!(state && state.status === 'running' && state.phase === 'focus');
}

function markInternalWarning(state) {
  if (state.internalWarningShown) return { state, line: null };
  return {
    state: Object.assign({}, state, { internalWarningShown: true }),
    line: '副屏上的窗子，或会收回，或会不见。',
  };
}

module.exports = {
  DAY,
  HOUR,
  MIN,
  defaultState,
  loadState,
  tick,
  reduce,
  checkReminders,
  present,
  focusRunning,
  markInternalWarning,
  armReminders,
  parseWhen,
};
