const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, session } = require('electron');
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

app.setName('Charter Studio');

const IS_PACKAGED = app.isPackaged;
const ROOT_DIR = IS_PACKAGED ? path.dirname(process.execPath) : path.resolve(__dirname, '..');
const DIST_DIR = IS_PACKAGED
  ? path.join(process.resourcesPath, 'web-dist')
  : path.join(ROOT_DIR, 'web', 'dist');
const ASSETS_DIR = IS_PACKAGED
  ? path.join(process.resourcesPath, 'assets')
  : path.join(ROOT_DIR, 'assets');
const TRAY_ICON_PATH = path.join(ASSETS_DIR, 'charter_studio.png');

const IS_DEV = !IS_PACKAGED && process.argv.includes('--dev');
const DEFAULT_PORT = 17321;
const PANEL_EXTRA_WIDTH = 352;
const TOPMOST_LEVEL = 'screen-saver';
const TOPMOST_WATCHDOG_MS = 1200;
const TRAY_MENU_SAFETY_MS = 25000;
const HANDOFF_TIMEOUT_MS = 20000;

function getCliArgValue(prefix) {
  const found = process.argv.find((arg) => typeof arg === 'string' && arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : '';
}

const REPLACE_PORT = Number.parseInt(getCliArgValue('--replace-port='), 10) || 0;
const REPLACE_TOKEN = getCliArgValue('--replace-token=');
const REPLACE_ORIGIN_PORT = Number.parseInt(getCliArgValue('--replace-origin-port='), 10) || 0;
const IS_REPLACEMENT = REPLACE_PORT > 0 && REPLACE_TOKEN.length > 0;

// Per-skin + per-framing widget window sizes (all exact multiples of 4 DIPs for 175% DPI stability).
// Default 2K teen uses slender 2:3 framing; Chibi uses wider square / 3:4 framing so big ears & bow never clip!
const SKIN_FRAMING_SIZE_PRESETS = {
  default: {
    face: {
      sm: { width: 140, height: 200, pct: '22%' },
      md: { width: 204, height: 296, pct: '32%' },
      lg: { width: 276, height: 400, pct: '44%' },
    },
    half: {
      sm: { width: 240, height: 356, pct: '39%' },
      md: { width: 312, height: 464, pct: '51%' },
      lg: { width: 384, height: 568, pct: '62%' },
    },
    full: {
      sm: { width: 320, height: 480, pct: '52%' },
      md: { width: 400, height: 600, pct: '66%' },
      lg: { width: 488, height: 732, pct: '80%' },
    },
  },
  chibi: {
    face: {
      sm: { width: 176, height: 152, pct: '17%' },
      md: { width: 232, height: 200, pct: '22%' },
      lg: { width: 308, height: 264, pct: '29%' },
    },
    half: {
      sm: { width: 200, height: 232, pct: '25%' },
      md: { width: 260, height: 300, pct: '33%' },
      lg: { width: 340, height: 392, pct: '43%' },
    },
    full: {
      sm: { width: 204, height: 272, pct: '30%' },
      md: { width: 260, height: 348, pct: '38%' },
      lg: { width: 340, height: 456, pct: '50%' },
    },
  },
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
};

let mainWin = null;
let tray = null;
let staticServer = null;
let staticServerPort = 0;

let alwaysOnTop = true;
let activeSkinId = 'default';
let sizePreset = 'md';
let framingPreset = 'face';
let panelOpen = false;
let panelShiftedLeft = 0;

let dragging = false;
let dragStartCursor = { x: 0, y: 0 };
let dragStartWinPos = [0, 0];

let globalCursorTimer = null;
let globalCursorEnabled = false;
let lastCursorSampleKey = '';
let cursorInZone = false;

let contextMenuOpen = false;
let trayMenuOpen = false;
let trayMenuRebuildPending = false;
let activeTrayMenu = null;
let trayMenuSafetyTimer = null;
let topmostWatchdogTimer = null;
let topmostReassertTimers = [];
let displayListenersAttached = false;
let elevationState = process.platform === 'win32' ? 'unknown' : 'standard';
let relaunchingElevated = false;
let handoffServer = null;
let handoffTimeoutTimer = null;
let runtimeCleanedUp = false;

function quotePsSingle(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function clearTrayMenuSafetyTimer() {
  if (trayMenuSafetyTimer) {
    clearTimeout(trayMenuSafetyTimer);
    trayMenuSafetyTimer = null;
  }
}

function markTrayMenuClosed() {
  clearTrayMenuSafetyTimer();
  if (!trayMenuOpen) return;
  trayMenuOpen = false;
  if (trayMenuRebuildPending) {
    trayMenuRebuildPending = false;
    buildTrayMenu();
  }
  scheduleTopmostReassert([80]);
}

function closeHandoffServer(expectedServer = null) {
  if (expectedServer && handoffServer !== expectedServer) return;
  if (handoffTimeoutTimer) {
    clearTimeout(handoffTimeoutTimer);
    handoffTimeoutTimer = null;
  }
  if (handoffServer) {
    const target = handoffServer;
    handoffServer = null;
    try {
      target.close();
    } catch {
      // ignore close errors during shutdown
    }
  }
  relaunchingElevated = false;
}

function detectElevation() {
  if (process.platform !== 'win32') return;
  const psCheck =
    '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)';
  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psCheck],
    { windowsHide: true, timeout: 4000 },
    (err, stdout) => {
      if (err) return;
      const out = String(stdout || '').trim().toLowerCase();
      let next = 'unknown';
      if (out === 'true') next = 'elevated';
      else if (out === 'false') next = 'standard';
      if (next !== elevationState) {
        elevationState = next;
        buildTrayMenu();
      }
    }
  );
}

function timingSafeTokenEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function relaunchAsAdmin() {
  if (process.platform !== 'win32' || elevationState !== 'standard' || relaunchingElevated) return;
  relaunchingElevated = true;

  const token = crypto.randomBytes(16).toString('hex');
  const originPort = !IS_DEV ? staticServerPort : 0;
  let prepared = false;
  let committed = false;

  const rollbackPreparedParent = async () => {
    if (!prepared || committed) return;
    prepared = false;
    const regained = app.requestSingleInstanceLock();
    if (!regained) {
      cleanupRuntime();
      app.quit();
      return;
    }
    if (!IS_DEV && !staticServer && originPort > 0) {
      try {
        const restarted = await startStaticServer({
          preferredPort: originPort,
          defaultPortRetries: 10,
          requirePreferredPort: false,
        });
        staticServer = restarted.server;
        staticServerPort = restarted.port;
      } catch {
        // existing loaded page continues functioning even if static restart fails
      }
    }
  };

  const server = http.createServer((req, res) => {
    const validToken = timingSafeTokenEquals(req.headers['x-handoff-token'], token);
    if (req.method === 'POST' && req.url === '/prepare' && validToken && !prepared) {
      prepared = true;
      if (staticServer) {
        const prevStatic = staticServer;
        staticServer = null;
        try {
          prevStatic.close();
          if (typeof prevStatic.closeAllConnections === 'function') {
            prevStatic.closeAllConnections();
          }
        } catch {
          // ignore close errors during handoff
        }
      }
      app.releaseSingleInstanceLock();
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('PREPARED');
      return;
    }

    if (req.method === 'POST' && req.url === '/commit' && validToken && prepared) {
      committed = true;
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('COMMITTED');
      closeHandoffServer(server);
      setImmediate(() => app.quit());
      return;
    }

    if (req.method === 'POST' && req.url === '/rollback' && validToken) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('ROLLED_BACK');
      closeHandoffServer(server);
      void rollbackPreparedParent();
      return;
    }

    res.writeHead(403);
    res.end('Forbidden');
  });

  handoffServer = server;
  server.on('error', () => {
    closeHandoffServer(server);
    void rollbackPreparedParent();
  });

  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      closeHandoffServer(server);
      return;
    }

    handoffTimeoutTimer = setTimeout(() => {
      closeHandoffServer(server);
      void rollbackPreparedParent();
    }, HANDOFF_TIMEOUT_MS);

    const launchArgs = [
      ...(IS_PACKAGED ? [] : [__dirname]),
      ...(IS_DEV ? ['--dev'] : []),
      `--replace-port=${addr.port}`,
      `--replace-token=${token}`,
      ...(originPort > 0 ? [`--replace-origin-port=${originPort}`] : []),
    ];
    const argString = launchArgs.map((arg) => `"${String(arg).replace(/"/g, '\\"')}"`).join(' ');
    const psCommand = [
      '$ErrorActionPreference = "Stop"',
      `Start-Process -FilePath ${quotePsSingle(process.execPath)} -ArgumentList ${quotePsSingle(argString)} -WorkingDirectory ${quotePsSingle(ROOT_DIR)} -Verb RunAs`,
    ].join('; ');

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psCommand],
      { windowsHide: true },
      (err) => {
        if (err) {
          // User cancelled UAC or spawn failed — parent kept its lock and stays alive.
          closeHandoffServer(server);
        }
      }
    );
  });
}

function postParentHandoff(port, token, endpoint) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: endpoint,
        method: 'POST',
        headers: { 'x-handoff-token': token },
        timeout: 4000,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

async function acquireSingleInstanceLockWithRetry(attempts = 40, delayMs = 50) {
  for (let i = 0; i < attempts; i += 1) {
    if (app.requestSingleInstanceLock()) return true;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}

function clearTopmostReassertTimers() {
  for (const t of topmostReassertTimers) clearTimeout(t);
  topmostReassertTimers = [];
}

function stopTopmostWatchdog() {
  if (topmostWatchdogTimer) {
    clearInterval(topmostWatchdogTimer);
    topmostWatchdogTimer = null;
  }
  clearTopmostReassertTimers();
}

function applyTopmostNative(win, enabled) {
  if (!win || win.isDestroyed()) return;
  if (enabled) {
    if (process.platform === 'darwin') {
      win.setAlwaysOnTop(true, TOPMOST_LEVEL, 1);
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } else {
      win.setAlwaysOnTop(true, TOPMOST_LEVEL);
    }
  } else {
    win.setAlwaysOnTop(false);
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(false);
    }
  }
}

