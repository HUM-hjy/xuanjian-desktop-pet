'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const { execFile } = require('child_process');

const AGENT_DEFS = [
  {
    id: 'codex',
    name: 'Codex',
    short: 'Codex',
    subtitle: 'OpenAI Codex',
    defaultDesc: 'codex:// 协议 · Store 应用回退',
  },
  {
    id: 'antg',
    name: 'Antigravity',
    short: 'ANTG',
    subtitle: 'ANTG IDE',
    defaultDesc: 'Antigravity.exe',
  },
  {
    id: 'dsh',
    name: 'DSH',
    short: 'DSH',
    subtitle: 'DeepSeek Harness',
    defaultDesc: 'http://127.0.0.1:3080 · dsh web',
  },
  {
    id: 'bot',
    name: 'Grok Bot',
    short: 'BOT',
    subtitle: 'Desktop Bot',
    defaultDesc: 'grokbot:// 协议 · Grok Bot.exe',
  },
];

function defaultAgents() {
  return AGENT_DEFS.map((a) => ({
    id: a.id,
    name: a.name,
    short: a.short,
    subtitle: a.subtitle,
    defaultDesc: a.defaultDesc,
    target: '',
  }));
}

function mergeAgentConfigs(saved) {
  const map = saved && typeof saved === 'object' ? saved : {};
  return AGENT_DEFS.map((a) => {
    const entry = map[a.id];
    const target = entry && typeof entry.target === 'string' ? entry.target.trim() : '';
    return {
      id: a.id,
      name: a.name,
      short: a.short,
      subtitle: a.subtitle,
      defaultDesc: a.defaultDesc,
      target,
    };
  });
}

function normalizeSavedAgentConfigs(saved) {
  const map = saved && typeof saved === 'object' ? saved : {};
  const out = {};
  for (const a of AGENT_DEFS) {
    const entry = map[a.id];
    const target = entry && typeof entry.target === 'string' ? entry.target.trim() : '';
    if (target) out[a.id] = { target };
  }
  return out;
}

function isUrlOrProtocol(target) {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(String(target || '').trim());
}

function probePort(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    let done = false;
    const sock = new net.Socket();
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch (_) {}
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
    try {
      sock.connect(port, host);
    } catch (_) {
      finish(false);
    }
  });
}

function parseExeFromRegCommand(cmd) {
  if (!cmd || typeof cmd !== 'string') return null;
  const m = cmd.match(/"([^"]+\.exe)"/i) || cmd.match(/([^\s"]+\.exe)/i);
  return m ? m[1] : null;
}

function findExeFromRegistry(key, deps) {
  try {
    const out = deps.execSync(`reg query "${key}" /ve`, { encoding: 'utf8', windowsHide: true });
    const line = out.split(/\r?\n/).find((l) => /REG_SZ/i.test(l));
    if (!line) return null;
    const idx = line.toUpperCase().lastIndexOf('REG_SZ');
    const val = idx >= 0 ? line.slice(idx + 6).trim() : '';
    const exe = parseExeFromRegCommand(val);
    if (exe && deps.existsSync(exe)) return exe;
  } catch (_) {}
  return null;
}

async function launchCustomTarget(target, deps) {
  const t = String(target || '').trim();
  if (!t) return { ok: false, error: '目标为空' };
  if (isUrlOrProtocol(t)) {
    try {
      await deps.openExternal(t);
      return { ok: true, via: 'custom-protocol', target: t };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '无法打开链接或协议' };
    }
  }
  if (!deps.existsSync(t)) {
    return { ok: false, error: `未找到路径：${t}` };
  }
  const ext = path.extname(t).toLowerCase();
  if (ext === '.lnk' || ext === '.url') {
    const errMsg = await deps.openPath(t);
    if (errMsg) return { ok: false, error: errMsg };
    return { ok: true, via: 'custom-shortcut', target: t };
  }
  try {
    if (ext === '.cmd' || ext === '.bat') {
      deps.spawn('cmd.exe', ['/c', t], { detached: true, windowsHide: false, stdio: 'ignore' });
    } else {
      deps.spawn(t, [], { detached: true, stdio: 'ignore' });
    }
    return { ok: true, via: 'custom-exe', target: t };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : '启动失败' };
  }
}

