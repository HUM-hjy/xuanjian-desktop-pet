'use strict';

const path = require('path');

/**
 * Current desktop topology from Electron's active displays.
 * One active display is not "no secondary": external-only and laptop-only
 * both report a single display.
 * active: 'external' (主屏), 'extend' (扩展), or null (laptop-only / unknown — both seals hollow).
 */
function classifyDisplays(displays) {
  const list = Array.isArray(displays) ? displays : [];
  let activeInternal = 0;
  let activeExternal = 0;
  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    if (!d) continue;
    if (d.internal === true) activeInternal += 1;
    else if (d.internal === false) activeExternal += 1;
  }
  let topology = 'unknown';
  let active = null;
  if (list.length >= 2) {
    topology = 'extend';
    active = 'extend';
  } else if (list.length === 1) {
    if (list[0] && list[0].internal === true) topology = 'laptop';
    else if (list[0] && list[0].internal === false) {
      topology = 'external';
      active = 'external';
    } else topology = 'single';
  } else if (list.length === 0) {
    topology = 'none';
  }
  return {
    count: list.length,
    topology,
    active,
    activeInternal,
    activeExternal,
  };
}

function isInternalOutput(name) {
  return /^(eDP|LVDS|DSI)/i.test(String(name || ''));
}

function parseXrandr(text) {
  const outputs = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^(\S+)\s+(connected|disconnected)\b(.*)$/);
    if (!m) return;
    const rest = m[3] || '';
    outputs.push({
      name: m[1],
      connected: m[2] === 'connected',
      primary: /\bprimary\b/.test(rest),
      active: /\d+x\d+\+\d+\+\d+/.test(rest),
      internal: isInternalOutput(m[1]),
    });
  });
  return outputs;
}

function attachedFromXrandr(text) {
  const outputs = parseXrandr(text).filter((o) => o.connected);
  if (!outputs.length && !String(text || '').trim()) return { known: false, total: 0, internal: 0, external: 0 };
  let internal = 0;
  let external = 0;
  outputs.forEach((o) => {
    if (o.internal) internal += 1;
    else external += 1;
  });
  return { known: true, total: outputs.length, internal, external };
}

/** WMI lines: "count N" and "tech <VideoOutputTechnology>". */
function parseMonitorReport(text) {
  let total = null;
  let internal = 0;
  let external = 0;
  let techs = 0;
  String(text || '').split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    const count = trimmed.match(/^count\s+(\d+)$/i);
    if (count) {
      total = Number(count[1]);
      return;
    }
    const techLine = trimmed.match(/^tech\s+(-?\d+)$/i);
    if (!techLine) return;
    techs += 1;
    const tech = Number(techLine[1]);
    // DISPLAYCONFIG / WMI internal connector.
    if (tech === 2147483648 || tech === -2147483648) internal += 1;
    else if (Number.isFinite(tech) && tech >= 0 && tech < 2147483648) external += 1;
  });
  if (total == null && techs === 0) return { known: false, total: 0, internal: 0, external: 0 };
  const counted = internal + external;
  if (total == null) total = counted;
  if (total > counted && internal > 0) external += total - counted;
  else if (total > counted && internal === 0 && external === 0) external = total;
  return { known: true, total, internal, external };
}

function windowsMonitorScript() {
  return [
    "$ErrorActionPreference = 'Stop'",
    '$ids = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID)',
    '$cons = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorConnectionParams)',
    'Write-Output ("count " + $ids.Count)',
    'foreach ($c in $cons) { Write-Output ("tech " + [int64]$c.VideoOutputTechnology) }',
  ].join('; ');
}

/**
 * Whether a seal click may call DisplaySwitch.
 * 主屏 is /external. Never /internal, never /clone, never --primary.
 * A single *active* display does not by itself mean there is no other panel.
 */
function planDisplaySwitch(mode, topology, attached) {
  const topo = topology || { topology: 'unknown', active: null, activeExternal: 0 };
  const att = attached || { known: false, total: 0, internal: 0, external: 0 };
  if (mode !== 'external' && mode !== 'extend') return { proceed: false, code: 'bad-mode' };

  const externalSure = att.external > 0
    || topo.activeExternal > 0
    || topo.topology === 'external';
  const onlyLaptop = (topo.topology === 'laptop' && (!att.known || att.total <= 1 || att.external === 0))
    || (att.known && att.total <= 1 && att.external === 0 && topo.activeExternal <= 0 && topo.topology !== 'extend' && topo.topology !== 'external');

  if (mode === 'external') {
    if (topo.active === 'external') return { proceed: false, code: 'already-external' };
    if (!externalSure || onlyLaptop) return { proceed: false, code: 'no-external' };
    return { proceed: true, code: 'switch', arg: '/external', warn: true };
  }

  if (topo.active === 'extend') return { proceed: false, code: 'already-extend' };
  if (onlyLaptop && topo.topology === 'laptop') return { proceed: false, code: 'no-other' };
  if (att.known && att.total <= 1 && !externalSure && topo.topology !== 'external') {
    return { proceed: false, code: 'no-other' };
  }
  return { proceed: true, code: 'switch', arg: '/extend', warn: false };
}