function assertAlwaysOnTop({ allowWhenFocused = false } = {}) {
  if (!alwaysOnTop || !mainWin || mainWin.isDestroyed()) return;
  if (!mainWin.isVisible() || mainWin.isMinimized()) return;
  if (dragging || contextMenuOpen || trayMenuOpen) return;
  if (!allowWhenFocused && mainWin.isFocused()) return;

  applyTopmostNative(mainWin, true);
  mainWin.moveTop();
}

function showMainWindowInactive() {
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.showInactive();
  assertAlwaysOnTop({ allowWhenFocused: true });
}

function scheduleTopmostReassert(delays = [80, 320]) {
  if (!alwaysOnTop || !mainWin || mainWin.isDestroyed()) return;
  clearTopmostReassertTimers();
  for (const ms of delays) {
    const timer = setTimeout(() => {
      topmostReassertTimers = topmostReassertTimers.filter((item) => item !== timer);
      assertAlwaysOnTop();
    }, ms);
    topmostReassertTimers.push(timer);
  }
}

function syncTopmostWatchdog() {
  stopTopmostWatchdog();
  if (!alwaysOnTop) return;
  topmostWatchdogTimer = setInterval(() => {
    assertAlwaysOnTop();
  }, TOPMOST_WATCHDOG_MS);
}

function setAlwaysOnTopEnabled(flag) {
  alwaysOnTop = Boolean(flag);
  if (mainWin && !mainWin.isDestroyed()) {
    applyTopmostNative(mainWin, alwaysOnTop);
    if (alwaysOnTop && mainWin.isVisible() && !mainWin.isMinimized() && !dragging && !contextMenuOpen && !trayMenuOpen) {
      mainWin.moveTop();
    }
  }
  syncTopmostWatchdog();
  buildTrayMenu();
  return alwaysOnTop;
}

const onDisplayGeometryChanged = () => {
  scheduleTopmostReassert([120, 450]);
};

function attachDisplayTopmostListeners() {
  if (displayListenersAttached) return;
  displayListenersAttached = true;
  screen.on('display-metrics-changed', onDisplayGeometryChanged);
  screen.on('display-added', onDisplayGeometryChanged);
  screen.on('display-removed', onDisplayGeometryChanged);
}

function detachDisplayTopmostListeners() {
  if (!displayListenersAttached) return;
  displayListenersAttached = false;
  screen.removeListener('display-metrics-changed', onDisplayGeometryChanged);
  screen.removeListener('display-added', onDisplayGeometryChanged);
  screen.removeListener('display-removed', onDisplayGeometryChanged);
}

function cleanupRuntime() {
  if (runtimeCleanedUp) return;
  runtimeCleanedUp = true;
  setGlobalCursorTracking(false);
  stopTopmostWatchdog();
  clearTrayMenuSafetyTimer();
  detachDisplayTopmostListeners();
  closeHandoffServer();
  if (staticServer) {
    try {
      staticServer.close();
    } catch {
      // ignore close errors during shutdown
    }
    staticServer = null;
  }
}

function emitGlobalCursor(force = false) {
  if (!globalCursorEnabled || dragging || !mainWin || mainWin.isDestroyed() || !mainWin.isVisible()) {
    return;
  }
  const cur = screen.getCursorScreenPoint();
  const bounds = mainWin.getBounds();

  const stageW = panelOpen ? Math.max(120, bounds.width - PANEL_EXTRA_WIDTH) : bounds.width;
  const stageH = bounds.height;
  const originX = bounds.x + stageW * 0.5;
  const originY = bounds.y + stageH * 0.45;

  const display = screen.getDisplayMatching(bounds);
  const wa = display.workArea;

  // Localized sensing halo around the character (< 1/4 of screen area for face/half presets)
  // with 8% hysteresis on exit so hovering near the zone edge never flickers.
  const maxRx = Math.max(stageW * 0.62, wa.width * 0.25);
  const maxRy = Math.max(stageH * 0.62, wa.height * 0.25);
  const zoneRx = Math.min(maxRx, Math.max(stageW * 0.8 + 88, wa.width * 0.22));
  const zoneRy = Math.min(maxRy, Math.max(stageH * 0.72 + 76, wa.height * 0.22));

  const ux = (cur.x - originX) / Math.max(1, zoneRx);
  const uy = (cur.y - originY) / Math.max(1, zoneRy);
  const dist = Math.hypot(ux, uy);
  const inZone = dist <= (cursorInZone ? 1.08 : 1.0);

  if (!inZone) {
    if (!force && !cursorInZone) return;
    cursorInZone = false;
    lastCursorSampleKey = 'outside';
    mainWin.webContents.send('widget:global-cursor', { nx: 0, ny: 0, active: false });
    return;
  }

  const sampleKey = `${cur.x},${cur.y}|${bounds.x},${bounds.y},${bounds.width},${bounds.height}|${panelOpen ? 1 : 0}`;
  if (!force && cursorInZone && sampleKey === lastCursorSampleKey) return;
  cursorInZone = true;
  lastCursorSampleKey = sampleKey;

  const clamp1 = (v) => Math.max(-1, Math.min(1, v));
  mainWin.webContents.send('widget:global-cursor', {
    nx: clamp1(ux * 1.04),
    ny: clamp1(uy * 1.04),
    active: true,
  });
}

