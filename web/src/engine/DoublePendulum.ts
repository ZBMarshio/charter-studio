/**
 * Physics solvers adapted from `mesh-avatar-studio` (Rayleigh-damped 2-link pendulum)
 * and `iki` (1D lag-mode spring & coprime idle waves) for natural silky hair, tail,
 * ribbon, and cat-ear secondary motion.
 */

export interface DoublePendulumOptions {
  /** Base natural frequency in Hz (e.g. 0.85 for long back hair, 1.15 for tail/ribbon) */
  freqHz: number;
  /** Damping ratio zeta (0.25..0.45: lower = bouncier silk, higher = calmer settle) */
  dampingRatio: number;
  /** Maximum soft-clamped angle in radians via smooth tanh */
  maxAngleRad: number;
  /** Inertial sensitivity to horizontal root acceleration */
  accelGain: number;
  /** Gentle ambient breeze amplitude in radians */
  windAmp: number;
  /** Phase offset for breeze desynchronization across layers */
  windPhase?: number;
}

/**
 * Analytical 2-link coupled double pendulum with Rayleigh modal damping and 120Hz substeps.
 * Link 1 drives upper/mid bend; Link 2 trails with real inertia to produce natural S-curves.
 */
export class DoublePendulumChain {
  public theta1 = 0;
  public theta2 = 0;
  public omega1 = 0;
  public omega2 = 0;
  private elapsed = 0;
  private opts: DoublePendulumOptions;

  constructor(opts: DoublePendulumOptions) {
    this.opts = opts;
  }

  public reset(): void {
    this.theta1 = 0;
    this.theta2 = 0;
    this.omega1 = 0;
    this.omega2 = 0;
  }

  /**
   * Step physics forward.
   * @param dtSec Frame delta seconds
   * @param targetAngle Bias/rest angle (e.g. counter-roll gravity hang or manual tail swing)
   * @param rootAccelX Horizontal acceleration of the attachment point (normalized units/s^2)
   * @param rootAccelY Vertical acceleration of the attachment point
   */
  public step(dtSec: number, targetAngle: number, rootAccelX: number, rootAccelY = 0): void {
    const dt = Math.min(Math.max(dtSec, 0.001), 0.05);
    this.elapsed += dt;

    const { freqHz, dampingRatio, maxAngleRad, accelGain, windAmp, windPhase = 0 } = this.opts;
    const w0 = 2 * Math.PI * freqHz;
    const wSq = w0 * w0;

    // Rayleigh damping coefficients matching equal-mass double pendulum normal modes
    const wLo = w0 * Math.sqrt(2 - Math.SQRT2);
    const wHi = w0 * Math.sqrt(2 + Math.SQRT2);
    const zeta = Math.max(0.12, dampingRatio);
    const alpha = (2 * zeta * wLo * wHi) / (wLo + wHi);
    const beta = (2 * zeta) / (wLo + wHi);

    // Coprime 2-sine breeze prevents robotic single-sine repetition
    const t = this.elapsed + windPhase;
    const breeze = (0.62 * Math.sin(1.13 * t) + 0.38 * Math.sin(2.37 * t + 0.7)) * windAmp;
    const eq = targetAngle + breeze;

    // Clamp extreme instantaneous spikes from mouse flicks
    const ax = Math.max(-18, Math.min(18, rootAccelX)) * accelGain;
    const gFactor = Math.max(0.45, Math.min(1.6, 1 - rootAccelY * 0.05));

    const subSteps = Math.max(2, Math.ceil(dt * 120));
    const h = dt / subSteps;

    for (let i = 0; i < subSteps; i++) {
      const q1 = this.theta1 - eq;
      const q2 = this.theta2 - eq;
      const delta = q1 - q2;
      const cosD = Math.cos(delta);
      const sinD = Math.sin(delta);

      // Equal-mass 2-link mass matrix M = [[2, cosD], [cosD, 1]]
      const det = Math.max(0.25, 2 - cosD * cosD);

      // Restoring gravity + inertial drive + gentle Coriolis coupling
      const rhs1 =
        -2 * wSq * gFactor * Math.sin(q1) -
        sinD * this.omega2 * this.omega2 * 0.35 -
        2 * ax * Math.cos(q1);
      const rhs2 =
        -wSq * gFactor * Math.sin(q2) +
        sinD * this.omega1 * this.omega1 * 0.35 -
        ax * Math.cos(q2);

      // Rayleigh damping D = alpha*M + beta*K (K ≈ diag(2*wSq, wSq))
      const damp1 = alpha * (2 * this.omega1 + cosD * this.omega2) + beta * (2 * wSq * this.omega1);
      const damp2 = alpha * (cosD * this.omega1 + this.omega2) + beta * (wSq * this.omega2);

      const f1 = rhs1 - damp1;
      const f2 = rhs2 - damp2;

      // Explicit 2x2 inverse of M
      const a1 = (f1 - cosD * f2) / det;
      const a2 = (-cosD * f1 + 2 * f2) / det;

      this.omega1 += a1 * h;
      this.omega2 += a2 * h;
      this.theta1 += this.omega1 * h;
      this.theta2 += this.omega2 * h;

      // Soft energy guard against extreme inputs
      const limit = maxAngleRad * 1.8;
      if (Math.abs(this.theta1 - eq) > limit) {
        this.theta1 = eq + Math.sign(this.theta1 - eq) * limit;
        this.omega1 *= 0.4;
      }
      if (Math.abs(this.theta2 - eq) > limit) {
        this.theta2 = eq + Math.sign(this.theta2 - eq) * limit;
        this.omega2 *= 0.4;
      }
    }
  }

  /** Smoothly soft-clamped angles (never hard-clipping against a wall). */
  public getClampedAngles(): { upper: number; lower: number } {
    const m = this.opts.maxAngleRad;
    return {
      upper: m * Math.tanh(this.theta1 / m),
      lower: m * 1.25 * Math.tanh(this.theta2 / (m * 1.25)),
    };
  }
}

/**
 * 1D critically-tuned spring-mass-damper (`iki` PhysicsMotion style) for crisp bangs/ears/gaze.
 */
export class DampedSpring1D {
  public value = 0;
  public velocity = 0;
  private freqHz: number;
  private dampingRatio: number;
  private maxAbs: number;

  constructor(freqHz: number, dampingRatio: number, maxAbs = 1.5) {
    this.freqHz = freqHz;
    this.dampingRatio = dampingRatio;
    this.maxAbs = maxAbs;
  }

  public reset(v = 0): void {
    this.value = v;
    this.velocity = 0;
  }

  public step(target: number, dtSec: number, impulse = 0): number {
    const dt = Math.min(Math.max(dtSec, 0.001), 0.05);
    const w = 2 * Math.PI * this.freqHz;
    const sub = Math.max(3, Math.ceil(dt * 180));
    const h = dt / sub;

    // Integrate continuous drive uniformly across 180Hz substeps (60Hz baseline)
    // so 30/60/120/165/240Hz produce virtually identical trajectories.
    const driveAccel = impulse * 60;
    for (let i = 0; i < sub; i++) {
      const accel = -w * w * (this.value - target) - 2 * this.dampingRatio * w * this.velocity + driveAccel;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }

    if (this.maxAbs > 0) {
      return this.maxAbs * Math.tanh(this.value / this.maxAbs);
    }
    return this.value;
  }
}
