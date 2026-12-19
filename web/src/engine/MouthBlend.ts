/**
 * 2D Speaking-Mouth Blending & Unified Anchor Solver
 *
 * Solves two problems across all skins (legacy 4-mouth and expanded 7-mouth):
 *   1. Unified Anchor: Every mouth sprite (closed, smile, tiny_u, half_e, small_o,
 *      mid_a, open_fang) is anchored to the exact same closed-mouth solid lip center
 *      so transitions NEVER jump horizontally or vertically.
 *   2. Smooth 2D Speaking Transitions: Maps (mouthOpen, mouthSmile) smoothly across
 *      closed / parted (u vs i-e) / mid-speaking (o vs e vs a) / wide-open (O vs A vs fang)
 *      with normalized partition-of-unity weights and restrained petite anime proportions.
 */

export type MouthLayerId =
  | 'mouth_closed'
  | 'mouth_smile'
  | 'mouth_tiny_u'
  | 'mouth_small_o'
  | 'mouth_half_e'
  | 'mouth_mid_a'
  | 'mouth_open_fang';

export const MOUTH_LAYER_IDS: readonly MouthLayerId[] = [
  'mouth_closed',
  'mouth_smile',
  'mouth_tiny_u',
  'mouth_small_o',
  'mouth_half_e',
  'mouth_mid_a',
  'mouth_open_fang',
] as const;

export interface MouthAvailability {
  hasSmile: boolean;
  hasTinyU: boolean;
  hasSmallO: boolean;
  hasHalfE: boolean;
  hasMidA: boolean;
  hasOpenFang: boolean;
}

export interface MouthTuning {
  mouthOpenFangScale?: number;
  mouthOpenFangOffsetY?: number;
}

export interface MouthLayerTransform {
  alpha: number;
  sx: number;
  sy: number;
  /** Target Y offset relative to mouth_closed solid center Y where this sprite's reference Y sits. */
  anchorOffsetY: number;
  /** Normalized vertical coordinate inside solid sprite bounds [0..1] representing its lip anchor. */
  srcAnchorFracY: number;
}

export type MouthBlendResult = Record<MouthLayerId, MouthLayerTransform>;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Computes normalized alphas and unified lip-anchored scales for all mouth layers.
 * Guarantees total alpha sum across available layers equals 1.0 (within 1e-6) for any input.
 */