function setGlobalCursorTracking(enabled) {
  const next = Boolean(enabled);
  if (next === globalCursorEnabled) {
    if (next) emitGlobalCursor(true);
    return;
  }
  globalCursorEnabled = next;
  lastCursorSampleKey = '';
  cursorInZone = false;
  if (globalCursorTimer) {
    clearInterval(globalCursorTimer);
    globalCursorTimer = null;
  }
  if (globalCursorEnabled) {
    emitGlobalCursor(true);
    globalCursorTimer = setInterval(() => emitGlobalCursor(false), 16);
  }
}

function startStaticServer({
  preferredPort = DEFAULT_PORT,
  defaultPortRetries = 0,
  requirePreferredPort = false,
} = {}) {
  return new Promise((resolve, reject) => {
    const targetPort = Number(preferredPort) > 0 ? Number(preferredPort) : DEFAULT_PORT;
    let remainingRetries = Math.max(0, Number(defaultPortRetries) || 0);
    const server = http.createServer((req, res) => {
      const rawPath = (req.url || '/').split('?')[0];
      let decoded = '/';
      try {
        decoded = decodeURIComponent(rawPath);
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }

      let target = null;
      if (decoded.startsWith('/assets/')) {
        const fromDist = path.resolve(DIST_DIR, '.' + decoded);
        const fromAssets = path.resolve(ASSETS_DIR, '.' + decoded.slice('/assets'.length));
        if (fromDist.startsWith(DIST_DIR) && fs.existsSync(fromDist) && !fs.statSync(fromDist).isDirectory()) {
          target = fromDist;
        } else if (
          fromAssets.startsWith(ASSETS_DIR) &&
          fs.existsSync(fromAssets) &&
          !fs.statSync(fromAssets).isDirectory()
        ) {
          target = fromAssets;
        }
      } else {
        const relPath = decoded === '/' ? '/index.html' : decoded;
        const fromDist = path.resolve(DIST_DIR, '.' + relPath);
        if (fromDist.startsWith(DIST_DIR) && fs.existsSync(fromDist) && !fs.statSync(fromDist).isDirectory()) {
          target = fromDist;
        }
      }

      if (!target) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(target).pipe(res);
    });

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        if (remainingRetries > 0) {
          remainingRetries -= 1;
          setTimeout(() => {
            server.listen(targetPort, '127.0.0.1');
          }, 50);
          return;
        }
        if (requirePreferredPort) {
          reject(err);
          return;
        }
        server.listen(0, '127.0.0.1');
      } else {
        reject(err);
      }
    });

    server.on('listening', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });

    server.listen(targetPort, '127.0.0.1');
  });
}

function getCurrentSizeTable() {
  const skinTable = SKIN_FRAMING_SIZE_PRESETS[activeSkinId] || SKIN_FRAMING_SIZE_PRESETS.default;
  return skinTable[framingPreset] || skinTable.face;
}

function getTargetWindowSize() {
  const table = getCurrentSizeTable();
  const base = table[sizePreset] || table.md;
  if (panelOpen) {
    return {
      width: Math.max(base.width, 280) + PANEL_EXTRA_WIDTH,
      height: Math.max(base.height, 600),
    };
  }
  return { width: base.width, height: base.height };
}

function setLockedBounds(win, x, y, width, height) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  const iw = Math.round(width);
  const ih = Math.round(height);
  // Locking min/max size alongside explicit setBounds completely prevents
  // Electron's Windows fractional-DPI (125%/150%/175%) window growth feedback loop.
  win.setMinimumSize(iw, ih);
  win.setMaximumSize(iw, ih);
  win.setBounds({ x: ix, y: iy, width: iw, height: ih }, false);
}

function positionBottomRight(win) {
  const { workArea } = screen.getPrimaryDisplay();
  const { width, height } = getTargetWindowSize();
  const x = Math.round(workArea.x + workArea.width - width - 20);
  const y = Math.round(workArea.y + workArea.height - height - 8);
  setLockedBounds(win, x, y, width, height);
  panelShiftedLeft = 0;
}