async function launchCodex(deps) {
  try {
    await deps.openExternal('codex://');
    return { ok: true, via: 'protocol', target: 'codex://' };
  } catch (_) {}
  if (deps.platform === 'win32') {
    try {
      deps.spawn('explorer.exe', ['shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App'], {
        detached: true,
        stdio: 'ignore',
      });
      return { ok: true, via: 'appsfolder' };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '无法启动 Codex' };
    }
  }
  return { ok: false, error: '未找到 Codex' };
}

async function launchAntg(deps) {
  const local = deps.env.LOCALAPPDATA || '';
  const roaming = deps.env.APPDATA || '';
  const userProfile = deps.env.USERPROFILE || '';
  const exeCandidates = [
    path.join(local, 'Programs', 'antigravity', 'Antigravity.exe'),
    path.join(local, 'Programs', 'Antigravity', 'Antigravity.exe'),
    'C:\\Program Files\\Antigravity\\Antigravity.exe',
  ];
  for (const p of exeCandidates) {
    if (p && deps.existsSync(p)) {
      try {
        deps.spawn(p, [], { detached: true, cwd: path.dirname(p), stdio: 'ignore' });
        return { ok: true, via: 'exe', target: p };
      } catch (_) {}
    }
  }
  const lnkCandidates = [
    path.join(userProfile, 'Desktop', 'Antigravity.lnk'),
    path.join(roaming, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Antigravity', 'Antigravity.lnk'),
  ];
  for (const lnk of lnkCandidates) {
    if (lnk && deps.existsSync(lnk)) {
      const errMsg = await deps.openPath(lnk);
      if (!errMsg) return { ok: true, via: 'shortcut', target: lnk };
    }
  }
  return { ok: false, error: '未找到 Antigravity 安装目录' };
}

async function launchDsh(deps) {
  const url = 'http://127.0.0.1:3080';
  const listening = await deps.probePort('127.0.0.1', 3080, 400);
  if (listening) {
    try {
      await deps.openExternal(url);
      return { ok: true, via: 'running-web', target: url };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '无法打开 DSH 页面' };
    }
  }

  const roaming = deps.env.APPDATA || '';
  const userProfile = deps.env.USERPROFILE || '';
  const dshCmd = path.join(roaming, 'npm', 'dsh.cmd');
  const workDir = path.join(userProfile, 'Desktop', 'DSH');
  const lnkCandidates = [
    path.join(userProfile, 'Desktop', 'DSH Web.lnk'),
    path.join(roaming, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'DSH Web.lnk'),
  ];

  let started = false;
  if (deps.existsSync(dshCmd)) {
    try {
      const cwd = deps.existsSync(workDir) ? workDir : undefined;
      deps.spawn('cmd.exe', ['/k', dshCmd, 'web'], {
        detached: true,
        cwd,
        stdio: 'ignore',
      });
      started = true;
    } catch (_) {}
  }
  if (!started) {
    for (const lnk of lnkCandidates) {
      if (lnk && deps.existsSync(lnk)) {
        const errMsg = await deps.openPath(lnk);
        if (!errMsg) {
          started = true;
          break;
        }
      }
    }
  }
  if (!started) {
    return { ok: false, error: '未找到 DSH 启动脚本或快捷方式' };
  }
  deps.scheduleOpenUrl(url, 1500);
  return { ok: true, via: 'started-dsh-web', target: url };
}

async function launchBot(deps) {
  try {
    await deps.openExternal('grokbot://');
    return { ok: true, via: 'protocol', target: 'grokbot://' };
  } catch (_) {}
  if (deps.platform === 'win32') {
    const local = deps.env.LOCALAPPDATA || '';
    const userProfile = deps.env.USERPROFILE || '';
    const candidates = [
      path.join(local, 'Programs', 'Grok Bot', 'Grok Bot.exe'),
      path.join(local, 'Programs', 'grok-bot', 'Grok Bot.exe'),
      path.join(local, 'Grok Bot', 'Grok Bot.exe'),
    ];
    for (const p of candidates) {
      if (p && deps.existsSync(p)) {
        try {
          deps.spawn(p, [], { detached: true, cwd: path.dirname(p), stdio: 'ignore' });
          return { ok: true, via: 'exe', target: p };
        } catch (_) {}
      }
    }
    const regExe = findExeFromRegistry('HKCU\\Software\\Classes\\grokbot\\shell\\open\\command', deps)
      || findExeFromRegistry('HKLM\\Software\\Classes\\grokbot\\shell\\open\\command', deps);
    if (regExe) {
      try {
        deps.spawn(regExe, [], { detached: true, stdio: 'ignore' });
        return { ok: true, via: 'registry-exe', target: regExe };
      } catch (_) {}
    }
    const lnk = path.join(userProfile, 'Desktop', 'Grok Bot.lnk');
    if (deps.existsSync(lnk)) {
      const errMsg = await deps.openPath(lnk);
      if (!errMsg) return { ok: true, via: 'shortcut', target: lnk };
    }
  }
  return { ok: false, error: '未找到本机 Grok Bot，可在 AI 助手页设置路径' };
}

