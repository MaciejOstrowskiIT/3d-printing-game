import { describe, expect, it } from 'vitest';
import { steadyGate } from '../src/ui/frameCap';
import {
  APPROACH_EPS, decay, EASE_APPROACH, EASE_LAYER, EASE_PARK, glide, glideAt, HEAD_SPEED, headStateAt, headTarget,
  LAYERS_MAX, LAYERS_MIN, layerSpeed, PARK_DELAY, SPOOL_MAX, spoolSpeed, stepHeadPrint, stepPrint,
  type PrintPos,
} from '../src/ui/scene/printerMotion';

const WIDTHS = [34, 44, 52, 56, 56, 52, 46, 40, 36, 36, 40, 46];
const constant = (v: number) => () => v;

describe('printer motion: speed', () => {
  it('grows with the production rate between the bounds', () => {
    const wide = 1;
    expect(layerSpeed(0, 0, wide)).toBe(LAYERS_MIN);
    expect(layerSpeed(10, 0, wide)).toBeGreaterThan(layerSpeed(1, 0, wide));
    expect(layerSpeed(1e3, 0, wide)).toBeGreaterThan(layerSpeed(10, 0, wide));
    expect(layerSpeed(1e12, 50, wide)).toBe(LAYERS_MAX);
    expect(layerSpeed(NaN, 0, wide)).toBe(LAYERS_MIN);
  });

  it('speeds up with queued clicks', () => {
    expect(layerSpeed(1, 12, 1)).toBeGreaterThan(layerSpeed(1, 0, 1));
  });

  it('never sweeps the head faster than HEAD_SPEED', () => {
    for (const w of [12, 56, 180]) {
      for (const rate of [0, 1, 1e3, 1e9]) expect(layerSpeed(rate, 40, w) * w).toBeLessThanOrEqual(HEAD_SPEED + 1e-9);
    }
  });

  it('caps the spool below the speed where its spokes would alias', () => {
    expect(spoolSpeed(1, 1)).toBeGreaterThan(0);
    expect(spoolSpeed(LAYERS_MAX, 4)).toBe(SPOOL_MAX);
  });
});

describe('printer motion: stepping', () => {
  const pos = (work = 100): PrintPos => ({ layer: 0, x: 0, work });

  it('does not depend on the frame rate', () => {
    // A high rate, so the head speed cap gives every layer width its own speed.
    const speed = (w: number) => layerSpeed(1e3, 0, w);
    expect(speed(34)).not.toBeCloseTo(speed(56), 3);
    const coarse = pos(), fine = pos();
    for (let i = 0; i < 20; i++) stepPrint(coarse, WIDTHS, 0.05, speed);
    for (let i = 0; i < 60; i++) stepPrint(fine, WIDTHS, 1 / 60, speed);
    expect(fine.layer).toBe(coarse.layer);
    expect(fine.x).toBeCloseTo(coarse.x, 9);
    // One long step lands where the short ones did, across layers of different speeds.
    const one = pos();
    stepPrint(one, WIDTHS, 1, speed);
    expect(one.layer).toBe(coarse.layer);
    expect(one.x).toBeCloseTo(coarse.x, 9);
  });

  it('moves continuously: no step ever jumps further than its time allows', () => {
    const p = pos();
    let prev = 0;
    for (let i = 0; i < 100; i++) {
      stepPrint(p, WIDTHS, 1 / 60, constant(3));
      const progress = p.layer + p.x;
      expect(progress - prev).toBeCloseTo(3 / 60, 9);
      prev = progress;
    }
  });

  it('spends the queued work, then stops without a half layer', () => {
    const p = pos(2.5);
    stepPrint(p, WIDTHS, 0.5, constant(4));
    expect(p.layer).toBe(2);
    expect(p.x).toBeCloseTo(0, 9);
    // The last half unit of work still finishes the layer it started.
    stepPrint(p, WIDTHS, 0.2, constant(4));
    expect(p.layer).toBe(2);
    expect(p.x).toBeCloseTo(0.8, 9);
    stepPrint(p, WIDTHS, 0.1, constant(4));
    expect(p.layer).toBe(3);
    expect(p.work).toBeLessThanOrEqual(0);
    expect(p.x).toBe(0);
    stepPrint(p, WIDTHS, 1, constant(4));
    expect(p.layer).toBe(3);
  });

  it('finishes at the last layer and keeps the rest of the work queued', () => {
    const p = pos(40);
    expect(stepPrint(p, WIDTHS, 100, constant(4))).toBe(true);
    expect(p.layer).toBe(WIDTHS.length);
    expect(p.work).toBe(40 - WIDTHS.length);
  });

  it('stands still at zero speed', () => {
    const p = pos();
    expect(stepPrint(p, WIDTHS, 1, constant(0))).toBe(false);
    expect(p).toEqual(pos());
  });
});

