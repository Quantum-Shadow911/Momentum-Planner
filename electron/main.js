/* Momentum — macOS/Windows desktop app shell.

   INTERNET REQUIREMENT (explicit): this desktop app is a shell around the
   live, hosted planner at LIVE below. It needs an internet connection to
   load the planner; that is how its content stays current without
   reinstalling. When the planner cannot be reached, the app shows the
   bundled local offline.html page with a "Try again" link. Planner data
   itself lives in the app's localStorage profile on this computer.

   Security configuration is intentionally restrictive:
   - contextIsolation + sandbox on, nodeIntegration off
   - in-window navigation is limited to the hosted planner origin
   - window.open is blocked; http(s) links open in the system browser */
const { app, BrowserWindow, shell } = require('electron');

const LIVE = 'https://quantum-shadow911.github.io/Momentum-Planner/';

let win = null;
let showingOffline = false;

function showOffline() {
  if (showingOffline) return;
  showingOffline = true;
  win.loadFile('offline.html').catch(() => {});
}

function goLive() {
  showingOffline = false;
  win.loadURL(LIVE).catch(showOffline);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 880,
    minHeight: 600,
    title: 'Momentum',
    backgroundColor: '#f4f5fa',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  // Only let the hosted planner load inside the window.
  win.webContents.on('will-navigate', (event, url) => {
    if (url === LIVE || url.startsWith(LIVE)) {
      if (showingOffline) {
        // The offline page's "Try again" link points at the planner.
        event.preventDefault();
        goLive();
      }
      return;
    }
    event.preventDefault();
  });

  // Pop-ups never open inside the app; real http(s) links go to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Main-frame failures (offline, DNS, reset) fall back to the local page.
  win.webContents.on('did-fail-load', (_e, _code, _desc, _url, isMainFrame) => {
    if (isMainFrame) showOffline();
  });

  win.once('ready-to-show', () => win.show());

  goLive();
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
