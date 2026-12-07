'use strict';

const { spawn } = require('child_process');

function isRectFullscreen(rect, monitor, tol = 2) {
  if (!rect || !monitor) return false;
  const t = Number.isFinite(tol) ? tol : 2;
  const rw = rect.right - rect.left;
  const rh = rect.bottom - rect.top;
  const mw = monitor.right - monitor.left;
  const mh = monitor.bottom - monitor.top;
  if (rw <= 0 || rh <= 0 || mw <= 0 || mh <= 0) return false;
  return (
    rect.left <= monitor.left + t &&
    rect.top <= monitor.top + t &&
    rect.right >= monitor.right - t &&
    rect.bottom >= monitor.bottom - t
  );
}

function computeEdgeSnap(petBounds, workArea, threshold = 26) {
  if (!petBounds || !workArea) return null;
  const th = Number.isFinite(threshold) ? threshold : 26;
  const leftDist = Math.abs(petBounds.x - workArea.x);
  const rightDist = Math.abs((petBounds.x + petBounds.width) - (workArea.x + workArea.width));
  if (petBounds.x <= workArea.x + th && leftDist <= rightDist) return 'left';
  if (petBounds.x + petBounds.width >= workArea.x + workArea.width - th) return 'right';
  return null;
}

function buildPowershellProbeScript(ignorePid, intervalMs) {
  const safePid = Number.isFinite(ignorePid) ? Math.max(0, Math.round(ignorePid)) : 0;
  const safeMs = Math.max(500, Math.min(5000, Math.round(intervalMs || 1500)));
  return `
$ErrorActionPreference = 'SilentlyContinue'
$code = @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class XjFsProbe {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
  [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
  public static bool IsFullscreen(uint ignorePid) {
    int q = 0;
    if (SHQueryUserNotificationState(out q) == 0 && (q == 3 || q == 4)) return true;
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero || !IsWindowVisible(h) || IsIconic(h)) return false;
    uint pid = 0;
    GetWindowThreadProcessId(h, out pid);
    if (ignorePid > 0 && pid == ignorePid) return false;
    var sb = new StringBuilder(64);
    GetClassName(h, sb, sb.Capacity);
    string cls = sb.ToString();
    if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" || cls == "NotifyIconOverflowWindow") return false;
    RECT r;
    if (!GetWindowRect(h, out r)) return false;
    IntPtr m = MonitorFromWindow(h, 2);
    if (m == IntPtr.Zero) return false;
    var mi = new MONITORINFO();
    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
    if (!GetMonitorInfo(m, ref mi)) return false;
    int tol = 2;
    return r.Left <= mi.rcMonitor.Left + tol && r.Top <= mi.rcMonitor.Top + tol && r.Right >= mi.rcMonitor.Right - tol && r.Bottom >= mi.rcMonitor.Bottom - tol;
  }
}
'@
Add-Type -TypeDefinition $code -Language CSharp | Out-Null
$last = -1
while ($true) {
  try {
    $fs = if ([XjFsProbe]::IsFullscreen([uint32]${safePid})) { 1 } else { 0 }
    if ($fs -ne $last) {
      $last = $fs
      [Console]::Out.WriteLine("FS:" + $fs)
      [Console]::Out.Flush()
    }
  } catch {}
  Start-Sleep -Milliseconds ${safeMs}
}
`.trim();
}

function createFullscreenWatcher(opts) {
  const o = opts || {};
  const onChange = typeof o.onChange === 'function' ? o.onChange : () => {};
  const intervalMs = o.intervalMs || 1500;
  const ignorePid = o.ignorePid || process.pid;
  const platform = o.platform || process.platform;

  let child = null;
  let running = false;
  let current = false;
  let buf = '';

  function handleLine(line) {
    const s = String(line || '').trim();
    if (s !== 'FS:1' && s !== 'FS:0') return;
    const next = s === 'FS:1';
    if (next !== current) {
      current = next;
      try { onChange(next); } catch (_) {}
    }
  }

  function start() {
    if (running || platform !== 'win32') return;
    running = true;
    const script = buildPowershellProbeScript(ignorePid, intervalMs);
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-NonInteractive', '-EncodedCommand', encoded], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 1);
          handleLine(line);
        }
      });
      child.once('exit', () => {
        child = null;
        if (current) {
          current = false;
          try { onChange(false); } catch (_) {}
        }
      });
      child.once('error', () => {
        child = null;
      });
    } catch (_) {
      child = null;
    }
  }

  function stop() {
    running = false;
    buf = '';
    if (child) {
      try { child.kill(); } catch (_) {}
      child = null;
    }
    if (current) {
      current = false;
      try { onChange(false); } catch (_) {}
    }
  }

  return {
    start,
    stop,
    isFullscreen: () => current,
  };
}

module.exports = {
  isRectFullscreen,
  computeEdgeSnap,
  createFullscreenWatcher,
};
