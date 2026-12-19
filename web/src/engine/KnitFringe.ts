import { Texture } from 'pixi.js';
import { smoothstep01 } from './BezierFFD';
import type { SoftMesh } from './SoftMesh';

// Masks for the original 2048 × 3072 knit drawing, in master coordinates.
// The center painting includes both side locks. Reveal the long white lock
// gradually, keeping the short cheek wisps on the inside of the part.
function coverage(id: string, x: number, y: number): number {
  if (id === 'head_base') {
    // Detached neck outlines below the chin on this sheet.
    return y < 640 && (y < 619 || Math.abs(x - 1032) < 52) ? 1 : 0;
  }
  if (id === 'hair_front_C') {
    const inner = smoothstep01((x - 875) / 52);
    const fade = smoothstep01((y - 325 - 95 * inner) / 205);
    return 1 - fade * (1 - smoothstep01((x - 935) / 48));
  }
  // Keep the fine, outer strands only. The square patch below the cheek
  // belongs to the back hair and must never travel with this lock.
  const edge = 1172 - Math.max(0, y - 510) * 0.29;
  return smoothstep01((x - edge) / 39) * smoothstep01((y - 338) / 175);
}

// Integral of a smoothstep from temple to jaw. A continuous tangent keeps
// both paintings attached at eye level without stiffening the long ends.
export function drapeLength(y: number): number {
  const distance = Math.max(0, y - 445);
  if (distance >= 160) return distance - 80;
  const t = distance / 160;
  return distance * t * t * (1 - t / 2);
}

export function maskKnitLayer(mesh: SoftMesh, id: string): Texture | undefined {
  const { x, y, width, height } = mesh.frame;
  const source = mesh.mesh.texture.source.resource as CanvasImageSource | undefined;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx || !source) return;
  ctx.drawImage(source, x, y, width, height, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      pixels.data[(row * width + col) * 4 + 3] *= coverage(id, x + col, y + row);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return Texture.from(canvas, true);
}
