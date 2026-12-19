const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, session } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'web', 'dist');
const ASSETS_DIR = path.join(ROOT_DIR, 'assets');
const TRAY_ICON_PATH = path.join(ASSETS_DIR, 'charter_studio.png');

const IS_DEV = process.argv.includes('--dev');
const DEFAULT_PORT = 17321;
const PANEL_EXTRA_WIDTH = 352;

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

function startStaticServer() {
  return new Promise((resolve, reject) => {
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
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, port: addr.port });
        });
      } else {
        reject(err);
      }
    });

    server.listen(DEFAULT_PORT, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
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
        else mainWin.show();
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
        alwaysOnTop = item.checked;
        mainWin?.setAlwaysOnTop(alwaysOnTop, 'floating');
      },
    },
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
          mainWin.show();
          positionBottomRight(mainWin);
        }
      },
    },
    { type: 'separator' },
    {
      label: '退出挂件',
      click: () => app.quit(),
    },
  ]);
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
    if (!mainWin) return;
    if (mainWin.isVisible()) mainWin.focus();
    else mainWin.show();
  });
  buildTrayMenu();
}

async function createWindow() {
  let targetUrl = 'http://localhost:5173/?widget=1';
  if (!IS_DEV) {
    if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
      throw new Error('web/dist 尚未构建，请先运行 npm --prefix web run build');
    }
    const started = await startStaticServer();
    staticServer = started.server;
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
  mainWin.setAlwaysOnTop(true, 'floating');
  mainWin.setIgnoreMouseEvents(true, { forward: true });

  mainWin.once('ready-to-show', () => {
    mainWin?.show();
  });

  await mainWin.loadURL(targetUrl);
  createTray();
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
  alwaysOnTop = Boolean(flag);
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.setAlwaysOnTop(alwaysOnTop, 'floating');
  }
  buildTrayMenu();
  return alwaysOnTop;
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
        alwaysOnTop = item.checked;
        mainWin?.setAlwaysOnTop(alwaysOnTop, 'floating');
        buildTrayMenu();
      },
    },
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
  menu.popup({ window: BrowserWindow.fromWebContents(event.sender) || mainWin });
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin) {
      if (!mainWin.isVisible()) mainWin.show();
      mainWin.focus();
    }
  });

  app.whenReady().then(() => {
    void createWindow();
  });

  app.on('window-all-closed', () => {
    setGlobalCursorTracking(false);
    staticServer?.close();
    app.quit();
  });
}