function applyPanelBounds(nextOpen) {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (nextOpen === panelOpen) return;
  const oldBounds = mainWin.getBounds();
  const display = screen.getDisplayMatching(oldBounds);
  const wa = display.workArea;

  panelOpen = nextOpen;
  const { width, height } = getTargetWindowSize();
  // Anchor bottom-right corner when expanding/shrinking panel so tiny corner widgets never jump off-screen
  let nextX = oldBounds.x + oldBounds.width - width;
  let nextY = oldBounds.y + oldBounds.height - height;
  nextX = Math.min(Math.max(wa.x, nextX), wa.x + wa.width - width);
  nextY = Math.min(Math.max(wa.y, nextY), wa.y + wa.height - height);
  panelShiftedLeft = 0;

  setLockedBounds(mainWin, nextX, nextY, width, height);
}

function resizeAnchored(win) {
  if (!win || win.isDestroyed()) return;
  const oldBounds = win.getBounds();
  const { width, height } = getTargetWindowSize();
  const display = screen.getDisplayMatching(oldBounds);
  const wa = display.workArea;

  // Keep bottom-center anchored smoothly and clamped strictly inside workArea
  let nextX = Math.round(oldBounds.x + (oldBounds.width - width) * 0.5);
  let nextY = Math.round(oldBounds.y + (oldBounds.height - height));
  nextX = Math.min(Math.max(wa.x, nextX), wa.x + wa.width - width);
  nextY = Math.min(Math.max(wa.y, nextY), wa.y + wa.height - height);
  setLockedBounds(win, nextX, nextY, width, height);
}

function applySizePreset(preset) {
  const table = getCurrentSizeTable();
  if (!table[preset]) return;
  sizePreset = preset;
  resizeAnchored(mainWin);
}

function applyFramingPreset(framing) {
  const skinTable = SKIN_FRAMING_SIZE_PRESETS[activeSkinId] || SKIN_FRAMING_SIZE_PRESETS.default;
  if (!skinTable[framing] || framing === framingPreset) return;
  framingPreset = framing;
  resizeAnchored(mainWin);
  buildTrayMenu();
}

function applySkinId(skinId) {
  const normalized = SKIN_FRAMING_SIZE_PRESETS[skinId] ? skinId : 'default';
  if (normalized === activeSkinId) return;
  activeSkinId = normalized;
  resizeAnchored(mainWin);
  buildTrayMenu();
}

function buildTrayMenu() {
  if (!tray) return;
  if (trayMenuOpen) {
    trayMenuRebuildPending = true;
    return;
  }
  const menu = Menu.buildFromTemplate([
    {
      label: 'Charter Studio',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: '显示 / 隐藏挂件',
      click: () => {
        if (!mainWin) return;
        if (mainWin.isVisible()) mainWin.hide();
        else showMainWindowInactive();
      },
    },
    {
      label: '展开 / 收起侧边控制台 (H)',
      click: () => mainWin?.webContents.send('widget:tray-action', 'toggle-ui'),
    },
    {
      label: '切换摄像头面捕',
      click: () => mainWin?.webContents.send('widget:tray-action', 'toggle-webcam'),
    },
    {
      label: '回正基准面 (C)',
      click: () => mainWin?.webContents.send('widget:tray-action', 'calibrate'),
    },
    { type: 'separator' },
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (item) => {
        setAlwaysOnTopEnabled(item.checked);
      },
    },
    ...(process.platform === 'win32' && elevationState === 'elevated'
      ? [
          {
            label: '✓ 当前为管理员权限',
            enabled: false,
          },
        ]
      : []),
    ...(process.platform === 'win32' && elevationState === 'standard'
      ? [
          {
            label: '以管理员身份重启（适配高权限窗口）',
            click: () => relaunchAsAdmin(),
          },
        ]
      : []),
    {
      label: '挂件尺寸',
      submenu: (() => {
        const t = getCurrentSizeTable();
        return [
          {
            label: `小号 (${t.sm.width}×${t.sm.height} · ~${t.sm.pct})`,
            type: 'radio',
            checked: sizePreset === 'sm',
            click: () => {
              applySizePreset('sm');
              buildTrayMenu();
            },
          },
          {
            label: `中号 (${t.md.width}×${t.md.height} · ~${t.md.pct})`,
            type: 'radio',
            checked: sizePreset === 'md',
            click: () => {
              applySizePreset('md');
              buildTrayMenu();
            },
          },
          {
            label: `大号 (${t.lg.width}×${t.lg.height} · ~${t.lg.pct})`,
            type: 'radio',
            checked: sizePreset === 'lg',
            click: () => {
              applySizePreset('lg');
              buildTrayMenu();
            },
          },
        ];
      })(),
    },
    {
      label: '重置位置到右下角',
      click: () => {
        if (mainWin) {
          positionBottomRight(mainWin);
          if (!mainWin.isVisible()) showMainWindowInactive();
          else assertAlwaysOnTop({ allowWhenFocused: true });
        }
      },
    },
    { type: 'separator' },
    {
      label: '退出挂件',
      click: () => app.quit(),
    },
  ]);
  activeTrayMenu = menu;
  menu.on('menu-will-show', () => {
    if (menu !== activeTrayMenu) return;
    trayMenuOpen = true;
    clearTrayMenuSafetyTimer();
    trayMenuSafetyTimer = setTimeout(() => {
      if (tray && typeof tray.closeContextMenu === 'function') {
        try {
          tray.closeContextMenu();
        } catch {
          // ignore if menu is already closed
        }
      }
      markTrayMenuClosed();
    }, TRAY_MENU_SAFETY_MS);
  });
  menu.on('menu-will-close', () => {
    if (menu !== activeTrayMenu) return;
    markTrayMenuClosed();
  });
  tray.setContextMenu(menu);
}

