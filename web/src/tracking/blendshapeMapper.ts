import type { FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { AvatarParams } from '../shared/types';
import type { WebcamTrackerSettings } from '../shared/trackingTypes';

// Keep breathing and tail physics/curl under the stage's control.
export type TrackedParams = Omit<AvatarParams, 'breath' | 'tailSwing' | 'tailTipCurl'>;

export interface FacePose {
  yaw: number;
  pitch: number;
  roll: number;
  jawOpen: number;
  noseX: number;
  templeY?: number;
  templeSpan?: number;
  blinkL?: number;
  blinkR?: number;
  earL?: number;
  earR?: number;
  browDown?: number;
  browInnerUp?: number;
  browOuterUp?: number;
  mouthFrown?: number;
  mouthPucker?: number;
}

interface FaceSample {
  pose: FacePose;
  bs: Partial<Record<string, number>>;
}

const rad2deg = 180 / Math.PI;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface Point3D {
  x: number;
  y: number;
  z?: number;
}

/**
 * 3D Euclidean Eye Aspect Ratio (EAR) from MediaPipe 478 eye landmarks.
 * Using 3D distance hypot(dx, dy * aspect, dz) keeps eyelid aspect ratio invariant to
 * head roll and yaw/pitch geometric foreshortening, while staying immune to MediaPipe's
 * neural eyeBlink drift during prolonged gentle eye closure.
 */
function eyeAspectRatio3D(
  points: Point3D[] | undefined,
  c1Idx: number,
  c2Idx: number,
  pairs: readonly [number, number][],
  aspect: number,
): number | undefined {
  if (!points || points.length < 388) return undefined;
  const c1 = points[c1Idx];
  const c2 = points[c2Idx];
  if (!c1 || !c2) return undefined;
  const dx = c2.x - c1.x;
  const dy = (c2.y - c1.y) * aspect;
  const dz = (c2.z ?? 0) - (c1.z ?? 0);
  const width = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(width) || width < 0.012) return undefined;

  const midX = (c1.x + c2.x) * 0.5;
  const spanX = Math.abs(dx);
  let sumH = 0;
  for (const [uIdx, lIdx] of pairs) {
    const u = points[uIdx];
    const l = points[lIdx];
    if (!u || !l) return undefined;
    // Reject degenerate flat mocks where lid points sit outside/on a corner instead of between corners
    if (spanX > 0.005 && Math.abs(u.x - midX) >= spanX * 0.46) return undefined;
    sumH += Math.hypot(u.x - l.x, (u.y - l.y) * aspect, (u.z ?? 0) - (l.z ?? 0));
  }
  const ear = sumH / (pairs.length * width);
  return Number.isFinite(ear) ? ear : undefined;
}

const LEFT_EYE_PAIRS: readonly [number, number][] = [
  [386, 374],
  [385, 380],
  [387, 373],
];
const RIGHT_EYE_PAIRS: readonly [number, number][] = [
  [159, 145],
  [158, 153],
  [160, 144],
];

