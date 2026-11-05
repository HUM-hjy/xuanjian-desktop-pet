'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 900, height: 720, show: true, frame: false, backgroundColor: '#121216',
    webPreferences: {
      preload: path.join(root, 'src', 'preload-mock.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false, webSecurity: false,
    },
  });
  await win.loadFile(path.join(root, 'src', 'manager.html'));
  await win.webContents.executeJavaScript(`
    document.getElementById('appearance').classList.add('collapsed');
    document.getElementById('appearToggle').setAttribute('aria-expanded','false');
    document.getElementById('appearHint').textContent='点击展开';
    document.getElementById('appearChevron').textContent='▸';
  `);
  await new Promise((r) => setTimeout(r, 2800));
  const img = await win.webContents.capturePage();
  const out = path.join(root, 'manager_preview_v32_collapsed.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('wrote', out, JSON.stringify(img.getSize()));
  app.quit();
});
