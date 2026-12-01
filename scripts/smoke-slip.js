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

  const fonts = await win.webContents.executeJavaScript(`(async () => {
    await document.fonts.load('500 36px "Noto Serif SC"');
    await document.fonts.load('600 13px "Noto Serif SC"');
    const digits = getComputedStyle(document.getElementById('colPomo'));
    const seal = getComputedStyle(document.getElementById('seal'));
    return {
      serif: document.fonts.check('500 36px "Noto Serif SC"'),
      serifBold: document.fonts.check('600 13px "Noto Serif SC"'),
      sans: document.fonts.check('400 12px "Noto Sans SC"'),
      pet: document.getElementById('pet').naturalWidth,
      slip: document.getElementById('slip').className,
      clock: document.getElementById('colPomo').textContent,
      near: document.getElementById('nearText').textContent,
      clockFont: digits.fontFamily,
      clockSize: digits.fontSize,
      sealHidden: document.getElementById('sealWrap').hidden,
      sealBg: seal.backgroundColor,
      formHidden: document.getElementById('taskForm').hidden
    };
  })()`);
  console.log('boot', JSON.stringify(fonts));
  await shot('01-collapsed');

  await win.webContents.executeJavaScript(`document.querySelector('.slip-collapsed').click()`);
  await new Promise((r) => setTimeout(r, 350));
  const expanded = await win.webContents.executeJavaScript(`(() => {
    const d = getComputedStyle(document.getElementById('digits'));
    const tick = getComputedStyle(document.querySelector('.tick'));
    const ext = getComputedStyle(document.getElementById('sealExtend'));
    const inn = getComputedStyle(document.getElementById('sealInternal'));
    const hw = getComputedStyle(document.getElementById('hw'));
    return {
      digitsSize: d.fontSize,
      digitsFont: d.fontFamily,
      digitsWeight: d.fontWeight,
      formHidden: document.getElementById('taskForm').hidden,
      sealHidden: document.getElementById('sealWrap').hidden,
      tickBorder: tick.borderTopWidth + ' ' + tick.borderTopColor,
      extendBg: ext.backgroundColor,
      internalBg: inn.backgroundColor,
      extendRadius: ext.borderRadius,
      internalClass: document.getElementById('sealInternal').className,
      extendClass: document.getElementById('sealExtend').className,
      del: document.querySelector('.task-del') ? document.querySelector('.task-del').textContent : '',
      hwDisplay: hw.display,
      gpu: document.getElementById('hwGpu').textContent
    };
  })()`);
  console.log('expanded', JSON.stringify(expanded));
  await shot('02-expanded');

  const probe = await win.webContents.executeJavaScript(`
    new Promise((resolve) => {
      let dragged = false;
      document.getElementById('pet').addEventListener('mousedown', () => { dragged = true; });
      const digits = document.getElementById('digits');
      digits.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 8, clientY: 8 }));
      digits.click();
      const input = document.getElementById('digitsInput');
      const opened = !input.hidden;
      input.value = '12';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const tick = document.querySelector('.tick');
      if (tick) {
        tick.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      }
      setTimeout(() => resolve({
        dragged,
        opened,
        editingAfter: !input.hidden,
        digits: document.getElementById('digits').textContent,
        tasks: document.querySelectorAll('.task').length,
        gpu: document.getElementById('hwGpu').textContent,
        cpu: document.getElementById('hwCpu').textContent,
        net: document.getElementById('hwNet').textContent,
        cinnabar: document.querySelectorAll('.mini-seal.is-cinnabar').length,
        hwVisible: getComputedStyle(document.getElementById('hw')).display
      }), 250);
    })
  `);
  console.log('probe', JSON.stringify(probe));
  await shot('03-after-edit');

  await win.webContents.executeJavaScript(`document.getElementById('pomoAction').click()`);
  await new Promise((r) => setTimeout(r, 300));
  const seal = await win.webContents.executeJavaScript(`({
    seal: !document.getElementById('sealWrap').hidden,
    slipHidden: document.getElementById('slip').hidden,
    text: document.getElementById('sealTime').textContent,
    kids: document.getElementById('sealWrap').textContent.replace(/\\s+/g, ''),
    radius: getComputedStyle(document.getElementById('seal')).borderRadius,
    miniCinnabar: document.querySelectorAll('.mini-seal.is-cinnabar').length,
    sealBg: getComputedStyle(document.getElementById('seal')).backgroundColor
  })`);
  console.log('seal', JSON.stringify(seal));
  await shot('04-seal');

  await win.webContents.executeJavaScript(`document.getElementById('seal').click()`);
  await new Promise((r) => setTimeout(r, 200));
  const paused = await win.webContents.executeJavaScript(`({
    text: document.getElementById('sealTime').textContent,
    paused: document.getElementById('seal').dataset.paused,
    slipHidden: document.getElementById('slip').hidden
  })`);
  console.log('paused', JSON.stringify(paused));
  await shot('05-paused');

  app.quit();
}).catch((err) => {
  console.error(err);
  app.quit();
  process.exitCode = 1;
});