export function computeMouthBlend(
  mouthOpen: number,
  mouthSmile: number,
  mouthFang: number,
  avail: MouthAvailability,
  tuning: MouthTuning = {}
): MouthBlendResult {
  const open = clamp(mouthOpen, 0, 1);
  const smile = clamp(mouthSmile, -1, 1);
  const fang = clamp(mouthFang, 0, 1);

  // Wider, softer closed-to-open crossfade (0.02..0.16) so gentle speech parts lips smoothly
  const openEnv = smoothstep01((open - 0.02) / 0.14);
  const closedEnv = 1 - openEnv;

  const smileSwap = avail.hasSmile ? smoothstep01((smile - 0.2) / 0.35) : 0;
  const closedAlpha = closedEnv * (1 - smileSwap);
  const smileAlpha = closedEnv * smileSwap;

  // Raw weights for open speaking mouths (normalized to sum to 1 before multiplying by openEnv)
  let wTinyU = 0;
  let wHalfE = 0;
  let wSmallO = 0;
  let wMidA = 0;
  let wOpenFang = 0;

  const hasExpanded = avail.hasTinyU || avail.hasHalfE || avail.hasMidA;

  if (hasExpanded) {
    // Smooth wide overlapping bands along mouthOpen (partition-of-unity sum = 1)
    const wLow = 1 - smoothstep01((open - 0.14) / 0.22); // 1.0 <=0.14, fades out by 0.36
    const wHigh = smoothstep01((open - 0.52) / 0.24); // 0.0 <=0.52, reaches 1.0 at 0.76
    const wMid = Math.max(0, 1 - wLow - wHigh);

    // Tier 1 (low parted 0.02..0.36): round tiny 'u' vs horizontal 'i/e'
    const lowWide = smoothstep01((smile + 0.14) / 0.42);
    wTinyU += wLow * (1 - lowWide);
    wHalfE += wLow * lowWide;

    // Tier 2 (mid speaking 0.14..0.76): smooth bridge from half_e -> mid_a (neutral/smile) or small_o (round)
    const midRound = smoothstep01((0.0 - smile) / 0.34);
    const midEarlyE =
      (1 - midRound) *
      (1 - smoothstep01((open - 0.28) / 0.22)) *
      (0.55 + 0.45 * smoothstep01((smile + 0.05) / 0.35));
    const midA = Math.max(0, 1 - midRound - midEarlyE);
    wSmallO += wMid * midRound;
    wHalfE += wMid * midEarlyE;
    wMidA += wMid * midA;

    // Tier 3 (wide open 0.52..1.0): joyful cat fang vs natural 'a' vs surprised round 'O'
    const highFang = smoothstep01((smile - 0.02) / 0.38);
    const highRound = smoothstep01((-smile - 0.15) / 0.35);
    wOpenFang += wHigh * highFang;
    wSmallO += wHigh * (1 - highFang) * highRound;
    wMidA += wHigh * (1 - highFang) * (1 - highRound);

    // Gracefully fold missing optional sprites into closest neighbor
    if (!avail.hasTinyU) {
      if (avail.hasSmallO) wSmallO += wTinyU;
      else if (avail.hasHalfE) wHalfE += wTinyU;
      else wOpenFang += wTinyU;
      wTinyU = 0;
    }
    if (!avail.hasHalfE) {
      if (avail.hasMidA) wMidA += wHalfE;
      else if (avail.hasSmallO) wSmallO += wHalfE;
      else wOpenFang += wHalfE;
      wHalfE = 0;
    }
    if (!avail.hasMidA) {
      if (avail.hasOpenFang) wOpenFang += wMidA * 0.55;
      if (avail.hasSmallO) wSmallO += wMidA * 0.45;
      else wOpenFang += wMidA * 0.45;
      wMidA = 0;
    }
    if (!avail.hasSmallO) {
      if (avail.hasTinyU) wTinyU += wSmallO * 0.5;
      if (avail.hasMidA) wMidA += wSmallO * 0.5;
      else wOpenFang += wSmallO * 0.5;
      wSmallO = 0;
    }
    if (!avail.hasOpenFang) {
      wMidA += wOpenFang;
      wOpenFang = 0;
    }
  } else {
    // Legacy 4-mouth fallback (default winter coat & chibi)
    if (avail.hasSmallO && avail.hasOpenFang) {
      const bigBand = smoothstep01((open - 0.42) / 0.22);
      wSmallO = 1 - bigBand;
      wOpenFang = bigBand;
    } else if (avail.hasOpenFang) {
      wOpenFang = 1;
    } else if (avail.hasSmallO) {
      wSmallO = 1;
    }
  }

  const openSum = wTinyU + wHalfE + wSmallO + wMidA + wOpenFang;
  const openNorm = openSum > 1e-6 ? openEnv / openSum : 0;

  // Restrained, dainty anime mouth proportions (0.39x for 2K teen; Chibi keeps 1.0x via tuning)
  const isChibiFullScale = (tuning.mouthOpenFangScale ?? 0) >= 0.8;
  const fangBaseScale = tuning.mouthOpenFangScale ?? 0.39;
  const openAmt = clamp(open, 0.2, 1);

  // Unified upper-lip seat relative to mouth_closed solid center Y (keeps upper lip steady as jaw drops)
  const fangOffsetY =
    tuning.mouthOpenFangOffsetY ?? (isChibiFullScale ? -6 : -7);
  const openLipOffsetY = isChibiFullScale ? fangOffsetY : -6;

  return {
    mouth_closed: {
      alpha: closedAlpha,
      sx: 1 + smile * 0.12,
      sy: 1 + open * 0.25,
      anchorOffsetY: 0,
      srcAnchorFracY: 0.5,
    },
    mouth_smile: {
      alpha: smileAlpha,
      sx: 0.88 + Math.max(0, smile - 0.5) * 0.08,
      sy: 1,
      anchorOffsetY: 2,
      srcAnchorFracY: 0.5,
    },
    mouth_tiny_u: {
      alpha: wTinyU * openNorm,
      sx: 0.72 + clamp(open, 0, 0.45) * 0.52,
      sy: 0.44 + clamp(open, 0, 0.45) * 1.05,
      anchorOffsetY: openLipOffsetY,
      srcAnchorFracY: 0.15,
    },
    mouth_half_e: {
      alpha: wHalfE * openNorm,
      sx: 0.74 + clamp(open, 0, 0.65) * 0.18 + Math.max(0, smile) * 0.06,
      sy: 0.46 + clamp(open, 0, 0.65) * 0.76,
      anchorOffsetY: openLipOffsetY + 1,
      srcAnchorFracY: 0.15,
    },
    mouth_small_o: {
      alpha: wSmallO * openNorm,
      sx: 0.68 + clamp(open, 0, 0.9) * 0.22,
      sy: 0.54 + clamp(open, 0, 1) * 0.44,
      anchorOffsetY: openLipOffsetY,
      srcAnchorFracY: 0.15,
    },
    mouth_mid_a: {
      alpha: wMidA * openNorm,
      sx: 0.64 + clamp(open, 0, 1) * 0.16 + Math.max(0, smile) * 0.04,
      sy: 0.56 + clamp(open, 0, 1) * 0.36,
      anchorOffsetY: openLipOffsetY,
      srcAnchorFracY: 0.15,
    },
    mouth_open_fang: {
      alpha: wOpenFang * openNorm,
      sx: fangBaseScale * (0.84 + openAmt * 0.16 + Math.max(0, smile) * 0.03),
      sy:
        fangBaseScale *
        (0.62 + Math.pow(openAmt, 0.85) * 0.34) *
        (0.95 + fang * 0.05),
      anchorOffsetY: fangOffsetY,
      srcAnchorFracY: 0.15,
    },
  };
}
