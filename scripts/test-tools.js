'use strict';

const assert = require('assert');
const os = require('os');
const tools = require('../src/tools-logic');
const displays = require('../src/displays');
const hardware = require('../src/hardware');
const fmt = require('../src/format-stats');
const agents = require('../src/agents');
const fullscreen = require('../src/fullscreen');
const quotes = require('../src/quotes');

const tests = [];
function check(name, fn) {
  tests.push([name, fn]);
}

check('clock format', () => {
  assert.strictEqual(fmt.formatClock(25 * 60000), '25:00');
  assert.strictEqual(fmt.formatClock(0), '00:00');
  assert.strictEqual(fmt.formatClock(1000), '00:01');
  assert.strictEqual(fmt.formatClock(1500), '00:02');
  assert.strictEqual(fmt.formatClock(180 * 60000), '180:00');
  assert.strictEqual(fmt.formatPercent(null), '—');
  assert.strictEqual(fmt.formatPercent(12.4), '12%');
  assert.strictEqual(fmt.formatNet(null, 10), '—');
  assert.strictEqual(fmt.formatNet(1500, 800), '上1.5k 下800');
});

check('quit mid-round reopens paused without eating wall clock', () => {
  const now = Date.parse('2026-12-01T12:00:00');
  const loaded = tools.loadState({
    focusMinutes: 40,
    breakMinutes: 8,
    phase: 'focus',
    status: 'running',
    remainingMs: 123456,
    savedAt: now - 60 * 60 * 1000,
    tasks: [],
  }, now);
  assert.strictEqual(loaded.status, 'paused');
  assert.strictEqual(loaded.remainingMs, 123456);
  assert.strictEqual(loaded.focusMinutes, 40);
  assert.strictEqual(loaded.breakMinutes, 8);
  assert.strictEqual(tools.focusRunning(loaded), false);
});

