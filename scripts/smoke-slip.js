'use strict';

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const outDir = process.env.XJ_SHOT_DIR || '/tmp/xj-slip';
fs.mkdirSync(outDir, { recursive: true });

process.on('uncaughtException', (err) => {
  console.error(err);
  process.exit(1);
});

setTimeout(() => {
  console.error('smoke timed out');
  app.exit(1);
}, 20000);

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 980,
    height: 760,
    x: 40,
    y: 40,
    show: true,
    frame: false,
    transparent: false,
    backgroundColor: '#5f7d72',
    webPreferences: {
      preload: path.join(__dirname, '..', 'src', 'preload-mock.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
  });
  win.webContents.on('console-message', (_e, _level, message) => {
    console.log('page:', message);
  });
  await win.loadFile(path.join(__dirname, '..', 'src', 'pet.html'));
  await new Promise((r) => setTimeout(r, 900));

  async function shot(name) {
    const img = await win.webContents.capturePage();
    const file = path.join(outDir, name + '.png');
    fs.writeFileSync(file, img.toPNG());
    console.log('wrote', file, JSON.stringify(img.getSize()));
  }

  function assert(cond, message) {
    if (!cond) throw new Error(message);
  }

  const collapsed = await win.webContents.executeJavaScript(`(() => {
    const text = document.querySelector('.slip-collapsed').innerText;
    const memo = getComputedStyle(document.querySelector('.slip-memo')).display;
    return { text, memo, cls: document.getElementById('slip').className };
  })()`);
  console.log('collapsed', JSON.stringify(collapsed));
  assert(!collapsed.text.includes('尚无'), 'collapsed shows memo empty copy');
  assert(!collapsed.text.includes('去湖边'), 'collapsed shows a task');
  assert(collapsed.memo === 'none', 'memo visible while collapsed');
  assert(collapsed.text.includes('备') && collapsed.text.includes('25:00'), 'collapsed pomo line');
  await shot('a-collapsed');

  await win.webContents.executeJavaScript(`document.querySelector('.slip-collapsed').click()`);
  await new Promise((r) => setTimeout(r, 300));
  const expanded = await win.webContents.executeJavaScript(`(() => {
    const memo = getComputedStyle(document.querySelector('.slip-memo')).display;
    const tasks = document.querySelectorAll('.task').length;
    const visibleTasks = getComputedStyle(document.getElementById('taskList')).display;
    return {
      memo,
      tasks,
      restartHidden: document.getElementById('pomoRestart').hidden,
      action: document.getElementById('pomoAction').textContent,
      internal: document.getElementById('sealInternal').className,
      extend: document.getElementById('sealExtend').className,
      text: document.querySelector('.slip-expanded').innerText
    };
  })()`);
  console.log('expanded', JSON.stringify(expanded));
  assert(expanded.memo === 'none', 'memo pane visible in tools');
  assert(!expanded.text.includes('去湖边') && !expanded.text.includes('尚无备忘'), 'task list inside tools');
  assert(expanded.restartHidden, 'restart shown before a round');
  assert(expanded.internal.includes('is-cinnabar') && expanded.extend.includes('hollow'), 'external-only seal');
  await shot('b-expanded');
  await shot('seals-external');
  await win.webContents.executeJavaScript(`document.getElementById('sealExtend').click()`);
  await new Promise((r) => setTimeout(r, 200));
  const extendedSeals = await win.webContents.executeJavaScript(`({
    internal: document.getElementById('sealInternal').className,
    extend: document.getElementById('sealExtend').className
  })`);
  assert(extendedSeals.extend.includes('is-cinnabar') && extendedSeals.internal.includes('hollow'), 'extend seal');
  await shot('seals-extend');
  await win.webContents.executeJavaScript(`document.getElementById('sealInternal').click()`);
  await new Promise((r) => setTimeout(r, 200));

  await win.webContents.executeJavaScript(`document.getElementById('memoOpen').click()`);
  await new Promise((r) => setTimeout(r, 250));
  const memoItems = await win.webContents.executeJavaScript(`({
    cls: document.getElementById('slip').className,
    text: document.querySelector('.slip-memo').innerText,
    tools: getComputedStyle(document.querySelector('.slip-expanded')).display
  })`);
  console.log('memo-items', JSON.stringify(memoItems));
  assert(memoItems.cls.includes('is-memo'), 'memo did not open');
  assert(memoItems.tools === 'none', 'tools still visible in memo');
  assert(memoItems.text.includes('去湖边'), 'saved task missing');
  await shot('c-memo-items');

  await win.webContents.executeJavaScript(`document.getElementById('taskAdd').click()`);
  await new Promise((r) => setTimeout(r, 200));
  const form = await win.webContents.executeJavaScript(`({
    labels: Array.from(document.querySelectorAll('.field-label')).map((n) => n.textContent),
    hints: Array.from(document.querySelectorAll('.field-hint')).map((n) => n.textContent),
    kicker: document.getElementById('formKicker').textContent
  })`);
  console.log('form', JSON.stringify(form));
  assert(form.labels.join(',') === '日期,时刻,一句', 'form labels');
  await shot('d-form');
  await win.webContents.executeJavaScript(`document.getElementById('taskCancel').click()`);
  await new Promise((r) => setTimeout(r, 150));

  await win.webContents.executeJavaScript(`document.querySelector('.tick').click()`);
  await new Promise((r) => setTimeout(r, 200));
  const memoEmpty = await win.webContents.executeJavaScript(`document.querySelector('.slip-memo').innerText`);
  console.log('memo-empty', memoEmpty);
  assert(memoEmpty.includes('尚无备忘'), 'empty memo copy');
  await shot('c-memo-empty');

  await win.webContents.executeJavaScript(`document.getElementById('memoClose').click()`);
  await new Promise((r) => setTimeout(r, 200));
  await win.webContents.executeJavaScript(`document.getElementById('pomoAction').click()`);
  await new Promise((r) => setTimeout(r, 300));
  const seal = await win.webContents.executeJavaScript(`({
    hidden: document.getElementById('slip').hidden,
    kids: document.getElementById('sealWrap').innerText.replace(/\\s+/g, ''),
    radius: getComputedStyle(document.getElementById('seal')).borderRadius
  })`);
  console.log('seal', JSON.stringify(seal));
  assert(seal.hidden && seal.kids === '25:00' && seal.radius === '0px', 'focus seal is not a clean chop');
  await shot('f-focus-seal');

  await win.webContents.executeJavaScript(`
    document.getElementById('seal').click();
    document.getElementById('seal').click();
  `);
  await new Promise((r) => setTimeout(r, 200));
  const restart = await win.webContents.executeJavaScript(`({
    cls: document.getElementById('slip').className,
    action: document.getElementById('pomoAction').textContent,
    restart: document.getElementById('pomoRestart').hidden ? '' : document.getElementById('pomoRestart').textContent,
    memo: getComputedStyle(document.querySelector('.slip-memo')).display
  })`);
  console.log('restart', JSON.stringify(restart));
  assert(restart.cls.includes('is-expanded'), 'double-click did not open the slip');
  assert(restart.action === '暂停' && restart.restart === '重启', 'restart missing beside pause');
  assert(restart.memo === 'none', 'memo opened with the tools');
  await shot('e-restart');

  app.quit();
}).catch((err) => {
  console.error(err);
  app.quit();
  process.exitCode = 1;
});
