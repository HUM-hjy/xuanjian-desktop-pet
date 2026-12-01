'use strict';

const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

let lastCpu = os.cpus();
let lastNet = null;

function clampPct(n) {
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, n));
}

function execText(cmd, args, timeout) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeout || 1500, windowsHide: true, encoding: 'utf8' }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout || '');
    });
  });
}

function sampleCpu() {
  const now = os.cpus();
  let idle = 0;
  let total = 0;
  const n = Math.min(lastCpu.length, now.length);
  for (let i = 0; i < n; i++) {
    const prev = lastCpu[i].times;
    const cur = now[i].times;
    const idleD = cur.idle - prev.idle;
    const totalD = (cur.user - prev.user) + (cur.nice - prev.nice) + (cur.sys - prev.sys) + (cur.irq - prev.irq) + idleD;
    idle += idleD;
    total += totalD;
  }
  lastCpu = now;
  if (total <= 0) return null;
  return clampPct((1 - idle / total) * 100);
}

function sampleMem() {
  const total = os.totalmem();
  if (!total) return null;
  return clampPct(((total - os.freemem()) / total) * 100);
}

function readLinuxNet() {
  const text = fs.readFileSync('/proc/net/dev', 'utf8');
  let rx = 0;
  let tx = 0;
  const lines = text.split('\n').slice(2);
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].trim().split(/\s+/);
    if (parts.length < 10) continue;
    const name = parts[0].replace(/:$/, '');
    if (!name || name === 'lo') continue;
    rx += Number(parts[1]) || 0;
    tx += Number(parts[9]) || 0;
  }
  return { rx, tx };
}

async function readWindowsNet() {
  const text = await execText('netstat', ['-e'], 2000);
  const line = text.split(/\r?\n/).find((l) => /^\s*Bytes\b/i.test(l));
  if (!line) return null;
  const nums = line.match(/\d+/g);
  if (!nums || nums.length < 2) return null;
  return { rx: Number(nums[0]), tx: Number(nums[1]) };
}

async function readGpu() {
  try {
    const out = await execText(
      'nvidia-smi',
      ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'],
      1500
    );
    const vals = out
      .split(/\r?\n/)
      .map((s) => parseFloat(String(s).trim()))
      .filter((n) => Number.isFinite(n));
    if (vals.length) {
      const avg = vals.reduce((sum, n) => sum + n, 0) / vals.length;
      return clampPct(avg);
    }
  } catch (_) {}

  if (process.platform === 'linux') {
    try {
      const dir = '/sys/class/drm';
      if (fs.existsSync(dir)) {
        const cards = fs.readdirSync(dir).filter((name) => /^card\d+$/.test(name));
        const vals = [];
        for (let i = 0; i < cards.length; i++) {
          const file = path.join(dir, cards[i], 'device', 'gpu_busy_percent');
          if (!fs.existsSync(file)) continue;
          const n = parseFloat(fs.readFileSync(file, 'utf8'));
          if (Number.isFinite(n)) vals.push(n);
        }
        if (vals.length) return clampPct(Math.max.apply(null, vals));
      }
    } catch (_) {}
  }
  return null;
}

function applyNet(cur) {
  const t = Date.now();
  let up = null;
  let down = null;
  if (cur && lastNet && t > lastNet.t) {
    const dt = (t - lastNet.t) / 1000;
    if (dt >= 0.2 && cur.rx >= lastNet.rx && cur.tx >= lastNet.tx) {
      down = (cur.rx - lastNet.rx) / dt;
      up = (cur.tx - lastNet.tx) / dt;
    }
  }
  if (cur) lastNet = { rx: cur.rx, tx: cur.tx, t };
  return { up, down };
}

async function sample() {
  const cpu = sampleCpu();
  const mem = sampleMem();
  let up = null;
  let down = null;
  try {
    let cur = null;
    if (process.platform === 'linux') cur = readLinuxNet();
    else if (process.platform === 'win32') cur = await readWindowsNet();
    const rates = applyNet(cur);
    up = rates.up;
    down = rates.down;
  } catch (_) {}
  let gpu = null;
  try {
    gpu = await readGpu();
  } catch (_) {
    gpu = null;
  }
  if (gpu != null && !Number.isFinite(gpu)) gpu = null;
  return {
    cpu: cpu == null ? null : cpu,
    mem: mem == null ? null : mem,
    gpu,
    up,
    down,
    t: Date.now(),
  };
}

module.exports = {
  sample,
  sampleCpu,
  sampleMem,
  readGpu,
};