/** Read the unmirrored camera frame. The 4x4 matrix is column-major. */
export function readFace(result: FaceLandmarkerResult, videoAspect = 0.75): FaceSample | null {
  const points = result.faceLandmarks[0];
  const nosePt = points?.[1];
  const m = result.facialTransformationMatrixes[0]?.data;
  if (!nosePt || !Number.isFinite(nosePt.x) || !m || m.length < 16) return null;

  const r00 = m[0], r10 = m[1], r02 = m[8], r12 = m[9], r22 = m[10];
  const yaw = Math.atan2(r02, r22) * rad2deg;
  const pitch = Math.atan2(r12, Math.hypot(r02, r22)) * rad2deg;
  const roll = Math.atan2(-r10, r00) * rad2deg;
  if (!Number.isFinite(yaw + pitch + roll)) return null;

  // Use temple midpoint (landmarks 234 & 454, lying on the neck rotation axis) when available
  // so pure head yaw does not create false lateral bodySway via nose lever-arm displacement.
  const cheekR = points[234];
  const cheekL = points[454];
  const hasRealHeadSpan =
    cheekR &&
    cheekL &&
    Number.isFinite(cheekR.x) &&
    Number.isFinite(cheekL.x) &&
    Math.abs(cheekL.x - cheekR.x) > 0.06;
  const headAnchorX = hasRealHeadSpan ? (cheekL.x + cheekR.x) * 0.5 : nosePt.x;

  const aspect = Number.isFinite(videoAspect) && videoAspect > 0.2 ? videoAspect : 0.75;
  const earL = eyeAspectRatio3D(points, 362, 263, LEFT_EYE_PAIRS, aspect);
  const earR = eyeAspectRatio3D(points, 33, 133, RIGHT_EYE_PAIRS, aspect);

  const bs: FaceSample['bs'] = Object.create(null);
  for (const { categoryName, score } of result.faceBlendshapes[0]?.categories ?? []) {
    if (Number.isFinite(score)) bs[categoryName] = score;
  }
  const browDown = ((bs.browDownLeft ?? 0) + (bs.browDownRight ?? 0)) * 0.5;
  const browInnerUp = bs.browInnerUp ?? 0;
  const browOuterUp = ((bs.browOuterUpLeft ?? 0) + (bs.browOuterUpRight ?? 0)) * 0.5;
  const mouthFrown = ((bs.mouthFrownLeft ?? 0) + (bs.mouthFrownRight ?? 0)) * 0.5;
  const mouthPucker = bs.mouthPucker ?? 0;

  return {
    pose: {
      yaw,
      pitch,
      roll,
      noseX: headAnchorX,
      templeSpan: hasRealHeadSpan ? Math.abs(cheekL.x - cheekR.x) : undefined,
      templeY: hasRealHeadSpan && Number.isFinite(cheekL.y + cheekR.y)
        ? (cheekL.y + cheekR.y) * 0.5 * aspect : undefined,
      jawOpen: bs.jawOpen ?? 0,
      blinkL: bs.eyeBlinkLeft ?? 0,
      blinkR: bs.eyeBlinkRight ?? 0,
      earL,
      earR,
      browDown,
      browInnerUp,
      browOuterUp,
      mouthFrown,
      mouthPucker,
    },
    bs,
  };
}

function geometricEyeClose(
  ear: number | undefined,
  calEar: number | undefined,
  pitchDeg: number,
  absYawDeg: number,
  lookDown: number,
): number {
  if (ear === undefined) return 0;
  // Compensate physiological upper-lid droop when tilting head up while watching screen (lookDown),
  // plus residual extreme pitch/yaw perspective compression under glasses rims.
  const upPitchDrop = clamp((pitchDeg - 4) / 26, 0, 0.4);
  const downPitchDrop = clamp((-pitchDeg - 6) / 32, 0, 0.28);
  const yawDrop = clamp((absYawDeg - 16) / 32, 0, 0.2);
  const lookDownDrop = clamp((lookDown - 0.2) * 0.48, 0, 0.24);
  const guard = clamp(1 - upPitchDrop - downPitchDrop - yawDrop - lookDownDrop, 0.44, 1);

  // Personal ratio works cleanly for all eye sizes (including smaller eyes behind glasses, down to EAR ~0.09)
  const refEar = calEar !== undefined && calEar > 0.08 ? calEar : 0.25;
  const openThresh = refEar * 0.68 * guard;
  const closedThresh = refEar * 0.44 * guard;
  return clamp((openThresh - ear) / Math.max(0.02, openThresh - closedThresh), 0, 1);
}

/**
 * VTube-Studio style anime eye-open response curve:
 * - Generous upper plateau (close <= 0.24) keeps eyes crisp 1.00 when relaxed behind glasses.
 * - Clean full-close snap (close >= 0.72) ensures blinks & held closures reach 0.00 reliably.
 */
function shapeEyeOpen(closeSignal: number, wide: number): number {
  if (closeSignal <= 0.24) {
    return clamp(1 + wide * 0.22, 0, 1.15);
  }
  if (closeSignal >= 0.72) {
    return 0;
  }
  const t = (closeSignal - 0.24) / (0.72 - 0.24);
  const s = t * t * (3 - 2 * t);
  return clamp(1 - s, 0, 1);
}

