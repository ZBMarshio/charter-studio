const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('charterDesktop', {
  isDesktop: true,
  setIgnoreMouse(ignore) {
    ipcRenderer.send('widget:set-ignore-mouse', Boolean(ignore));
  },
  startDrag() {
    ipcRenderer.send('widget:drag-start');
  },
  updateDrag() {
    ipcRenderer.send('widget:drag-move');
  },
  endDrag() {
    ipcRenderer.send('widget:drag-end');
  },
  setPanelOpen(open) {
    ipcRenderer.send('widget:set-panel-open', Boolean(open));
  },
  getState() {
    return ipcRenderer.invoke('widget:get-state');
  },
  setAlwaysOnTop(flag) {
    return ipcRenderer.invoke('widget:set-always-on-top', Boolean(flag));
  },
  setSizePreset(preset) {
    return ipcRenderer.invoke('widget:set-size-preset', String(preset));
  },
  setFramingPreset(framing) {
    ipcRenderer.send('widget:set-framing-preset', String(framing));
  },
  setSkinId(skinId) {
    ipcRenderer.send('widget:set-skin-id', String(skinId));
  },
  resetPosition() {
    ipcRenderer.send('widget:reset-position');
  },
  quit() {
    ipcRenderer.send('widget:quit');
  },
  popupContextMenu(payload) {
    ipcRenderer.send('widget:popup-context-menu', payload);
  },
  onMenuAction(callback) {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('widget:menu-action', handler);
    return () => ipcRenderer.removeListener('widget:menu-action', handler);
  },
  onTrayAction(callback) {
    const handler = (_event, action) => callback(String(action));
    ipcRenderer.on('widget:tray-action', handler);
    return () => ipcRenderer.removeListener('widget:tray-action', handler);
  },
  setGlobalCursorTracking(enabled) {
    ipcRenderer.send('widget:set-global-cursor-tracking', Boolean(enabled));
  },
  onGlobalCursor(callback) {
    const handler = (_event, payload) => {
      if (payload && typeof payload.nx === 'number' && typeof payload.ny === 'number') {
        callback(payload.nx, payload.ny, payload.active !== false);
      }
    };
    ipcRenderer.on('widget:global-cursor', handler);
    return () => ipcRenderer.removeListener('widget:global-cursor', handler);
  },
});
