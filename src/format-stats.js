'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XJFormat = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function formatClock(ms) {
    const safe = Math.max(0, Number(ms) || 0);
    const total = safe === 0 ? 0 : Math.ceil(safe / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    const mm = m >= 100 ? String(m) : String(m).padStart(2, '0');
    return mm + ':' + String(s).padStart(2, '0');
  }

  function formatMinutes(mins) {
    return formatClock(Math.round(Number(mins) || 0) * 60000);
  }

  function formatPercent(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return Math.round(Math.max(0, Math.min(100, Number(n)))) + '%';
  }

  function formatRate(n) {
    if (n == null || !Number.isFinite(Number(n)) || Number(n) < 0) return '—';
    const v = Number(n);
    if (v < 1000) return String(Math.round(v));
    if (v < 10000) return (v / 1000).toFixed(1) + 'k';
    if (v < 1000000) return String(Math.round(v / 1000)) + 'k';
    if (v < 10000000) return (v / 1000000).toFixed(1) + 'm';
    return String(Math.round(v / 1000000)) + 'm';
  }

  function formatNet(up, down) {
    if (up == null || down == null || !Number.isFinite(Number(up)) || !Number.isFinite(Number(down))) {
      return '—';
    }
    return '上' + formatRate(up) + ' 下' + formatRate(down);
  }

  function formatTaskWhen(date, time, now) {
    if (!date || !time) return '';
    const parts = String(date).split('-').map(Number);
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return String(time);
    const n = now instanceof Date ? now : new Date();
    if (n.getFullYear() === parts[0] && n.getMonth() + 1 === parts[1] && n.getDate() === parts[2]) {
      return String(time);
    }
    return parts[1] + '/' + parts[2] + ' ' + time;
  }

  return {
    formatClock,
    formatMinutes,
    formatPercent,
    formatRate,
    formatNet,
    formatTaskWhen,
  };
});