function buildDeps(rawDeps) {
  const d = rawDeps || {};
  return {
    platform: d.platform || process.platform,
    env: d.env || process.env,
    existsSync: d.existsSync || fs.existsSync,
    openExternal: d.openExternal || (async () => { throw new Error('openExternal unavailable'); }),
    openPath: d.openPath || (async () => 'openPath unavailable'),
    spawn: d.spawn || (() => { throw new Error('spawn unavailable'); }),
    execSync: d.execSync || (() => ''),
    probePort: d.probePort || probePort,
    scheduleOpenUrl: d.scheduleOpenUrl || ((url, ms) => {
      setTimeout(() => {
        Promise.resolve(d.openExternal ? d.openExternal(url) : null).catch(() => {});
      }, ms);
    }),
  };
}

async function launchAgent(id, config, rawDeps) {
  const deps = buildDeps(rawDeps);
  const cfg = config && typeof config === 'object' ? config : {};
  const customTarget = typeof cfg.target === 'string' ? cfg.target.trim() : '';
  if (customTarget) {
    return launchCustomTarget(customTarget, deps);
  }
  if (id === 'codex') return launchCodex(deps);
  if (id === 'antg') return launchAntg(deps);
  if (id === 'dsh') return launchDsh(deps);
  if (id === 'bot') return launchBot(deps);
  return { ok: false, error: `未知助手：${id}` };
}

function classifyRunningProcesses(imageNames) {
  const status = { codex: false, antg: false, bot: false };
  if (!Array.isArray(imageNames)) return status;
  for (const raw of imageNames) {
    const name = String(raw || '').trim();
    if (!name) continue;
    if (/^antigravity\.exe$/i.test(name)) status.antg = true;
    if (/^(codex|openai\.codex[^.]*)\.exe$/i.test(name) && !/sandbox-service/i.test(name)) {
      status.codex = true;
    }
    if (/^(grok\s*bot|grokbot)\.exe$/i.test(name)) status.bot = true;
  }
  return status;
}

function parseTasklistCsv(csvText) {
  const names = [];
  const lines = String(csvText || '').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^"([^"]+)"/);
    if (m && m[1]) names.push(m[1]);
  }
  return names;
}

function defaultExecFile(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 2000, windowsHide: true, encoding: 'utf8' }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout || '');
    });
  });
}

async function probeAgentStatuses(rawDeps) {
  const d = rawDeps || {};
  const platform = d.platform || process.platform;
  const portProbe = d.probePort || probePort;
  const runExecFile = d.execFile || defaultExecFile;

  const [dshListening, procFlags] = await Promise.all([
    Promise.resolve(portProbe('127.0.0.1', 3080, 350)).catch(() => false),
    (async () => {
      if (platform !== 'win32') return { codex: false, antg: false, bot: false };
      try {
        const out = await runExecFile('tasklist', ['/FO', 'CSV', '/NH']);
        return classifyRunningProcesses(parseTasklistCsv(out));
      } catch (_) {
        return { codex: false, antg: false, bot: false };
      }
    })(),
  ]);

  return {
    codex: { running: !!procFlags.codex, label: procFlags.codex ? '运行中' : '未启动' },
    antg: { running: !!procFlags.antg, label: procFlags.antg ? '运行中' : '未启动' },
    dsh: { running: !!dshListening, label: dshListening ? '在线' : '未启动' },
    bot: { running: !!procFlags.bot, label: procFlags.bot ? '运行中' : '未启动' },
    t: Date.now(),
  };
}

module.exports = {
  AGENT_DEFS,
  defaultAgents,
  mergeAgentConfigs,
  normalizeSavedAgentConfigs,
  isUrlOrProtocol,
  probePort,
  classifyRunningProcesses,
  probeAgentStatuses,
  launchAgent,
};