describe('printer motion: head', () => {
  it('follows the layer edge, alternating direction, and parks to the right', () => {
    expect(headTarget(WIDTHS, 0, 0, true)).toEqual([160 - 17, 83]);
    expect(headTarget(WIDTHS, 0, 1, true)).toEqual([160 + 17, 83]);
    expect(headTarget(WIDTHS, 1, 0, true)).toEqual([160 + 22, 75]);
    expect(headTarget(WIDTHS, 3, 0.5, true)[0]).toBeCloseTo(160, 9);
    expect(headTarget(WIDTHS, 3, 0.5, false)).toEqual([210, 25]);
    expect(headTarget(WIDTHS, WIDTHS.length, 0, true)).toEqual([210, 0]);
  });

  it('decays the same over one long step as over many short ones', () => {
    expect(decay(0.1, 5)).toBeCloseTo(decay(0.05, 5) ** 2, 12);
    expect(decay(0, 5)).toBe(1);
    expect(decay(-1, 5)).toBe(1);
  });

  it('tracks steady motion exactly and eases a jump out without overshoot', () => {
    const g = glideAt(0);
    for (let i = 1; i <= 10; i++) expect(glide(g, i * 2, false, 1 / 60, 16)).toBe(i * 2);
    // Jump from 20 to 100: the shown value starts near the old one and closes in monotonically.
    let shown = glide(g, 100, true, 1 / 60, 5);
    expect(shown).toBeLessThan(30);
    for (let i = 0; i < 120; i++) {
      const next = glide(g, 100, false, 1 / 60, 5);
      expect(next).toBeGreaterThanOrEqual(shown);
      expect(next).toBeLessThanOrEqual(100);
      shown = next;
    }
    expect(shown).toBe(100);
  });

  it('eases a jump the same way at 20 and at 60 frames a second', () => {
    const a = glideAt(0), b = glideAt(0);
    glide(a, 50, true, 0, 5);
    glide(b, 50, true, 0, 5);
    for (let i = 0; i < 4; i++) glide(a, 50, false, 0.05, 5);
    for (let i = 0; i < 12; i++) glide(b, 50, false, 1 / 60, 5);
    expect(a.off).toBeCloseTo(b.off, 9);
  });
});

