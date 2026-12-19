import type { FaceLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { AvatarStageController } from '../shared/types';
import {
  DEFAULT_WEBCAM_SETTINGS,
  type WebcamTracker,
  type WebcamTrackerCallbacks,
  type WebcamTrackerSettings,
  type WebcamTrackerStatus,
  type WebcamTrackerTelemetry,
} from '../shared/trackingTypes.ts';
import { mapBlendshapes, readFace, type FacePose } from './blendshapeMapper.ts';
import { OneEuroFilter } from './OneEuroFilter.ts';
import { drawOverlay, faceContours } from './overlay.ts';

const TELEMETRY_INTERVAL_MS = 200;

// main.ts eagerly discovers the factory. Load vision code only when the camera is used.
async function loadLandmarker() {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  const contours = faceContours(FaceLandmarker);
  const create = async (delegate: 'GPU' | 'CPU') => {
    const landmarker = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/mediapipe/face_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    return { landmarker, delegate, contours };
  };
  try {
    return await create('GPU');
  } catch {
    return create('CPU');
  }
}

type LocalModel = Awaited<ReturnType<typeof loadLandmarker>>;

// Each start owns its stream, video callbacks and raw samples, including during loading.
interface Capture {
  video: HTMLVideoElement;
  visibility: string;
  ctx: CanvasRenderingContext2D | null;
  onEnded: () => void;
  stream?: MediaStream;
  frame?: number;
  center?: FacePose;
  pose?: FacePose;
  points?: NormalizedLandmark[];
}

function cameraError(error: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '摄像头权限被拒绝，请在浏览器中允许本页面使用摄像头后重试。';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '未检测到可用的摄像头设备，请检查连接后重试。';
    case 'NotReadableError':
    case 'AbortError':
      return '摄像头可能被其他程序占用，请关闭占用摄像头的程序后重试。';
    default:
      return '无法启动摄像头，请检查设备连接和浏览器权限后重试。';
  }
}

export class FaceTracker implements WebcamTracker {
  private readonly controller: AvatarStageController;
  private readonly callbacks: WebcamTrackerCallbacks;
  private readonly filter = new OneEuroFilter();
  private settings = { ...DEFAULT_WEBCAM_SETTINGS };
  private telemetry: WebcamTrackerTelemetry = {
    status: 'idle', fps: 0, faceDetected: false, calibrated: false, delegate: null,
  };
  private calibration?: FacePose;
  private capture?: Capture;
  private model?: LocalModel;
  private loading?: Promise<void>;
  private destroyed = false;

  constructor(controller: AvatarStageController, callbacks: WebcamTrackerCallbacks = {}) {
    this.controller = controller;
    this.callbacks = callbacks;
  }

  getSettings(): WebcamTrackerSettings {
    return { ...this.settings };
  }

  getTelemetry(): WebcamTrackerTelemetry {
    return { ...this.telemetry };
  }

  setSettings(partial: Partial<WebcamTrackerSettings>): void {
    const next = { ...this.settings, ...partial };
    for (const key of ['smoothing', 'headGain', 'expressionGain'] as const) {
      if (!Number.isFinite(next[key])) next[key] = this.settings[key];
    }
    next.smoothing = Math.min(1, Math.max(0, next.smoothing));
    if (next.mirrored !== this.settings.mirrored) this.filter.reset();
    this.settings = next;
    if (this.capture) this.syncPreview(this.capture);
  }

  calibrate(): void {
    if (!this.capture?.pose) return;
    const pose = this.capture.pose;
    const prev = this.calibration ?? this.capture.center;
    // Capture relaxed open-eye baseline too (protects against blinking right on click!)
    const eyesOpenL = (pose.blinkL ?? 0) < 0.45;
    const eyesOpenR = (pose.blinkR ?? 0) < 0.45;
    this.calibration = {
      ...pose,
      blinkL: eyesOpenL ? pose.blinkL : prev?.blinkL,
      blinkR: eyesOpenR ? pose.blinkR : prev?.blinkR,
      earL: eyesOpenL && pose.earL !== undefined && pose.earL > 0.08 ? pose.earL : prev?.earL,
      earR: eyesOpenR && pose.earR !== undefined && pose.earR > 0.08 ? pose.earR : prev?.earR,
    };
    this.filter.reset();
    this.notify();
  }

