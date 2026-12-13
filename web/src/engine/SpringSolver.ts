import type { SpringPhysicsConfig } from '../shared/types';

/**
 * Second-order damped harmonic oscillator for hair, ears, bow, and cat tail physics.
 * Uses semi-implicit Euler sub-stepping so high stiffness remains rock-solid at any FPS.
 */
export class SpringSolver {
  public value = 0;
  public velocity = 0;

  constructor(private config: SpringPhysicsConfig) {}

  public setConfig(config: SpringPhysicsConfig): void {
    this.config = config;
  }

  public reset(initial = 0): void {
    this.value = initial;
    this.velocity = 0;
  }

  public step(target: number, dtSec: number, impulse = 0): number {
    const clampedDt = Math.min(Math.max(dtSec, 0.001), 0.05);
    const subSteps = 3;
    const h = clampedDt / subSteps;
    const { stiffness, damping, mass, maxAngleDeg } = this.config;
    const m = Math.max(mass, 0.1);
    const limitRad = (maxAngleDeg * Math.PI) / 180;

    this.velocity += impulse / m;

    for (let i = 0; i < subSteps; i++) {
      const displacement = this.value - target;
      const force = -stiffness * displacement - damping * this.velocity;
      const accel = force / m;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }

    // Softly clamp to maxAngleDeg so extreme motions never detach limbs/ears
    if (this.value > limitRad) {
      this.value = limitRad;
      if (this.velocity > 0) this.velocity *= -0.2;
    } else if (this.value < -limitRad) {
      this.value = -limitRad;
      if (this.velocity < 0) this.velocity *= -0.2;
    }
    return this.value;
  }
}
