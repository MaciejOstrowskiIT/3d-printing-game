/** Pure stepping and interpolation for the printer close-up (scene/printer.ts). Everything here is driven by the
 *  elapsed time between frames (performance.now() deltas), so the motion looks the same at any frame rate. */

/** Slowest and fastest print speed in layers a second; the speed between them follows the production rate. */
export const LAYERS_MIN = 1.5;
export const LAYERS_MAX = 8;
/** Fastest the nozzle sweeps across a layer, in SVG units a second. Above this the head crossed a whole layer in one
 *  or two frames and looked like it jumped from side to side. */
export const HEAD_SPEED = 220;

/** Layers a second for a layer `width` units wide: grows with the production rate (log scale) and with the clicks still
 *  queued, but the head never sweeps faster than HEAD_SPEED. */
export function layerSpeed(rate: number, queued: number, width: number): number {
  const v = Math.min(LAYERS_MAX, LAYERS_MIN + (rate > 0 ? Math.log10(rate + 1) * 2 : 0) + Math.max(0, queued) * 0.1);
  return Math.min(v, HEAD_SPEED / Math.max(width, 1));
}

export interface PrintPos {
  /** Finished layers. */
  layer: number;
  /** Share of the current layer done, 0..1. */
  x: number;
  /** Layers of work still queued. */
  work: number;
}

/** Advances the print by `dt` seconds at `speed(width)` layers a second, integrating exactly across layer boundaries
 *  (each layer at its own speed), so a long frame lands where several short ones would. Stops at the last layer;
 *  returns true when the piece is finished. */
export function stepPrint(p: PrintPos, widths: readonly number[], dt: number, speed: (width: number) => number): boolean {
  let t = dt;
  while (t > 0 && p.work > 0 && p.layer < widths.length) {
    const v = speed(widths[p.layer]);
    if (!(v > 0)) break;
    const need = (1 - p.x) / v;
    if (need > t) { p.x += v * t; break; }
    t -= need;
    p.x = 0; p.layer++; p.work--;
  }
  if (p.work <= 0) p.x = 0;
  return p.layer >= widths.length;
}

/** Where the nozzle should be: on the edge of the layer being printed (layers alternate direction), or parked to the
 *  right above the piece. */
export function headTarget(widths: readonly number[], layer: number, x: number, printing: boolean): [number, number] {
  if (printing && layer < widths.length) {
    const w = widths[layer], left = 160 - w / 2, p = layer % 2 ? 1 - x : x;
    return [left + w * p, 83 - layer * 8];
  }
  return [210, Math.max(0, 83 - layer * 8 - 34)];
}

/** Share of a gap left after `dt` seconds of exponential easing at `rate` per second. Frame-rate independent: two
 *  steps of dt/2 leave the same share as one step of dt. */
export const decay = (dt: number, rate: number) => Math.exp(-rate * Math.max(0, dt));

/** A value that follows a target exactly while it moves continuously and eases out the jumps (a new layer, parking,
 *  starting again): a jump becomes an offset that decays over time, so nothing teleports and steady motion does not lag. */
export interface Glide { target: number; off: number }

export const glideAt = (value: number): Glide => ({ target: value, off: 0 });

export function glide(g: Glide, target: number, jump: boolean, dt: number, rate: number): number {
  if (jump) g.off += g.target - target;
  g.off *= decay(dt, rate);
  if (Math.abs(g.off) < 0.05) g.off = 0;
  g.target = target;
  return target + g.off;
}

/** Spool turn in degrees a second: follows the print speed and the turbo spin, capped below the speed where its two
 *  spokes would seem to stand still or turn backwards. */
export const SPOOL_MAX = 420;
export const spoolSpeed = (layersPerSecond: number, spin: number) => Math.min(SPOOL_MAX, layersPerSecond * 40 * spin);