describe('printer motion: approach and parking', () => {
  const pos = (work = 12): PrintPos => ({ layer: 0, x: 0, work });

  it('holds layer progress until the head approaches within APPROACH_EPS, then starts printing', () => {
    const p = pos(12);
    const h = headStateAt(210, 49);
    const dt = 1 / 60;
    let elapsed = 0;
    let firstExtrude = -1;

    for (let i = 0; i < 40; i++) {
      const prevLayer = p.layer, prevX = p.x;
      const beforeDist = Math.max(Math.abs(h.x.off), Math.abs(h.y.off));
      const res = stepHeadPrint(p, h, WIDTHS, dt, constant(3), false);
      elapsed += dt;
      if (!res.extruding) {
        expect(p.layer).toBe(prevLayer);
        expect(p.x).toBe(prevX);
        expect(res.extrudeDt).toBe(0);
        // Before arrival, offset was still above threshold (or it just started approaching).
        if (i > 0) expect(beforeDist).toBeGreaterThan(APPROACH_EPS);
      } else if (firstExtrude < 0) {
        firstExtrude = elapsed;
        expect(Math.max(Math.abs(h.x.off), Math.abs(h.y.off))).toBeLessThanOrEqual(APPROACH_EPS);
        expect(p.x).toBeGreaterThan(0);
      }
    }

    // Approach from parked takes ~0.2-0.3 s (faster than parking ease).
    expect(EASE_APPROACH).toBeGreaterThan(EASE_PARK);
    expect(firstExtrude).toBeGreaterThanOrEqual(0.18);
    expect(firstExtrude).toBeLessThanOrEqual(0.32);
    expect(p.layer + p.x).toBeGreaterThan(0);
  });

  it('produces the same approach and print progress at 30 fps and 120 fps', () => {
    const run = (fps: number, seconds: number) => {
      const p = pos(20);
      const h = headStateAt(210, 49);
      const steps = Math.round(fps * seconds);
      const dt = seconds / steps;
      const speed = (w: number) => layerSpeed(10, 0, w);
      let last = stepHeadPrint(p, h, WIDTHS, 0, speed, false);
      for (let i = 0; i < steps; i++) last = stepHeadPrint(p, h, WIDTHS, dt, speed, false);
      return { p, h, last };
    };

    for (const total of [0.15, 0.35, 0.7]) {
      const a = run(30, total);
      const b = run(120, total);
      expect(a.p.layer).toBe(b.p.layer);
      expect(a.p.x).toBeCloseTo(b.p.x, 9);
      expect(a.h.approaching).toBe(b.h.approaching);
      // Before any layer-boundary jump, head coordinates also match to machine precision.
      if (a.p.layer === 0) {
        expect(a.last.hx).toBeCloseTo(b.last.hx, 9);
        expect(a.last.hy).toBeCloseTo(b.last.hy, 9);
      }
    }
  });

  it('waits PARK_DELAY before parking between clicks, then approaches on resume', () => {
    const p: PrintPos = { layer: 2, x: 0, work: 0 };
    const [sx, sy] = headTarget(WIDTHS, 2, 0, true);
    const h = headStateAt(sx, sy);
    h.parked = false;
    h.layer = 2;
    h.idle = 0;

    // Brief pause shorter than PARK_DELAY: stays over the bed and resumes immediately.
    stepHeadPrint(p, h, WIDTHS, PARK_DELAY * 0.6, constant(3), false);
    expect(h.parked).toBe(false);
    p.work = 1;
    const quick = stepHeadPrint(p, h, WIDTHS, 1 / 60, constant(3), false);
    expect(quick.extruding).toBe(true);
    expect(p.x).toBeGreaterThan(0);

    // Longer idle (> PARK_DELAY): head parks, and the next click must approach first.
    p.work = 0;
    p.layer = 3;
    p.x = 0;
    for (let i = 0; i < 60; i++) stepHeadPrint(p, h, WIDTHS, 1 / 30, constant(3), false);
    expect(h.parked).toBe(true);
    expect(h.ease).toBe(EASE_PARK);

    p.work = 2;
    const first = stepHeadPrint(p, h, WIDTHS, 1 / 60, constant(3), false);
    expect(first.extruding).toBe(false);
    expect(h.approaching).toBe(true);
    expect(h.ease).toBe(EASE_APPROACH);
    expect(p.x).toBe(0);
  });

  it('keeps steady layer-to-layer ease unchanged and parks immediately on eject', () => {
    const p: PrintPos = { layer: 0, x: 0.9, work: 12 };
    const [sx, sy] = headTarget(WIDTHS, 0, 0.9, true);
    const h = headStateAt(sx, sy);
    h.parked = false;
    h.layer = 0;
    h.idle = 0;

    // Crosses from layer 0 to layer 1 without pausing to approach.
    const nextLayer = stepHeadPrint(p, h, WIDTHS, 0.1, constant(4), false);
    expect(p.layer).toBe(1);
    expect(nextLayer.extruding).toBe(true);
    expect(h.approaching).toBe(false);
    expect(h.ease).toBe(EASE_LAYER);

    // Ejecting parks immediately without waiting for PARK_DELAY.
    stepHeadPrint(p, h, WIDTHS, 0.05, constant(4), true);
    expect(h.parked).toBe(true);
    expect(h.ease).toBe(EASE_PARK);
  });
});

describe('steady frame gate', () => {
  const passed = (fps: number, period: number, frames: number) => {
    const gate = steadyGate(fps), out: number[] = [];
    for (let i = 0; i < frames; i++) if (gate(1000 + i * period)) out.push(i);
    return out;
  };
  const gaps = (frames: number[]) => frames.slice(1).map((f, i) => f - frames[i]);

  it('lets every frame through at 60 Hz and every second one at 120 Hz', () => {
    expect(gaps(passed(60, 1000 / 60, 30)).every(g => g === 1)).toBe(true);
    expect(gaps(passed(60, 1000 / 120, 30)).every(g => g === 2)).toBe(true);
  });

  it('keeps an even spacing where the display period does not divide the frame time', () => {
    for (const hz of [90, 144, 165]) {
      const g = gaps(passed(30, 1000 / hz, 200));
      expect(new Set(g).size).toBe(1);
    }
  });

  it('starts again after the clock goes back', () => {
    const gate = steadyGate(60);
    expect(gate(500)).toBe(true);
    expect(gate(100)).toBe(true);
  });
});
