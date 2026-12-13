import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { WebcamTrackerSettings } from '../shared/trackingTypes';

export function faceContours(model: typeof FaceLandmarker) {
  return {
    outline: model.FACE_LANDMARKS_FACE_OVAL,
    physicalLeft: model.FACE_LANDMARKS_LEFT_EYE,
    physicalRight: model.FACE_LANDMARKS_RIGHT_EYE,
    // The first two ten-edge arcs form the outer lip. Skip the inner rim.
    lips: model.FACE_LANDMARKS_LIPS.slice(0, 20),
  };
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  { mirrored, privacyMode, showOverlay }: WebcamTrackerSettings,
  contours?: ReturnType<typeof faceContours>,
  points?: NormalizedLandmark[],
): void {
  // The HUD applies object-fit: cover to both elements. Match the source aspect ratio.
  const canvas = ctx.canvas;
  if (video.videoWidth && video.videoHeight) {
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
  }
  const { width, height } = canvas;
  if (privacyMode) {
    ctx.fillStyle = '#1c2541';
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }
  if ((!showOverlay && !privacyMode) || !contours || !points) return;

  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.5, width / 250);
  const x = (point: NormalizedLandmark) => (mirrored ? 1 - point.x : point.x) * width;
  const stroke = (edges: typeof contours.outline, color: string) => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const { start, end } of edges) {
      const a = points[start], b = points[end];
      if (!a || !b) continue;
      ctx.moveTo(x(a), a.y * height);
      ctx.lineTo(x(b), b.y * height);
    }
    ctx.stroke();
  };
  stroke(contours.outline, '#6382d6');
  stroke(mirrored ? contours.physicalLeft : contours.physicalRight, '#e09f35');
  stroke(mirrored ? contours.physicalRight : contours.physicalLeft, '#3cb0e5');
  stroke(contours.lips, '#e57c8d');
}
