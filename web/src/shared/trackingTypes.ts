import type { AvatarStageController } from './types';

/**
 * Charter Studio Stage 2 Webcam Face-Tracking Shared Contract
 *
 * SINGLE SOURCE OF TRUTH between:
 *   - web/src/main.ts      (Antigravity: lifecycle, Porcelain Atelier webcam HUD)
 *   - web/src/tracking/    (Codex Task 3: MediaPipe FaceLandmarker + One-Euro Filter)
 */

export type WebcamTrackerStatus = 'idle' | 'loading' | 'running' | 'error';

export interface WebcamTrackerSettings {
  /** Mirror left/right like looking in a mirror (default: true for front webcams) */
  mirrored: boolean;
  /** One-Euro smoothing strength 0..1 (higher = smoother, lower = snappier; default: 0.42) */
  smoothing: number;
  /** Head pose sensitivity multiplier (default: 1.0) */
  headGain: number;
  /** Facial expression sensitivity multiplier (default: 1.0) */
  expressionGain: number;
  /** Draw minimalist landmark wireframe overlay on preview canvas (default: true) */
  showOverlay: boolean;
  /** Privacy mode: mask raw camera feed and show wireframe-only preview (default: false) */
  privacyMode: boolean;
}

export const DEFAULT_WEBCAM_SETTINGS: WebcamTrackerSettings = {
  mirrored: true,
  smoothing: 0.42,
  headGain: 1.0,
  expressionGain: 1.0,
  showOverlay: true,
  privacyMode: false,
};

export interface WebcamTrackerTelemetry {
  status: WebcamTrackerStatus;
  fps: number;
  faceDetected: boolean;
  calibrated: boolean;
  delegate: 'GPU' | 'CPU' | null;
  errorMessage?: string;
}

export interface WebcamTrackerCallbacks {
  onTelemetry?: (telemetry: WebcamTrackerTelemetry) => void;
}

export interface WebcamTracker {
  /** Request local camera permission, load local MediaPipe FaceLandmarker, and start tracking loop */
  start(videoEl: HTMLVideoElement, overlayCanvas?: HTMLCanvasElement | null): Promise<void>;
  /** Stop tracking loop and release camera MediaStream tracks */
  stop(): void;
  /** Capture current neutral face pose/jaw as baseline (0, 0, 0) */
  calibrate(): void;
  /** Clear manual calibration back to raw default */
  resetCalibration(): void;
  /** Update tracker settings live */
  setSettings(partial: Partial<WebcamTrackerSettings>): void;
  getSettings(): WebcamTrackerSettings;
  getTelemetry(): WebcamTrackerTelemetry;
  /** Release camera stream & close MediaPipe landmarker */
  destroy(): void;
}

export interface ExternalTrackingModule {
  createWebcamTracker?: (
    controller: AvatarStageController,
    callbacks?: WebcamTrackerCallbacks,
  ) => WebcamTracker;
}