function displaySwitchExe() {
  const root = process.env.SystemRoot || 'C:\\Windows';
  return path.join(root, 'System32', 'DisplaySwitch.exe');
}

async function switchLinux(mode, execFile) {
  if (typeof execFile !== 'function') return { ok: false, code: 'unsupported' };
  let query = '';
  try {
    query = await execFile('xrandr', ['--query']);
  } catch (_) {
    return { ok: false, code: 'unsupported' };
  }
  const connected = parseXrandr(query).filter((o) => o.connected);
  const internal = connected.filter((o) => o.internal);
  const external = connected.filter((o) => !o.internal);
  if (mode === 'external') {
    if (!external.length) return { ok: false, code: 'no-external' };
    try {
      let anchor = external.find((o) => o.active) || null;
      for (let i = 0; i < external.length; i++) {
        const s = external[i];
        if (s.active) {
          if (!anchor) anchor = s;
          continue;
        }
        const args = ['--output', s.name, '--auto'];
        if (anchor) args.push('--right-of', anchor.name);
        await execFile('xrandr', args);
        anchor = s;
      }
      for (let i = 0; i < internal.length; i++) {
        if (!internal[i].active) continue;
        await execFile('xrandr', ['--output', internal[i].name, '--off']);
      }
      return { ok: true, code: 'switched', changed: true };
    } catch (err) {
      return { ok: false, code: 'failed', error: err && err.message ? err.message : String(err) };
    }
  }
  if (connected.length < 2) return { ok: false, code: 'no-other' };
  try {
    let anchor = connected.find((o) => o.active) || null;
    for (let i = 0; i < connected.length; i++) {
      const s = connected[i];
      if (s.active) {
        if (!anchor) anchor = s;
        continue;
      }
      const args = ['--output', s.name, '--auto'];
      if (anchor) args.push('--right-of', anchor.name);
      await execFile('xrandr', args);
      anchor = s;
    }
    return { ok: true, code: 'switched', changed: true };
  } catch (err) {
    return { ok: false, code: 'failed', error: err && err.message ? err.message : String(err) };
  }
}

async function switchDisplayMode(opts) {
  const mode = opts && opts.mode;
  const plan = planDisplaySwitch(mode, opts && opts.topology, opts && opts.attached);
  if (!plan.proceed) return { ok: plan.code === 'already-external' || plan.code === 'already-extend', code: plan.code, changed: false };
  const platform = (opts && opts.platform) || process.platform;
  if (platform === 'win32') {
    const spawnSwitch = opts && opts.spawnSwitch;
    if (typeof spawnSwitch !== 'function') return { ok: false, code: 'unsupported' };
    try {
      await spawnSwitch(displaySwitchExe(), [plan.arg]);
      return { ok: true, code: 'switched', changed: true, warn: !!plan.warn };
    } catch (err) {
      return { ok: false, code: 'failed', error: err && err.message ? err.message : String(err) };
    }
  }
  if (platform === 'linux') return switchLinux(mode, opts && opts.execFile);
  return { ok: false, code: 'unsupported' };
}

async function probeAttached(opts) {
  const platform = (opts && opts.platform) || process.platform;
  const execFile = opts && opts.execFile;
  if (typeof execFile !== 'function') return { known: false, total: 0, internal: 0, external: 0 };
  try {
    if (platform === 'linux') {
      const text = await execFile('xrandr', ['--query']);
      return attachedFromXrandr(text);
    }
    if (platform === 'win32') {
      const text = await execFile('powershell.exe', ['-NoProfile', '-Command', windowsMonitorScript()]);
      return parseMonitorReport(text);
    }
  } catch (_) {}
  return { known: false, total: 0, internal: 0, external: 0 };
}

function failureLine(code) {
  if (code === 'no-external') return '未见外接屏。';
  if (code === 'no-other') return '未见另一块屏。';
  if (code === 'failed' || code === 'unsupported') return '屏未能换。';
  return '';
}

module.exports = {
  classifyDisplays,
  parseXrandr,
  attachedFromXrandr,
  parseMonitorReport,
  planDisplaySwitch,
  displaySwitchExe,
  switchDisplayMode,
  probeAttached,
  failureLine,
  isInternalOutput,
};