function createTray() {
  let icon = nativeImage.createEmpty();
  if (fs.existsSync(TRAY_ICON_PATH)) {
    icon = nativeImage.createFromPath(TRAY_ICON_PATH).resize({ width: 32, height: 32 });
  }
  tray = new Tray(icon);
  tray.setToolTip('Charter Studio');
  tray.on('click', () => {
    markTrayMenuClosed();
    if (!mainWin) return;
    if (mainWin.isVisible()) mainWin.focus();
    else mainWin.show();
  });
  buildTrayMenu();
}

async function createWindow({
  preferredPort = DEFAULT_PORT,
  defaultPortRetries = 0,
  requirePreferredPort = false,
} = {}) {
  let targetUrl = 'http://localhost:5173/?widget=1';
  if (!IS_DEV) {
    if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
      throw new Error('web/dist 尚未构建，请先运行 npm --prefix web run build');
    }
    const started = await startStaticServer({
      preferredPort,
      defaultPortRetries,
      requirePreferredPort,
    });
    staticServer = started.server;
    staticServerPort = started.port;
    targetUrl = `http://127.0.0.1:${started.port}/?widget=1`;
  }

  // Auto-grant local webcam permission for MediaPipe face tracking
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => {
    if (permission === 'media' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(origin)) {
      return true;
    }
    return false;
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    const url = wc?.getURL() || '';
    if (permission === 'media' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url)) {
      callback(true);
      return;
    }
    callback(false);
  });

  const { width, height } = getTargetWindowSize();
  mainWin = new BrowserWindow({
    width,
    height,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  positionBottomRight(mainWin);
  setAlwaysOnTopEnabled(alwaysOnTop);
  mainWin.setIgnoreMouseEvents(true, { forward: true });

  mainWin.on('focus', () => {
    markTrayMenuClosed();
  });
  mainWin.on('blur', () => {
    scheduleTopmostReassert([80, 320]);
  });
  mainWin.on('show', () => {
    assertAlwaysOnTop({ allowWhenFocused: true });
  });
  mainWin.on('restore', () => {
    assertAlwaysOnTop({ allowWhenFocused: true });
  });
  attachDisplayTopmostListeners();

  mainWin.once('ready-to-show', () => {
    showMainWindowInactive();
  });

  await mainWin.loadURL(targetUrl);
  createTray();
  detectElevation();
}

ipcMain.on('widget:set-ignore-mouse', (_event, ignore) => {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (dragging && ignore) return;
  mainWin.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
});

ipcMain.on('widget:drag-start', () => {
  if (!mainWin || mainWin.isDestroyed()) return;
  dragging = true;
  dragStartCursor = screen.getCursorScreenPoint();
  dragStartWinPos = mainWin.getPosition();
  mainWin.setIgnoreMouseEvents(false);
});

ipcMain.on('widget:drag-move', () => {
  if (!dragging || !mainWin || mainWin.isDestroyed()) return;
  const cur = screen.getCursorScreenPoint();
  const nextX = dragStartWinPos[0] + (cur.x - dragStartCursor.x);
  const nextY = dragStartWinPos[1] + (cur.y - dragStartCursor.y);
  const { width, height } = getTargetWindowSize();
  // Always use setBounds with explicit locked width/height instead of setPosition,
  // avoiding Windows 125%/150%/175% DPI feedback growth on frameless windows!
  mainWin.setBounds(
    { x: Math.round(nextX), y: Math.round(nextY), width, height },
    false
  );
});

ipcMain.on('widget:drag-end', () => {
  dragging = false;
  if (globalCursorEnabled) emitGlobalCursor(true);
  assertAlwaysOnTop({ allowWhenFocused: true });
});

ipcMain.on('widget:set-global-cursor-tracking', (_event, enabled) => {
  setGlobalCursorTracking(enabled);
});

ipcMain.on('widget:set-panel-open', (_event, open) => {
  applyPanelBounds(Boolean(open));
});

ipcMain.handle('widget:get-state', () => ({
  alwaysOnTop,
  sizePreset,
}));

ipcMain.handle('widget:set-always-on-top', (_event, flag) => {
  return setAlwaysOnTopEnabled(flag);
});

ipcMain.handle('widget:set-size-preset', (_event, preset) => {
  applySizePreset(preset);
  buildTrayMenu();
});

ipcMain.on('widget:set-framing-preset', (_event, framing) => {
  applyFramingPreset(String(framing));
});

ipcMain.on('widget:set-skin-id', (_event, skinId) => {
  applySkinId(String(skinId));
});

ipcMain.on('widget:reset-position', () => {
  if (mainWin && !mainWin.isDestroyed()) {
    positionBottomRight(mainWin);
  }
});

ipcMain.on('widget:quit', () => {
  app.quit();
});

ipcMain.on('widget:popup-context-menu', (event, payload) => {
  if (!mainWin || mainWin.isDestroyed()) return;
  const sendAction = (type, value) => {
    if (!mainWin || mainWin.isDestroyed()) return;
    mainWin.webContents.send('widget:menu-action', { type, value });
  };

  const p = payload || {};
  const template = [
    {
      label: '驱动模式',
      submenu: [
        {
          label: '摄像头面捕',
          type: 'radio',
          checked: p.trackingMode === 'webcam',
          click: () => sendAction('mode', 'webcam'),
        },
        {
          label: '鼠标跟随',
          type: 'radio',
          checked: p.trackingMode === 'mouse',
          click: () => sendAction('mode', 'mouse'),
        },
        {
          label: '手动滑块',
          type: 'radio',
          checked: p.trackingMode === 'manual',
          click: () => sendAction('mode', 'manual'),
        },
      ],
    },
  ];

  if (p.trackingMode === 'webcam') {
    template.push(
      {
        label: '回正基准面 (C)',
        click: () => sendAction('calibrate'),
      },
      {
        label: '显示摄像头小窗',
        type: 'checkbox',
        checked: !p.hudHidden,
        click: () => sendAction('toggle-hud'),
      }
    );
  }

  if (Array.isArray(p.expressions) && p.expressions.length > 0) {
    template.push({
      label: '快捷表情',
      submenu: [
        ...p.expressions.map((item) => ({
          label: `${item.name} (${item.hotkey})`,
          click: () => sendAction('expression', item.id),
        })),
        { type: 'separator' },
        {
          label: '复位姿态 (R)',
          click: () => sendAction('reset'),
        },
      ],
    });
  }

  const activeTailMode = p.tailMode || 'idle';
  const curTipCurl = typeof p.tailTipCurl === 'number' ? p.tailTipCurl : 1;
  template.push({
    label: '猫尾动态',
    submenu: [
      {
        label: '慵懒待机（微晃）',
        type: 'radio',
        checked: activeTailMode === 'idle',
        click: () => sendAction('tail-mode', 'idle'),
      },
      {
        label: '纯手动定格',
        type: 'radio',
        checked: activeTailMode === 'manual',
        click: () => sendAction('tail-mode', 'manual'),
      },
      {
        label: '愉悦轻摇',
        type: 'radio',
        checked: activeTailMode === 'happy',
        click: () => sendAction('tail-mode', 'happy'),
      },
      {
        label: '不耐烦快甩',
        type: 'radio',
        checked: activeTailMode === 'impatient',
        click: () => sendAction('tail-mode', 'impatient'),
      },
      { type: 'separator' },
      {
        label: '尾尖自然卷起（默认）',
        type: 'radio',
        checked: curTipCurl >= 0.5,
        click: () => sendAction('tail-curl', 1),
      },
      {
        label: '尾尖舒展下垂',
        type: 'radio',
        checked: curTipCurl < 0.5,
        click: () => sendAction('tail-curl', 0),
      },
      { type: 'separator' },
      {
        label: '不耐烦轻甩一下',
        click: () => sendAction('tail-flick'),
      },
    ],
  });

  if (Array.isArray(p.cameraPresets) && p.cameraPresets.length > 0) {
    template.push({
      label: '展示比例',
      submenu: p.cameraPresets.map((cam) => ({
        label: cam.name,
        type: 'radio',
        checked: Boolean(cam.active),
        click: () => sendAction('camera', { zoom: cam.zoom, offsetY: cam.offsetY }),
      })),
    });
  }

  const wardrobeItems = [];
  if (Array.isArray(p.skins) && p.skins.length > 1) {
    wardrobeItems.push({
      label: '角色形态',
      submenu: p.skins.map((s) => ({
        label: s.name,
        type: 'radio',
        checked: Boolean(s.active),
        click: () => sendAction('skin', s.id),
      })),
    });
  }
  if (Array.isArray(p.outfits) && p.outfits.length > 1) {
    wardrobeItems.push({
      label: '服装切换',
      submenu: p.outfits.map((o) => ({
        label: o.name,
        type: 'radio',
        checked: Boolean(o.active),
        click: () => sendAction('outfit', o.id),
      })),
    });
  }
  if (Array.isArray(p.accessories) && p.accessories.length > 0) {
    if (wardrobeItems.length > 0) wardrobeItems.push({ type: 'separator' });
    for (const acc of p.accessories) {
      wardrobeItems.push({
        label: acc.name,
        type: 'checkbox',
        checked: Boolean(acc.visible),
        click: () => sendAction('accessory', { id: acc.id, visible: !acc.visible }),
      });
    }
  }
  if (Array.isArray(p.overlays) && p.overlays.length > 0) {
    if (wardrobeItems.length > 0) wardrobeItems.push({ type: 'separator' });
    for (const ov of p.overlays) {
      wardrobeItems.push({
        label: ov.name,
        type: 'checkbox',
        checked: Boolean(ov.visible),
        click: () => sendAction('overlay', { id: ov.id, visible: !ov.visible }),
      });
    }
  }
  if (wardrobeItems.length > 0) {
    template.push({ label: '形态与装扮', submenu: wardrobeItems });
  }

  template.push(
    {
      label: '自然动态',
      submenu: [
        {
          label: '自然呼吸',
          type: 'checkbox',
          checked: Boolean(p.autoBreath),
          click: () => sendAction('switch', { key: 'autoBreath', value: !p.autoBreath }),
        },
        {
          label: '自动眨眼',
          type: 'checkbox',
          checked: Boolean(p.autoBlink),
          click: () => sendAction('switch', { key: 'autoBlink', value: !p.autoBlink }),
        },
        {
          label: '物理效果',
          type: 'checkbox',
          checked: Boolean(p.physicsEnabled),
          click: () => sendAction('switch', { key: 'physicsEnabled', value: !p.physicsEnabled }),
        },
      ],
    },
    { type: 'separator' },
    {
      label: '挂件尺寸',
      submenu: (() => {
        const t = getCurrentSizeTable();
        return [
          {
            label: `小号 (~${t.sm.pct})`,
            type: 'radio',
            checked: sizePreset === 'sm',
            click: () => {
              applySizePreset('sm');
              buildTrayMenu();
            },
          },
          {
            label: `中号 (~${t.md.pct})`,
            type: 'radio',
            checked: sizePreset === 'md',
            click: () => {
              applySizePreset('md');
              buildTrayMenu();
            },
          },
          {
            label: `大号 (~${t.lg.pct})`,
            type: 'radio',
            checked: sizePreset === 'lg',
            click: () => {
              applySizePreset('lg');
              buildTrayMenu();
            },
          },
        ];
      })(),
    },
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (item) => {
        setAlwaysOnTopEnabled(item.checked);
      },
    },
    ...(process.platform === 'win32' && elevationState === 'standard'
      ? [
          {
            label: '以管理员身份重启（适配高权限窗口）',
            click: () => relaunchAsAdmin(),
          },
        ]
      : []),
    {
      label: '重置位置到右下角',
      click: () => positionBottomRight(mainWin),
    },
    {
      label: p.uiHidden ? '显示侧边控制台 (H)' : '隐藏侧边控制台 (H)',
      click: () => sendAction('toggle-ui'),
    },
    { type: 'separator' },
    {
      label: '退出挂件',
      click: () => app.quit(),
    }
  );

  const menu = Menu.buildFromTemplate(template);
  contextMenuOpen = true;
  menu.popup({
    window: BrowserWindow.fromWebContents(event.sender) || mainWin,
    callback: () => {
      contextMenuOpen = false;
      scheduleTopmostReassert([80]);
    },
  });
});

