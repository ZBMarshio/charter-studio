import { MeshPlane, Rectangle, Texture } from 'pixi.js';
import type { Rect } from '../shared/types';

export type VertexDeformFn = (
  restX: number,
  restY: number,
  u: number,
  v: number,
  out: Float32Array,
  outIdx: number
) => void;

/**
 * Tight-bounding-box PixiJS v8 MeshPlane wrapper.
 *
 * Crops a sub-frame Texture strictly around a layer's non-transparent `bbox`
 * (with small anti-aliasing padding) so 100% of grid vertices cover actual artwork
 * rather than empty 2048x3072 canvas space. Every vertex knows its exact rest
 * coordinate in master 2048x3072 space plus normalized `(u, v)` in [0, 1]^2.
 */
export class SoftMesh {
  public readonly mesh: MeshPlane;
  public readonly frame: Rect;
  public readonly verticesX: number;
  public readonly verticesY: number;

  private readonly restMasterX: Float32Array;
  private readonly restMasterY: Float32Array;
  private readonly uCoords: Float32Array;
  private readonly vCoords: Float32Array;
  private readonly vertexCount: number;

  constructor(
    fullTexture: Texture,
    bbox: Rect,
    canvasWidth: number,
    canvasHeight: number,
    verticesX: number,
    verticesY: number,
    padding = 4
  ) {
    const x0 = Math.max(0, Math.floor(bbox.x - padding));
    const y0 = Math.max(0, Math.floor(bbox.y - padding));
    const x1 = Math.min(canvasWidth, Math.ceil(bbox.x + bbox.width + padding));
    const y1 = Math.min(canvasHeight, Math.ceil(bbox.y + bbox.height + padding));
    const w = Math.max(2, x1 - x0);
    const h = Math.max(2, y1 - y0);

    this.frame = { x: x0, y: y0, width: w, height: h };
    this.verticesX = verticesX;
    this.verticesY = verticesY;

    const subTex = new Texture({
      source: fullTexture.source,
      frame: new Rectangle(x0, y0, w, h),
    });

    this.mesh = new MeshPlane({
      texture: subTex,
      verticesX,
      verticesY,
    });
    // Render directly in master canvas coordinates (0, 0) so all vertex deformations share one space
    this.mesh.position.set(0, 0);

    this.vertexCount = verticesX * verticesY;
    this.restMasterX = new Float32Array(this.vertexCount);
    this.restMasterY = new Float32Array(this.vertexCount);
    this.uCoords = new Float32Array(this.vertexCount);
    this.vCoords = new Float32Array(this.vertexCount);

    const posBuf = this.mesh.geometry.getBuffer('aPosition');
    const data = posBuf.data as Float32Array;

    let idx = 0;
    for (let iy = 0; iy < verticesY; iy++) {
      const v = verticesY > 1 ? iy / (verticesY - 1) : 0;
      const my = y0 + v * h;
      for (let ix = 0; ix < verticesX; ix++) {
        const u = verticesX > 1 ? ix / (verticesX - 1) : 0;
        const mx = x0 + u * w;
        this.restMasterX[idx] = mx;
        this.restMasterY[idx] = my;
        this.uCoords[idx] = u;
        this.vCoords[idx] = v;
        data[idx * 2] = mx;
        data[idx * 2 + 1] = my;
        idx++;
      }
    }
    posBuf.update();
  }

  /**
   * Mutates every vertex in-place in master canvas coordinates and uploads to GPU.
   */
  public updateVertices(deform: VertexDeformFn): void {
    const posBuf = this.mesh.geometry.getBuffer('aPosition');
    const data = posBuf.data as Float32Array;
    const count = this.vertexCount;
    const rx = this.restMasterX;
    const ry = this.restMasterY;
    const us = this.uCoords;
    const vs = this.vCoords;

    for (let i = 0; i < count; i++) {
      deform(rx[i], ry[i], us[i], vs[i], data, i * 2);
    }
    posBuf.update();
  }

  public destroy(): void {
    this.mesh.destroy({ texture: false });
  }
}
