'use strict';

const path = require('path');

function classifyDisplays(displays, primaryId) {
  const list = Array.isArray(displays) ? displays : [];
  const secondary = list.filter((d) => d && d.id !== primaryId);
  const hasSecondary = secondary.length > 0;
  return {
    count: list.length,
    secondaryCount: secondary.length,
    hasSecondary,
    // Reality, not a remembered mode. One connected display is 主屏.
    active: hasSecondary ? 'extend' : 'internal',
  };
}

function parseXrandr(text) {
  const outputs = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^(\S+)\s+(connected|disconnected)\b(.*)$/);
    if (!m) return;
    outputs.push({
      name: m[1],
      connected: m[2] === 'connected',
      primary: /\bprimary\b/.test(m[3] || ''),
    });
  });
  return outputs;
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
  if (!connected.length) return { ok: false, code: 'no-secondary' };
  const primary = connected.find((o) => o.primary) || connected[0];
  const secondary = connected.filter((o) => o !== primary);
  if (!secondary.length) return { ok: false, code: 'no-secondary' };
  try {
    if (mode === 'internal') {
      for (let i = 0; i < secondary.length; i++) {
        await execFile('xrandr', ['--output', secondary[i].name, '--off']);
      }
    } else {
      let anchor = primary.name;
      for (let i = 0; i < secondary.length; i++) {
        await execFile('xrandr', ['--output', secondary[i].name, '--auto', '--right-of', anchor]);
        anchor = secondary[i].name;
      }
    }
    return { ok: true, code: 'switched', changed: true };
  } catch (err) {
    return { ok: false, code: 'failed', error: err && err.message ? err.message : String(err) };
  }
}

/**
 * Two modes only. Never clone, never change which display is primary.
 * `info` must come from the displays that are connected right now.
 */
async function switchDisplayMode(opts) {
  const mode = opts && opts.mode;
  const info = (opts && opts.info) || { hasSecondary: false };
  const platform = (opts && opts.platform) || process.platform;
  if (mode !== 'internal' && mode !== 'extend') return { ok: false, code: 'bad-mode' };
  if (!info.hasSecondary) {
    if (mode === 'extend') return { ok: false, code: 'no-secondary' };
    return { ok: true, code: 'already-internal', changed: false };
  }
  if (platform === 'win32') {
    const spawnSwitch = opts && opts.spawnSwitch;
    if (typeof spawnSwitch !== 'function') return { ok: false, code: 'unsupported' };
    const arg = mode === 'internal' ? '/internal' : '/extend';
    try {
      await spawnSwitch(displaySwitchExe(), [arg]);
      return { ok: true, code: 'switched', changed: true };
    } catch (err) {
      return { ok: false, code: 'failed', error: err && err.message ? err.message : String(err) };
    }
  }
  if (platform === 'linux') return switchLinux(mode, opts && opts.execFile);
  return { ok: false, code: 'unsupported' };
}

module.exports = {
  classifyDisplays,
  parseXrandr,
  displaySwitchExe,
  switchDisplayMode,
};
