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

/** Ease rates (per second) for head jumps: between layers, approaching the bed from park, and returning to park. */
export const EASE_LAYER = 16;
export const EASE_APPROACH = 18;
export const EASE_PARK = 5;
/** Head offset (SVG units on each axis) below which an approach is finished and extrusion begins. */
export const APPROACH_EPS = 1;
/** Idle seconds with no work before the head lifts to park, so rapid manual clicks do not bounce it. */
export const PARK_DELAY = 0.5;

export interface HeadState {
  x: Glide;
  y: Glide;
  layer: number;
  /** True when the head is parked (or moving to park); false when positioned over the print bed. */
  parked: boolean;
  /** True while gliding down from parked to the layer's start edge; extrusion waits until the offset is small. */
  approaching: boolean;
  /** Ease rate currently governing the glide offset. */
  ease: number;
  /** Seconds spent idle (no work, not ejecting) since the head was last over the bed. */
  idle: number;
}

export const headStateAt = (x = 210, y = 40): HeadState => ({
  x: glideAt(x),
  y: glideAt(y),
  layer: 0,
  parked: true,
  approaching: false,
  ease: EASE_PARK,
  idle: PARK_DELAY,
});

export interface HeadStep {
  hx: number;
  hy: number;
  /** True when plastic was extruded during this step (head reached the bed and work advanced). */
  extruding: boolean;
  /** Seconds of this step spent extruding (0 while approaching or idle). */
  extrudeDt: number;
  /** True when the piece finished its last layer during this step. */
  finished: boolean;
}

/** Advances the head and print position by `dt` seconds. When starting or resuming from parked, the head approaches
 *  the layer's start edge at EASE_APPROACH and extrusion waits until both axes are within APPROACH_EPS; any leftover
 *  time in the arrival frame is spent printing, keeping the result independent of frame rate. */
export function stepHeadPrint(
  p: PrintPos,
  h: HeadState,
  widths: readonly number[],
  dt: number,
  speed: (width: number) => number,
  ejecting: boolean,
): HeadStep {
  const stepDt = Math.max(0, dt);
  // Ejecting or standing finished: park immediately.
  if (ejecting || p.layer >= widths.length) {
    const jump = !h.parked || p.layer !== h.layer;
    if (!h.parked) { h.parked = true; h.approaching = false; h.ease = EASE_PARK; }
    h.idle = PARK_DELAY;
    h.layer = p.layer;
    const [tx, ty] = headTarget(widths, p.layer, p.x, false);
    return {
      hx: glide(h.x, tx, jump, stepDt, h.ease),
      hy: glide(h.y, ty, jump, stepDt, h.ease),
      extruding: false, extrudeDt: 0, finished: false,
    };
  }

  // Idle mid-piece: hold over the bed for PARK_DELAY before lifting to park.
  if (p.work <= 0) {
    h.approaching = false;
    if (!h.parked) {
      const left = PARK_DELAY - h.idle;
      const [bx, by] = headTarget(widths, p.layer, p.x, true);
      const layerJump = p.layer !== h.layer;
      if (layerJump) h.ease = EASE_LAYER;
      h.layer = p.layer;
      if (stepDt < left) {
        h.idle += stepDt;
        return {
          hx: glide(h.x, bx, layerJump, stepDt, h.ease),
          hy: glide(h.y, by, layerJump, stepDt, h.ease),
          extruding: false, extrudeDt: 0, finished: false,
        };
      }
      if (left > 0) {
        glide(h.x, bx, layerJump, left, h.ease);
        glide(h.y, by, layerJump, left, h.ease);
      }
      const parkDt = stepDt - Math.max(0, left);
      h.idle = PARK_DELAY;
      h.parked = true;
      h.ease = EASE_PARK;
      const [px, py] = headTarget(widths, p.layer, p.x, false);
      return {
        hx: glide(h.x, px, true, parkDt, h.ease),
        hy: glide(h.y, py, true, parkDt, h.ease),
        extruding: false, extrudeDt: 0, finished: false,
      };
    }
    const jump = p.layer !== h.layer;
    h.layer = p.layer;
    const [px, py] = headTarget(widths, p.layer, p.x, false);
    return {
      hx: glide(h.x, px, jump, stepDt, h.ease),
      hy: glide(h.y, py, jump, stepDt, h.ease),
      extruding: false, extrudeDt: 0, finished: false,
    };
  }

  // Work queued: approach from park if needed, then extrude for the remaining time.
  h.idle = 0;
  if (h.parked) {
    h.parked = false;
    h.ease = EASE_APPROACH;
    h.layer = p.layer;
    const [sx, sy] = headTarget(widths, p.layer, p.x, true);
    glide(h.x, sx, true, 0, h.ease);
    glide(h.y, sy, true, 0, h.ease);
    h.approaching = Math.max(Math.abs(h.x.off), Math.abs(h.y.off)) > APPROACH_EPS;
  }

  let printDt = stepDt;
  if (h.approaching) {
    const [sx, sy] = headTarget(widths, p.layer, p.x, true);
    const dist = Math.max(Math.abs(h.x.off), Math.abs(h.y.off));
    if (dist <= APPROACH_EPS) {
      h.approaching = false;
    } else {
      const need = Math.log(dist / APPROACH_EPS) / h.ease;
      if (need >= stepDt) {
        return {
          hx: glide(h.x, sx, false, stepDt, h.ease),
          hy: glide(h.y, sy, false, stepDt, h.ease),
          extruding: false, extrudeDt: 0, finished: false,
        };
      }
      glide(h.x, sx, false, need, h.ease);
      glide(h.y, sy, false, need, h.ease);
      h.approaching = false;
      printDt = stepDt - need;
    }
  }

  const finished = stepPrint(p, widths, printDt, speed);
  if (finished) {
    h.parked = true;
    h.ease = EASE_PARK;
    h.idle = PARK_DELAY;
    h.layer = p.layer;
    const [px, py] = headTarget(widths, p.layer, 0, false);
    return {
      hx: glide(h.x, px, true, printDt, h.ease),
      hy: glide(h.y, py, true, printDt, h.ease),
      extruding: true, extrudeDt: printDt, finished: true,
    };
  }

  const jump = p.layer !== h.layer;
  if (jump) h.ease = EASE_LAYER;
  h.layer = p.layer;
  const [tx, ty] = headTarget(widths, p.layer, p.x, true);
  return {
    hx: glide(h.x, tx, jump, printDt, h.ease),
    hy: glide(h.y, ty, jump, printDt, h.ease),
    extruding: true, extrudeDt: printDt, finished: false,
  };
}