function attachAppLifecycleHandlers() {
  app.on('second-instance', () => {
    if (mainWin && !mainWin.isDestroyed()) {
      if (!mainWin.isVisible()) mainWin.show();
      mainWin.focus();
    }
  });

  app.on('before-quit', () => {
    cleanupRuntime();
  });

  app.on('window-all-closed', () => {
    cleanupRuntime();
    app.quit();
  });
}

if (IS_REPLACEMENT) {
  app.on('before-quit', () => {
    cleanupRuntime();
  });

  app.whenReady().then(async () => {
    let prepared = false;
    try {
      if (!IS_DEV && !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
        cleanupRuntime();
        app.quit();
        return;
      }
      prepared = await postParentHandoff(REPLACE_PORT, REPLACE_TOKEN, '/prepare');
      if (!prepared) {
        cleanupRuntime();
        app.quit();
        return;
      }
      const locked = await acquireSingleInstanceLockWithRetry();
      if (!locked) {
        await postParentHandoff(REPLACE_PORT, REPLACE_TOKEN, '/rollback');
        cleanupRuntime();
        app.quit();
        return;
      }
      attachAppLifecycleHandlers();
      await createWindow({
        preferredPort: REPLACE_ORIGIN_PORT > 0 ? REPLACE_ORIGIN_PORT : DEFAULT_PORT,
        defaultPortRetries: 30,
        requirePreferredPort: REPLACE_ORIGIN_PORT > 0,
      });
      await postParentHandoff(REPLACE_PORT, REPLACE_TOKEN, '/commit');
    } catch {
      cleanupRuntime();
      app.releaseSingleInstanceLock();
      if (prepared) {
        await postParentHandoff(REPLACE_PORT, REPLACE_TOKEN, '/rollback');
      }
      app.quit();
    }
  });
} else {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    attachAppLifecycleHandlers();
    app.whenReady().then(() => {
      void createWindow();
    });
  }
}