  resetCalibration(): void {
    this.calibration = undefined;
    this.filter.reset();
    this.notify();
  }

  private notify(): void {
    this.telemetry.calibrated = Boolean(this.calibration);
    this.callbacks.onTelemetry?.(this.getTelemetry());
  }

  private setStatus(status: WebcamTrackerStatus, errorMessage?: string): void {
    this.telemetry = {
      status, fps: 0, faceDetected: false, calibrated: Boolean(this.calibration),
      delegate: status === 'running' ? this.model?.delegate ?? null : null,
      errorMessage,
    };
    this.notify();
  }

  private syncPreview(capture: Capture): void {
    const { ctx, video, visibility, points } = capture;
    // Hide the source immediately, even before frame one or without a usable canvas.
    video.style.visibility = this.settings.privacyMode ? 'hidden' : visibility;
    if (ctx) drawOverlay(ctx, video, this.settings, this.model?.contours, points);
  }

  private async initializeModel(): Promise<void> {
    try {
      const model = await loadLandmarker();
      if (this.destroyed) model.landmarker.close();
      else this.model = model;
    } finally {
      this.loading = undefined;
    }
  }

  async start(video: HTMLVideoElement, overlay?: HTMLCanvasElement | null): Promise<void> {
    if (this.destroyed) return;
    this.releaseCapture();
    const capture: Capture = {
      video,
      visibility: video.style.visibility,
      ctx: overlay?.getContext('2d') ?? null,
      onEnded: () => this.fail(capture, '摄像头连接已中断，请检查设备和权限后重试。'),
    };
    this.capture = capture;
    this.syncPreview(capture);
    this.setStatus('loading');
    if (this.capture !== capture) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.fail(capture, '浏览器无法访问摄像头，请使用支持摄像头的浏览器，通过 HTTPS 或 localhost 打开页面。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 30 } },
        audio: false,
      });
      // A permission dialog can outlive a stop or a newer start on the same video.
      if (this.capture !== capture) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      capture.stream = stream;
      const tracks = stream.getTracks();
      if (!tracks.length || tracks.some(track => track.readyState === 'ended')) {
        capture.onEnded();
        return;
      }
      for (const track of tracks) track.addEventListener('ended', capture.onEnded);
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      this.fail(capture, cameraError(error));
      return;
    }
    if (this.capture !== capture) return;

    try {
      if (!this.model) await (this.loading ??= this.initializeModel());
    } catch {
      this.fail(capture, '本地面捕模型初始化失败，请检查 /mediapipe/wasm 和 /mediapipe/face_landmarker.task 后重试。');
      return;
    }
    if (this.capture !== capture || !this.model) return;
    this.setStatus('running');
    if (this.capture === capture) this.run(capture, this.model);
  }

  private run(capture: Capture, model: LocalModel): void {
    const { video } = capture;
    let lastVideoTime = -1;
    let windowStart = performance.now();
    let frames = 0;
    const tick = () => {
      if (this.capture !== capture) return;
      const now = performance.now();
      if (video.readyState >= 2 && video.videoWidth > 0 && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        try {
          const result = model.landmarker.detectForVideo(video, now);
          if (this.capture !== capture) return;
          frames++;
          this.applyFrame(capture, result, now);
        } catch {
          if (this.capture !== capture) return;
          this.model = undefined;
          this.fail(capture, '本地面捕处理失败，请重新启动摄像头面捕。');
          model.landmarker.close();
          return;
        }
      }
      // setParams and telemetry callbacks can synchronously switch back to manual mode.
      if (this.capture !== capture) return;
      const elapsed = now - windowStart;
      if (elapsed >= TELEMETRY_INTERVAL_MS) {
        this.telemetry.fps = Math.round(frames * 1000 / elapsed);
        if (frames === 0 && capture.pose) this.clearFace(capture);
        frames = 0;
        windowStart = now;
        this.notify();
      }
      if (this.capture === capture) capture.frame = requestAnimationFrame(tick);
    };
    capture.frame = requestAnimationFrame(tick);
  }

  private applyFrame(capture: Capture, result: FaceLandmarkerResult, now: number): void {
    const aspect = capture.video.videoWidth > 0 ? capture.video.videoHeight / capture.video.videoWidth : 0.75;
    const sample = readFace(result, aspect);
    if (!sample) {
      this.clearFace(capture);
      return;
    }
    this.telemetry.faceDetected = true;
    capture.pose = sample.pose;
    capture.center ??= {
      yaw: 0,
      pitch: 0,
      roll: 0,
      jawOpen: 0,
      noseX: sample.pose.noseX,
      templeSpan: sample.pose.templeSpan,
      templeY: sample.pose.templeY,
      blinkL: sample.pose.blinkL !== undefined && sample.pose.blinkL < 0.42 ? sample.pose.blinkL : undefined,
      blinkR: sample.pose.blinkR !== undefined && sample.pose.blinkR < 0.42 ? sample.pose.blinkR : undefined,
      earL: sample.pose.earL !== undefined && sample.pose.earL > 0.08 ? sample.pose.earL : undefined,
      earR: sample.pose.earR !== undefined && sample.pose.earR > 0.08 ? sample.pose.earR : undefined,
      browDown: sample.pose.browDown,
      browInnerUp: sample.pose.browInnerUp,
      browOuterUp: sample.pose.browOuterUp,
      mouthFrown: sample.pose.mouthFrown,
      mouthPucker: sample.pose.mouthPucker,
    };
    // A partially visible face can acquire both temples after the first frame.
    const baseline = this.calibration ?? capture.center;
    if (sample.pose.templeSpan && !baseline.templeSpan) {
      baseline.templeSpan = sample.pose.templeSpan;
      baseline.templeY = sample.pose.templeY;
      baseline.noseX = sample.pose.noseX;
    }
    // Before manual calibration, gently self-heal open-eye baseline if initial frame caught a blink
    if (!this.calibration && capture.center) {
      if (
        sample.pose.earL !== undefined &&
        sample.pose.earL > 0.08 &&
        (sample.pose.blinkL ?? 0) < 0.42 &&
        (capture.center.earL === undefined || sample.pose.earL > capture.center.earL)
      ) {
        capture.center.earL =
          capture.center.earL === undefined
            ? sample.pose.earL
            : capture.center.earL + (sample.pose.earL - capture.center.earL) * 0.15;
        capture.center.blinkL = sample.pose.blinkL;
      }
      if (
        sample.pose.earR !== undefined &&
        sample.pose.earR > 0.08 &&
        (sample.pose.blinkR ?? 0) < 0.42 &&
        (capture.center.earR === undefined || sample.pose.earR > capture.center.earR)
      ) {
        capture.center.earR =
          capture.center.earR === undefined
            ? sample.pose.earR
            : capture.center.earR + (sample.pose.earR - capture.center.earR) * 0.15;
        capture.center.blinkR = sample.pose.blinkR;
      }
    }
    capture.points = result.faceLandmarks[0];
    if (capture.ctx && (this.settings.showOverlay || this.settings.privacyMode)) {
      drawOverlay(capture.ctx, capture.video, this.settings, this.model?.contours, capture.points);
    }
    const mapped = mapBlendshapes(sample, baseline, this.settings);
    const params = this.filter.filter(mapped, now, this.settings.smoothing);
    if (this.capture === capture && this.telemetry.status === 'running') {
      this.controller.setParams(params);
    }
  }

  private clearFace(capture: Capture): void {
    this.telemetry.faceDetected = false;
    capture.pose = undefined;
    capture.points = undefined;
    this.filter.reset();
    if (capture.ctx && (this.settings.showOverlay || this.settings.privacyMode)) {
      drawOverlay(capture.ctx, capture.video, this.settings);
    }
  }

  private releaseCapture(): void {
    const capture = this.capture;
    this.capture = undefined;
    this.filter.reset();
    if (!capture) return;
    const { frame, stream, video, ctx } = capture;
    if (frame !== undefined) cancelAnimationFrame(frame);
    for (const track of stream?.getTracks() ?? []) {
      track.removeEventListener('ended', capture.onEnded);
      track.stop();
    }
    video.pause();
    video.srcObject = null;
    video.style.visibility = capture.visibility;
    if (ctx) ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  private fail(capture: Capture, message: string): void {
    if (this.capture !== capture) return;
    this.releaseCapture();
    this.setStatus('error', message);
  }

  stop(): void {
    this.releaseCapture();
    this.setStatus('idle');
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.calibration = undefined;
    this.stop();
    this.model?.landmarker.close();
    this.model = undefined;
  }
}