check('focus and break minutes are separate and restart only the live round', () => {
  let state = tools.loadState(null, Date.now());
  state = tools.reduce(state, { type: 'set-minutes', which: 'focus', minutes: 40 }, Date.now()).state;
  state = tools.reduce(state, { type: 'set-minutes', which: 'break', minutes: 9 }, Date.now()).state;
  assert.strictEqual(state.focusMinutes, 40);
  assert.strictEqual(state.breakMinutes, 9);
  state = tools.reduce(state, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(state.phase, 'focus');
  assert.strictEqual(state.status, 'running');
  assert.strictEqual(state.remainingMs, 40 * 60000);
  assert.strictEqual(tools.focusRunning(state), true);
  const edited = tools.reduce(state, { type: 'set-minutes', which: 'focus', minutes: 12 }, Date.now());
  assert.strictEqual(edited.state.remainingMs, 12 * 60000);
  assert.strictEqual(edited.state.status, 'running');
  const other = tools.reduce(edited.state, { type: 'set-minutes', which: 'break', minutes: 3 }, Date.now());
  assert.strictEqual(other.state.remainingMs, 12 * 60000);
  assert.strictEqual(other.state.breakMinutes, 3);
  assert.strictEqual(other.state.focusMinutes, 12);
  const bad = tools.reduce(other.state, { type: 'set-minutes', which: 'focus', minutes: 0 }, Date.now());
  assert.strictEqual(bad.error, 'bad-minutes');
  assert.strictEqual(bad.state.remainingMs, 12 * 60000);
  const clamped = tools.reduce(other.state, { type: 'set-minutes', which: 'focus', minutes: 999 }, Date.now());
  assert.strictEqual(clamped.state.focusMinutes, 180);
  assert.strictEqual(clamped.state.remainingMs, 180 * 60000);
});

check('pause resume and do not auto-start the next phase', () => {
  let state = tools.reduce(tools.loadState(null, Date.now()), { type: 'toggle' }, Date.now()).state;
  state = tools.reduce(state, { type: 'set-minutes', which: 'focus', minutes: 1 }, Date.now()).state;
  const paused = tools.reduce(state, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(paused.status, 'paused');
  assert.strictEqual(paused.remainingMs, 60000);
  const resumed = tools.reduce(paused, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(resumed.status, 'running');
  const step = tools.tick(resumed, 2500);
  assert.strictEqual(step.state.status, 'running');
  assert.strictEqual(step.state.remainingMs, 57500);
  let cursor = step.state;
  while (cursor.remainingMs > 2000) cursor = tools.tick(cursor, 2000).state;
  const done = tools.tick(cursor, cursor.remainingMs);
  assert.strictEqual(done.state.status, 'ended');
  assert.strictEqual(done.state.phase, 'focus');
  assert.strictEqual(done.state.remainingMs, 0);
  assert.strictEqual(done.events[0].text, '这一炷香尽了。');
  assert.strictEqual(done.events[0].notify, true);
  assert.strictEqual(tools.focusRunning(done.state), false);
  const brk = tools.reduce(done.state, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(brk.phase, 'break');
  assert.strictEqual(brk.status, 'running');
  assert.strictEqual(brk.remainingMs, done.state.breakMinutes * 60000);
  assert.strictEqual(tools.focusRunning(brk), false);
  const breakDone = tools.tick(Object.assign({}, brk, { remainingMs: 500 }), 500);
  assert.strictEqual(breakDone.state.status, 'ended');
  assert.strictEqual(breakDone.events[0].text, '歇息够了。');
  const again = tools.reduce(breakDone.state, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(again.phase, 'focus');
});

check('restart restores the current phase and stops', () => {
  let state = tools.reduce(tools.loadState(null, Date.now()), { type: 'set-minutes', which: 'focus', minutes: 40 }, Date.now()).state;
  state = tools.reduce(state, { type: 'set-minutes', which: 'break', minutes: 9 }, Date.now()).state;
  state = tools.reduce(state, { type: 'toggle' }, Date.now()).state;
  state = tools.tick(state, 2500).state;
  assert.strictEqual(state.phase, 'focus');
  assert.strictEqual(state.status, 'running');
  assert.ok(state.remainingMs < 40 * 60000);
  const restarted = tools.reduce(state, { type: 'restart' }, Date.now());
  assert.strictEqual(restarted.state.status, 'idle');
  assert.strictEqual(restarted.state.phase, 'focus');
  assert.strictEqual(restarted.state.armed, 'focus');
  assert.strictEqual(restarted.state.remainingMs, 40 * 60000);
  assert.strictEqual(tools.focusRunning(restarted.state), false);
  const again = tools.reduce(restarted.state, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(again.phase, 'focus');
  assert.strictEqual(again.status, 'running');
  assert.strictEqual(again.remainingMs, 40 * 60000);
  assert.strictEqual(again.armed, null);

  let brk = tools.reduce(again, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(brk.status, 'paused');
  brk = Object.assign({}, brk, { phase: 'break', remainingMs: 1000 });
  const resetBreak = tools.reduce(brk, { type: 'restart' }, Date.now());
  assert.strictEqual(resetBreak.state.phase, 'break');
  assert.strictEqual(resetBreak.state.status, 'idle');
  assert.strictEqual(resetBreak.state.armed, 'break');
  assert.strictEqual(resetBreak.state.remainingMs, 9 * 60000);
  const startBreak = tools.reduce(resetBreak.state, { type: 'toggle' }, Date.now()).state;
  assert.strictEqual(startBreak.phase, 'break');
  assert.strictEqual(startBreak.status, 'running');
  assert.strictEqual(startBreak.remainingMs, 9 * 60000);

  const idle = tools.loadState(null, Date.now());
  const refused = tools.reduce(idle, { type: 'restart' }, Date.now());
  assert.strictEqual(refused.error, 'not-in-round');
  assert.strictEqual(refused.state.status, 'idle');
  assert.strictEqual(refused.state.phase, 'focus');

  const ended = Object.assign({}, idle, { status: 'ended', phase: 'focus', remainingMs: 0 });
  const refusedEnd = tools.reduce(ended, { type: 'restart' }, Date.now());
  assert.strictEqual(refusedEnd.error, 'not-in-round');
  assert.strictEqual(refusedEnd.state.phase, 'focus');

  const stored = tools.loadState(resetBreak.state, Date.now());
  assert.strictEqual(stored.status, 'idle');
  assert.strictEqual(stored.armed, 'break');
  assert.strictEqual(stored.remainingMs, 9 * 60000);
});

check('a suspend gap does not consume the round', () => {
  const state = tools.reduce(tools.loadState(null, Date.now()), { type: 'toggle' }, Date.now()).state;
  const slept = tools.tick(state, 20000);
  assert.strictEqual(slept.state.remainingMs, state.remainingMs);
  assert.strictEqual(slept.state.status, 'running');
  assert.strictEqual(slept.events.length, 0);
});

check('deadline sort, overdue stays, missed reminders are not backfilled', () => {
  const now = Date.parse('2026-12-01T08:00:00');
  let state = tools.loadState(null, now);
  const late = tools.reduce(state, {
    type: 'add-task',
    date: '2026-12-01',
    time: '08:20',
    text: '片刻后',
  }, now);
  assert.strictEqual(late.state.tasks[0].reminders.h24, 'skipped');
  assert.strictEqual(late.state.tasks[0].reminders.m60, 'skipped');
  assert.strictEqual(late.state.tasks[0].reminders.due, 'pending');
  const overdue = tools.reduce(late.state, {
    type: 'add-task',
    date: '2026-11-30',
    time: '09:00',
    text: '昨日之事',
  }, now);
  assert.strictEqual(overdue.state.tasks[1].reminders.due, 'skipped');
  const soon = tools.reduce(overdue.state, {
    type: 'add-task',
    date: '2026-12-02',
    time: '08:00',
    text: '明日',
  }, now);
  assert.strictEqual(soon.state.tasks[2].reminders.h24, 'pending');
  assert.strictEqual(soon.state.tasks[2].reminders.m60, 'pending');
  const view = tools.present(soon.state, now);
  assert.strictEqual(view.tasks.length, 3);
  assert.strictEqual(view.tasks[0].text, '昨日之事');
  assert.strictEqual(view.tasks[0].overdue, true);
  assert.strictEqual(view.nearest.text, '昨日之事');
  const quiet = tools.checkReminders(soon.state, now, now);
  assert.strictEqual(quiet.events.length, 0);
  const fired = tools.checkReminders(soon.state, now - 1000, now + 20 * 60 * 1000);
  const dueEvents = fired.events.filter((ev) => ev.text.indexOf('片刻后') >= 0);
  assert.strictEqual(dueEvents.length, 1);
  assert.ok(dueEvents[0].text.indexOf('期限已至') === 0);
  const again = tools.checkReminders(fired.state, now + 20 * 60 * 1000, now + 21 * 60 * 1000);
  assert.strictEqual(again.events.filter((ev) => ev.text.indexOf('片刻后') >= 0).length, 0);
  const still = tools.present(fired.state, now + 20 * 60 * 1000);
  assert.ok(still.tasks.some((t) => t.text === '昨日之事' && t.overdue));
});

check('24h and 60m fire once on the crossing only', () => {
  const now = Date.parse('2026-12-01T08:00:00');
  const due = now + 3 * tools.DAY;
  const when = new Date(due);
  const date = when.getFullYear() + '-' + String(when.getMonth() + 1).padStart(2, '0') + '-' + String(when.getDate()).padStart(2, '0');
  const time = String(when.getHours()).padStart(2, '0') + ':' + String(when.getMinutes()).padStart(2, '0');
  const added = tools.reduce(tools.loadState(null, now), {
    type: 'add-task', date, time, text: '远事',
  }, now);
  const dueAt = added.state.tasks[0].dueAt;
  assert.strictEqual(added.state.tasks[0].reminders.h24, 'pending');
  const early = tools.checkReminders(added.state, now, now + 60 * 1000);
  assert.strictEqual(early.events.length, 0);
  const atDay = tools.checkReminders(added.state, dueAt - tools.DAY - 5000, dueAt - tools.DAY + 1000);
  assert.strictEqual(atDay.events.length, 1);
  assert.ok(atDay.events[0].text.indexOf('尚有一日') > 0);
  const repeat = tools.checkReminders(atDay.state, dueAt - tools.DAY + 1000, dueAt - tools.DAY + 2000);
  assert.strictEqual(repeat.events.length, 0);
  const atHour = tools.checkReminders(atDay.state, dueAt - tools.HOUR - 2000, dueAt - tools.HOUR + 500);
  assert.strictEqual(atHour.events.length, 1);
  assert.ok(atHour.events[0].text.indexOf('尚有一小时') > 0);
  const loaded = tools.loadState(added.state, dueAt - 30 * 60 * 1000);
  assert.strictEqual(loaded.tasks[0].reminders.h24, 'skipped');
  assert.strictEqual(loaded.tasks[0].reminders.m60, 'skipped');
  assert.strictEqual(loaded.tasks[0].reminders.due, 'pending');
  const noBackfill = tools.checkReminders(loaded, due - 30 * 60 * 1000, due - 30 * 60 * 1000 + 1000);
  assert.strictEqual(noBackfill.events.length, 0);
});

check('edit, complete, and delete tasks', () => {
  const now = Date.parse('2026-12-01T10:00:00');
  let state = tools.reduce(tools.loadState(null, now), {
    type: 'add-task', date: '2026-12-04', time: '09:30', text: '旧句',
  }, now).state;
  const id = state.tasks[0].id;
  const edited = tools.reduce(state, {
    type: 'update-task', id, date: '2026-12-01', time: '11:00', text: '新句',
  }, now);
  assert.strictEqual(edited.state.tasks[0].text, '新句');
  assert.strictEqual(edited.state.tasks[0].reminders.h24, 'skipped');
  assert.strictEqual(edited.state.tasks[0].reminders.m60, 'pending');
  const gone = tools.reduce(edited.state, { type: 'complete-task', id }, now);
  assert.strictEqual(tools.present(gone.state, now).tasks.length, 0);
  let again = tools.reduce(tools.loadState(null, now), {
    type: 'add-task', date: '2026-12-08', time: '08:00', text: '可删',
  }, now).state;
  again = tools.reduce(again, { type: 'delete-task', id: again.tasks[0].id }, now).state;
  assert.strictEqual(again.tasks.length, 0);
  const empty = tools.reduce(state, { type: 'add-task', date: '2026-12-08', time: '08:00', text: '   ' }, now);
  assert.strictEqual(empty.error, 'bad-text');
  const badWhen = tools.reduce(state, { type: 'add-task', date: '12/08', time: '8点', text: '一句' }, now);
  assert.strictEqual(badWhen.error, 'bad-when');
});

check('display modes: 主屏 is external-only, one active screen is not "no secondary"', async () => {
  const laptop = displays.classifyDisplays([{ id: 1, internal: true }]);
  assert.strictEqual(laptop.topology, 'laptop');
  assert.strictEqual(laptop.active, null);
  const externalOnly = displays.classifyDisplays([{ id: 2, internal: false }]);
  assert.strictEqual(externalOnly.topology, 'external');
  assert.strictEqual(externalOnly.active, 'external');
  assert.strictEqual(externalOnly.count, 1);
  const extended = displays.classifyDisplays([
    { id: 1, internal: true },
    { id: 2, internal: false },
  ]);
  assert.strictEqual(extended.active, 'extend');
  const unknownSingle = displays.classifyDisplays([{ id: 9 }]);
  assert.strictEqual(unknownSingle.active, null);

  const calls = [];
  const fromExternal = await displays.switchDisplayMode({
    mode: 'extend',
    topology: externalOnly,
    attached: { known: false, total: 0, internal: 0, external: 0 },
    platform: 'win32',
    spawnSwitch: async (_exe, args) => { calls.push(args.slice()); },
  });
  assert.strictEqual(fromExternal.code, 'switched');
  assert.deepStrictEqual(calls[0], ['/extend']);

  const toExternal = await displays.switchDisplayMode({
    mode: 'external',
    topology: extended,
    attached: { known: true, total: 2, internal: 1, external: 1 },
    platform: 'win32',
    spawnSwitch: async (_exe, args) => { calls.push(args.slice()); },
  });
  assert.strictEqual(toExternal.code, 'switched');
  assert.deepStrictEqual(calls[1], ['/external']);
  assert.ok(!JSON.stringify(calls).includes('/internal'));
  assert.ok(!JSON.stringify(calls).includes('/clone'));

  const blankRisk = await displays.switchDisplayMode({
    mode: 'external',
    topology: laptop,
    attached: { known: true, total: 1, internal: 1, external: 0 },
    platform: 'win32',
    spawnSwitch: async () => { throw new Error('must not switch'); },
  });
  assert.strictEqual(blankRisk.code, 'no-external');
  assert.strictEqual(displays.failureLine('no-external'), '未见外接屏。');

  const noOther = await displays.switchDisplayMode({
    mode: 'extend',
    topology: laptop,
    attached: { known: true, total: 1, internal: 1, external: 0 },
    platform: 'win32',
    spawnSwitch: async () => { throw new Error('must not switch'); },
  });
  assert.strictEqual(noOther.code, 'no-other');

  const query = [
    'eDP-1 connected primary 1920x1080+0+0 (normal) 300mm x 200mm',
    'HDMI-1 connected (normal left inverted right x axis y axis)',
    'HDMI-2 disconnected (normal)',
  ].join('\n');
  const attached = displays.attachedFromXrandr(query);
  assert.strictEqual(attached.internal, 1);
  assert.strictEqual(attached.external, 1);
  const xCalls = [];
  const linux = await displays.switchDisplayMode({
    mode: 'external',
    topology: extended,
    attached,
    platform: 'linux',
    execFile: async (cmd, args) => {
      xCalls.push([cmd, args.slice()]);
      if (args[0] === '--query') return query;
      return '';
    },
  });
  assert.strictEqual(linux.code, 'switched');
  assert.deepStrictEqual(xCalls[1][1], ['--output', 'HDMI-1', '--auto']);
  assert.deepStrictEqual(xCalls[2][1], ['--output', 'eDP-1', '--off']);
  assert.ok(!JSON.stringify(xCalls).includes('--primary'));
  assert.ok(!JSON.stringify(xCalls).includes('--off", "HDMI-1') && xCalls[2][1][1] === 'eDP-1');

  const onlyLaptop = [
    'eDP-1 connected primary 1920x1080+0+0 (normal) 300mm x 200mm',
  ].join('\n');
  const refused = await displays.switchDisplayMode({
    mode: 'external',
    topology: laptop,
    attached: displays.attachedFromXrandr(onlyLaptop),
    platform: 'linux',
    execFile: async (cmd, args) => {
      if (args[0] === '--query') return onlyLaptop;
      throw new Error('must not change outputs');
    },
  });
  assert.strictEqual(refused.code, 'no-external');

  const report = displays.parseMonitorReport('count 2\ntech 2147483648\ntech 10\n');
  assert.strictEqual(report.known, true);
  assert.strictEqual(report.internal, 1);
  assert.strictEqual(report.external, 1);
});

check('external warning is once', () => {
  const first = tools.markExternalWarning(tools.loadState(null, Date.now()));
  assert.ok(first.line && first.line.indexOf('外接屏') >= 0);
  assert.strictEqual(first.state.externalWarningShown, true);
  const second = tools.markExternalWarning(first.state);
  assert.strictEqual(second.line, null);
});

check('agents defaults, config merge, custom target, and DSH probe', async () => {
  const defs = agents.defaultAgents();
  assert.deepStrictEqual(defs.map((a) => a.id), ['codex', 'antg', 'dsh', 'bot']);

  const merged = agents.mergeAgentConfigs({
    codex: { target: '  C:\\Tools\\codex.exe  ' },
    unknown: { target: 'foo' },
  });
  assert.strictEqual(merged.find((a) => a.id === 'codex').target, 'C:\\Tools\\codex.exe');
  assert.strictEqual(merged.find((a) => a.id === 'dsh').target, '');

  const normalized = agents.normalizeSavedAgentConfigs({
    codex: { target: '  codex://open  ' },
    dsh: { target: '   ' },
  });
  assert.deepStrictEqual(normalized, { codex: { target: 'codex://open' } });

  const opened = [];
  const resCustomProto = await agents.launchAgent('codex', { target: 'https://example.com' }, {
    openExternal: async (u) => { opened.push(u); },
  });
  assert.strictEqual(resCustomProto.ok, true);
  assert.strictEqual(resCustomProto.via, 'custom-protocol');
  assert.deepStrictEqual(opened, ['https://example.com']);

  const spawned = [];
  const resCustomExe = await agents.launchAgent('antg', { target: 'C:\\Fake\\Antigravity.exe' }, {
    existsSync: (p) => p === 'C:\\Fake\\Antigravity.exe',
    spawn: (cmd, args) => { spawned.push([cmd, args]); },
  });
  assert.strictEqual(resCustomExe.ok, true);
  assert.strictEqual(resCustomExe.via, 'custom-exe');
  assert.strictEqual(spawned[0][0], 'C:\\Fake\\Antigravity.exe');

  const dshOpened = [];
  const resDshRunning = await agents.launchAgent('dsh', {}, {
    probePort: async () => true,
    openExternal: async (u) => { dshOpened.push(u); },
  });
  assert.strictEqual(resDshRunning.ok, true);
  assert.strictEqual(resDshRunning.via, 'running-web');
  assert.deepStrictEqual(dshOpened, ['http://127.0.0.1:3080']);

  const dshSpawned = [];
  const scheduled = [];
  const resDshCold = await agents.launchAgent('dsh', {}, {
    env: { APPDATA: 'C:\\Users\\Test\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\Test' },
    probePort: async () => false,
    existsSync: (p) => p.endsWith('dsh.cmd') || p.endsWith('\\DSH'),
    spawn: (cmd, args, opts) => { dshSpawned.push([cmd, args, opts]); },
    scheduleOpenUrl: (u, ms) => { scheduled.push([u, ms]); },
  });
  assert.strictEqual(resDshCold.ok, true);
  assert.strictEqual(resDshCold.via, 'started-dsh-web');
  assert.strictEqual(dshSpawned.length, 1);
  assert.strictEqual(scheduled[0][0], 'http://127.0.0.1:3080');
});

check('agents process classification and status probing', async () => {
  const onlySandbox = agents.classifyRunningProcesses([
    'codex-windows-sandbox-service.exe',
    'explorer.exe',
  ]);
  assert.deepStrictEqual(onlySandbox, { codex: false, antg: false, bot: false });

  const allOn = agents.classifyRunningProcesses([
    'Antigravity.exe',
    'OpenAI.Codex.exe',
    'Grok Bot.exe',
  ]);
  assert.deepStrictEqual(allOn, { codex: true, antg: true, bot: true });

  const probed = await agents.probeAgentStatuses({
    platform: 'win32',
    probePort: async () => true,
    execFile: async () => '"Antigravity.exe","1234","Console","1","100,000 K"\n"codex-windows-sandbox-service.exe","99","Services","0","8,000 K"\n',
  });
  assert.strictEqual(probed.antg.running, true);
  assert.strictEqual(probed.antg.label, '运行中');
  assert.strictEqual(probed.codex.running, false);
  assert.strictEqual(probed.dsh.running, true);
  assert.strictEqual(probed.dsh.label, '在线');
  assert.strictEqual(probed.bot.running, false);
});

check('fullscreen rect detection', () => {
  const mon = { left: 0, top: 0, right: 2560, bottom: 1440 };
  assert.strictEqual(fullscreen.isRectFullscreen({ left: 0, top: 0, right: 2560, bottom: 1440 }, mon), true);
  assert.strictEqual(fullscreen.isRectFullscreen({ left: -2, top: 0, right: 2562, bottom: 1440 }, mon), true);
  assert.strictEqual(fullscreen.isRectFullscreen({ left: 100, top: 60, right: 1800, bottom: 1000 }, mon), false);
  assert.strictEqual(fullscreen.isRectFullscreen({ left: 0, top: 0, right: 0, bottom: 0 }, mon), false);
  assert.strictEqual(fullscreen.isRectFullscreen(null, mon), false);
});

check('edge snap geometry detection', () => {
  const wa = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.strictEqual(fullscreen.computeEdgeSnap({ x: 10, y: 200, width: 220, height: 420 }, wa, 26), 'left');
  assert.strictEqual(fullscreen.computeEdgeSnap({ x: 1690, y: 200, width: 220, height: 420 }, wa, 26), 'right');
  assert.strictEqual(fullscreen.computeEdgeSnap({ x: 600, y: 200, width: 220, height: 420 }, wa, 26), null);
});

check('quotes library formatting and deduplication', () => {
  const q1 = quotes.pickQuote('李清虹', 'tap', { lastText: '' });
  assert.ok(q1 && q1.length > 0);
  const q2 = quotes.pickQuote('李清虹', 'tap', { lastText: q1 });
  assert.ok(q2 && q2 !== q1);
  const qAgent = quotes.pickQuote('未收录角色', 'agent', { agentName: 'Codex' });
  assert.ok(qAgent && qAgent.includes('Codex'));
  const qMorning = quotes.pickQuote('李通崖', 'greeting', { hour: 7 });
  assert.ok(qMorning && qMorning.includes('晨'));
});

async function main() {
  for (const pair of tests) {
    await pair[1]();
    console.log('ok', pair[0]);
  }
  const sample = await hardware.sample();
  assert.ok(sample.mem == null || (sample.mem >= 0 && sample.mem <= 100));
  assert.ok(sample.cpu == null || (sample.cpu >= 0 && sample.cpu <= 100));
  assert.ok(sample.gpu == null || (sample.gpu >= 0 && sample.gpu <= 100));
  assert.ok(sample.up == null || Number.isFinite(sample.up));
  assert.ok(sample.down == null || Number.isFinite(sample.down));
  [sample.cpu, sample.mem, sample.gpu, sample.up, sample.down].forEach((n) => {
    assert.ok(n == null || Number.isFinite(n));
    assert.notStrictEqual(n, undefined);
  });
  const gpu = await hardware.readGpu();
  assert.ok(gpu == null || Number.isFinite(gpu));
  console.log('hardware', JSON.stringify({
    cpu: sample.cpu,
    mem: sample.mem,
    gpu,
    up: sample.up,
    down: sample.down,
    platform: os.platform(),
  }));
  console.log(tests.length + ' checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