export function mapBlendshapes(
  { pose, bs }: FaceSample,
  cal: FacePose,
  { mirrored, headGain, expressionGain }: WebcamTrackerSettings,
): TrackedParams {
  const mirrorSign = mirrored ? -1 : 1;
  const yawDelta = pose.yaw - cal.yaw;
  const pitchDelta = pose.pitch - cal.pitch;
  const rollDelta = pose.roll - cal.roll;
  const absYaw = Math.abs(yawDelta);

  const headYaw = clamp((yawDelta / 28) * headGain * mirrorSign, -1, 1);
  const headPitch = clamp((pitchDelta / 24) * headGain, -1, 1);
  const headRoll = clamp((rollDelta / 26) * headGain * mirrorSign, -1, 1);
  // Use the calibrated span so yaw foreshortening cannot amplify a lean.
  // With no reliable temples, keep the legacy torso estimate only.
  const dx = (cal.noseX - pose.noseX) * mirrorSign;
  const span = pose.templeSpan && cal.templeSpan;
  const headShiftX = span ? clamp(dx * 2.4 / span, -1, 1) : 0;
  const headShiftY = span && pose.templeY !== undefined && cal.templeY !== undefined
    ? clamp((pose.templeY - cal.templeY) * 2.4 / span, -1, 1) : 0;
  // Do not compare a nose sample with a calibrated temple midpoint.
  const bodySway = cal.templeSpan || pose.templeSpan
    ? headShiftX * 0.64 : clamp(headYaw * 0.34 + dx * 2.2, -1, 1);

  // === UNIFIED 3D PERSPECTIVE STABILITY FACTORS ===
  // 1. Yaw near/far side weighting:
  //    yawDelta > 0 means nose turns toward physical LEFT -> physical LEFT is FAR (occluded by nose/glasses),
  //    physical RIGHT is NEAR (clearly visible). Vice versa for yawDelta < 0.
  const yawSideStrength = clamp((absYaw - 14) / 14, 0, 0.82);
  const weightL = yawDelta > 0 ? 0.5 - yawSideStrength * 0.38 : 0.5 + yawSideStrength * 0.38;
  const weightR = 1 - weightL;

  // 2. Pitch attenuation for perspective-sensitive blendshapes:
  //    - Looking DOWN compresses lips/brows -> phantom mouthPucker, browDown & mouthFrown
  //    - Looking UP tilts chin/screen-gaze -> phantom eyeBlink, EAR drop & minor jawOpen leak
  const downPitchAtten = 1 - clamp((-pitchDelta - 3) / 11, 0, 1);
  const upPitchAtten = 1 - clamp((pitchDelta - 5) / 18, 0, 0.75);
  const yawAtten = 1 - clamp((absYaw - 18) / 18, 0, 0.65);

  const lookUp = (bs.eyeLookUpLeft ?? 0) * weightL + (bs.eyeLookUpRight ?? 0) * weightR;
  const lookDown = (bs.eyeLookDownLeft ?? 0) * weightL + (bs.eyeLookDownRight ?? 0) * weightR;

  // === 1. EYES (Glasses-safe baseline + 3D EAR + Up-pitch/LookDown guard + Far-eye anti-wink) ===
  const upLookBias = clamp((pitchDelta - 4) / 22, 0, 0.24) + clamp((lookDown - 0.22) * 0.3, 0, 0.14);
  const baseBlinkL = Math.min(
    (cal.blinkL !== undefined ? Math.max(0.12, Math.min(cal.blinkL, 0.38) + 0.06) : 0.12) + upLookBias,
    0.6,
  );
  const baseBlinkR = Math.min(
    (cal.blinkR !== undefined ? Math.max(0.12, Math.min(cal.blinkR, 0.38) + 0.06) : 0.12) + upLookBias,
    0.6,
  );
  const blinkSpanL = clamp(0.34 - Math.max(0, baseBlinkL - 0.18) * 0.35, 0.22, 0.34);
  const blinkSpanR = clamp(0.34 - Math.max(0, baseBlinkR - 0.18) * 0.35, 0.22, 0.34);

  const bsCloseL = clamp(((bs.eyeBlinkLeft ?? 0) - baseBlinkL) / blinkSpanL * expressionGain, 0, 1);
  const bsCloseR = clamp(((bs.eyeBlinkRight ?? 0) - baseBlinkR) / blinkSpanR * expressionGain, 0, 1);
  const earCloseL = geometricEyeClose(pose.earL, cal.earL, pitchDelta, absYaw, lookDown);
  const earCloseR = geometricEyeClose(pose.earR, cal.earR, pitchDelta, absYaw, lookDown);

  const rawCloseL = Math.max(bsCloseL, earCloseL);
  const rawCloseR = Math.max(bsCloseR, earCloseR);
  // On strong side turns (|yaw| > 14 deg), blend the occluded far eye smoothly toward the clearly visible near eye
  // so turning your head never causes involuntary far-eye winking behind glasses or the nose bridge.
  const closeL = yawDelta > 0 ? lerp(rawCloseL, rawCloseR, yawSideStrength) : rawCloseL;
  const closeR = yawDelta < 0 ? lerp(rawCloseR, rawCloseL, yawSideStrength) : rawCloseR;

  const rawOpenL = shapeEyeOpen(closeL, bs.eyeWideLeft ?? 0);
  const rawOpenR = shapeEyeOpen(closeR, bs.eyeWideRight ?? 0);

  // Near-eye weighted gaze, gently damped while eyes are closing so iris doesn't jump during blinks
  const gazeClosedDamp = 1 - Math.min(closeL, closeR) * 0.65;
  const gazeL = (bs.eyeLookOutLeft ?? 0) - (bs.eyeLookInLeft ?? 0);
  const gazeR = (bs.eyeLookInRight ?? 0) - (bs.eyeLookOutRight ?? 0);
  const gazeLeft = (gazeL * weightL + gazeR * weightR) * gazeClosedDamp;
  const eyeBallY = clamp((lookUp - lookDown) * 1.45 * expressionGain * gazeClosedDamp, -1, 1);

  // === 2. MOUTH (4-stage crossfade + Up-pitch jaw guard + Near-side yaw weighting) ===
  const upJawPad = clamp((pitchDelta - 8) / 26, 0, 0.055);
  const jawAdj = Math.max(0, pose.jawOpen - cal.jawOpen * 0.65 - 0.03 - upJawPad);
  const smileAvg = (bs.mouthSmileLeft ?? 0) * weightL + (bs.mouthSmileRight ?? 0) * weightR;
  const frownAvg = (bs.mouthFrownLeft ?? 0) * weightL + (bs.mouthFrownRight ?? 0) * weightR;
  const pucker = bs.mouthPucker ?? 0;

  const mouthOpen = clamp(jawAdj * 2.15 * expressionGain, 0, 1);
  const effFrown = frownAvg * (0.25 + 0.75 * downPitchAtten);
  const effPucker = pucker * (0.25 + 0.75 * downPitchAtten);
  const mouthSmile = clamp((smileAvg * 1.65 - effFrown * 1.2 - effPucker * 0.55) * expressionGain, -1, 1);
  const mouthFang = clamp(0.7 + Math.max(0, mouthSmile) * 0.3, 0.5, 1);

  // === 3. EYEBROWS (Personal baseline-subtracted + Down-pitch glasses guard) ===
  const innerUp = bs.browInnerUp ?? 0;
  const outerUp = (bs.browOuterUpLeft ?? 0) * weightL + (bs.browOuterUpRight ?? 0) * weightR;
  const down = (bs.browDownLeft ?? 0) * weightL + (bs.browDownRight ?? 0) * weightR;

  const calBrowDown = Math.min(cal.browDown ?? 0, 0.45);
  const calBrowInner = Math.min(cal.browInnerUp ?? 0, 0.35);
  const calBrowOuter = Math.min(cal.browOuterUp ?? 0, 0.35);

  const relInnerUp = Math.max(0, innerUp - calBrowInner);
  const relOuterUp = Math.max(0, outerUp - calBrowOuter);
  const relDown = Math.max(0, down - calBrowDown) * (0.2 + 0.8 * downPitchAtten);

  const browY = clamp((relOuterUp * 0.9 + relInnerUp * 0.55 - relDown * 1.15) * 1.3 * expressionGain, -1, 1);
  const browForm = clamp((relDown * 1.25 - relInnerUp * 0.9) * 1.25 * expressionGain, -1, 1);

  // === 4. CAT-GIRL EXTRAS (Cheek blush + Perspective-safe airplane ears + Ear twitch) ===
  const cheeks = (bs.cheekSquintLeft ?? 0) * weightL + (bs.cheekSquintRight ?? 0) * weightR;
  const cheekPuff = bs.cheekPuff ?? 0;
  const blush = clamp(0.15 + Math.max(0, smileAvg - 0.18) * 0.68 + cheeks * 0.24 + cheekPuff * 0.45, 0.12, 0.88);

  const baseBrowDown = Math.min(cal.browDown ?? 0.08, 0.48);
  const baseMouthFrown = Math.min(cal.mouthFrown ?? 0.06, 0.42);
  const basePucker = Math.min(cal.mouthPucker ?? 0.06, 0.35);

  const puckerExcess = Math.max(0, pucker - basePucker - 0.36);
  const puffExcess = Math.max(0, cheekPuff - 0.18);
  const browExcess = Math.max(0, down - baseBrowDown - 0.18);
  const frownExcess = Math.max(0, frownAvg - baseMouthFrown - 0.16);

  // Down-pitch, extreme up-pitch, and extreme yaw attenuate perspective-sensitive airplane triggers,
  // while deliberate forward pout, cheek puff, or clear front frown cleanly flattens ears.
  const poseStability = downPitchAtten * upPitchAtten * yawAtten;
  const puckerClosed = clamp(puckerExcess * 2.7, 0, 0.95) * clamp(1 - mouthOpen * 2.2, 0.15, 1) * downPitchAtten * upPitchAtten;
  const puffDrive = clamp(puffExcess * 3.0, 0, 0.95);
  const browFrownDrive = clamp(browExcess * 2.5, 0, 0.95) * poseStability;
  const mouthFrownDrive = clamp(frownExcess * 2.2, 0, 0.85) * poseStability;
  const rawAirplane =
    Math.max(puckerClosed, puffDrive, browFrownDrive, mouthFrownDrive) +
    Math.min(browFrownDrive, Math.max(puckerClosed, mouthFrownDrive)) * 0.4;
  const earFlatten = clamp(rawAirplane * expressionGain - smileAvg * 0.45, 0, 0.95);

  const twitch = (side: 'Left' | 'Right') => {
    const sideOuter = Math.max(0, (bs[`browOuterUp${side}`] ?? 0) - calBrowOuter);
    const sideDown = Math.max(0, (bs[`browDown${side}`] ?? 0) - calBrowDown) * (0.2 + 0.8 * downPitchAtten);
    return clamp(
      (sideOuter * 0.24 + relInnerUp * 0.08 + (bs[`eyeWide${side}`] ?? 0) * 0.18 - sideDown * 0.2) * expressionGain,
      -0.2,
      0.35,
    );
  };

  return {
    headYaw,
    headPitch,
    headRoll,
    headShiftX,
    headShiftY,
    bodySway,
    eyeOpenL: mirrored ? rawOpenL : rawOpenR,
    eyeOpenR: mirrored ? rawOpenR : rawOpenL,
    eyeBallX: clamp(gazeLeft * 1.75 * expressionGain * mirrorSign, -1, 1),
    eyeBallY,
    mouthOpen,
    mouthSmile,
    mouthFang,
    browY,
    browForm,
    blush,
    earFlatten,
    earTwitchL: twitch(mirrored ? 'Left' : 'Right'),
    earTwitchR: twitch(mirrored ? 'Right' : 'Left'),
  };
}
