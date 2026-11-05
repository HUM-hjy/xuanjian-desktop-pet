'use strict';
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 900, height: 760, show: true, frame: false, backgroundColor: '#101014',
    webPreferences: {
      preload: path.join(root, 'src', 'preload-mock.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false, webSecurity: false,
    },
  });
  await win.loadFile(path.join(root, 'src', 'manager.html'));
  // scroll grid so multi-suit cards + add card are visible
  await win.webContents.executeJavaScript(`
    (async () => {
      const grid = document.getElementById('grid');
      // find first multi-suit card
      const tags = [...document.querySelectorAll('.card .tag')];
      if (tags[0]) tags[0].closest('.card').scrollIntoView({ block: 'center' });
      await new Promise(r => setTimeout(r, 400));
    })()
  `);
  await new Promise((r) => setTimeout(r, 4200));
  const img = await win.webContents.capturePage();
  const out = path.join(root, 'manager_preview_v341.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('wrote', out, JSON.stringify(img.getSize()));
  // crop: brand + hero + first cards
  await win.webContents.executeJavaScript(`document.getElementById('grid').scrollTop = 0`);
  // scroll to show 李清虹 area roughly - select already 李清虹
  await new Promise((r) => setTimeout(r, 500));
  const img2 = await win.webContents.capturePage({
    x: 0, y: 0, width: 900, height: 520
  }).catch(() => null);
  // capturePage rect may not work the same — use full and we'll note
  const img2b = await win.webContents.capturePage();
  // Use sharp-less approach: just save full again as crop via execute clip is hard; save second full after scrolling to selected
  await win.webContents.executeJavaScript(`
    const sel = document.querySelector('.card.selected');
    if (sel) sel.scrollIntoView({ block: 'center' });
  `);
  await new Promise((r) => setTimeout(r, 800));
  const img3 = await win.webContents.capturePage();
  const out3 = path.join(root, 'manager_preview_v341_cards.png');
  fs.writeFileSync(out3, img3.toPNG());
  console.log('wrote', out3, JSON.stringify(img3.getSize()));
  app.quit();
});
