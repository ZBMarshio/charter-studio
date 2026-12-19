export type WidgetSizePreset = 'sm' | 'md' | 'lg';
export type WidgetFramingPreset = 'full' | 'half' | 'face';

export interface DesktopWidgetState {
  alwaysOnTop: boolean;
  sizePreset: WidgetSizePreset;
}

export interface DesktopContextMenuPayload {
  trackingMode: string;
  tailMode?: string;
  tailTipCurl?: number;
  uiHidden: boolean;
  hudHidden: boolean;
  autoBreath: boolean;
  autoBlink: boolean;
  physicsEnabled: boolean;
  expressions: Array<{ id: string; name: string; hotkey: string }>;
  cameraPresets: Array<{ id: string; name: string; zoom: number; offsetY: number; active: boolean }>;
  skins: Array<{ id: string; name: string; active: boolean }>;
  outfits: Array<{ id: string; name: string; active: boolean }>;
  accessories: Array<{ id: string; name: string; visible: boolean }>;
  overlays: Array<{ id: string; name: string; visible: boolean }>;
}

export interface DesktopMenuAction {
  type: string;
  value?: unknown;
}

export interface CharterDesktopBridge {
  readonly isDesktop: true;
  setIgnoreMouse(ignore: boolean): void;
  startDrag(): void;
  updateDrag(): void;
  endDrag(): void;
  setPanelOpen(open: boolean): void;
  getState(): Promise<DesktopWidgetState>;
  setAlwaysOnTop(flag: boolean): Promise<boolean>;
  setSizePreset(preset: WidgetSizePreset): Promise<void>;
  setFramingPreset(framing: WidgetFramingPreset): void;
  setSkinId(skinId: string): void;
  resetPosition(): void;
  quit(): void;
  popupContextMenu(payload: DesktopContextMenuPayload): void;
  onMenuAction(callback: (action: DesktopMenuAction) => void): () => void;
  onTrayAction(callback: (action: string) => void): () => void;
  setGlobalCursorTracking(enabled: boolean): void;
  onGlobalCursor(callback: (nx: number, ny: number, active: boolean) => void): () => void;
}

declare global {
  interface Window {
    charterDesktop?: CharterDesktopBridge;
  }
}
