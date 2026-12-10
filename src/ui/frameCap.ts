/** Frame cap shared by the scene and the counters. Every changed frame makes the browser restyle, lay out and repaint
 *  the page, so the decorative animations draw at most ANIM_FPS times a second, and all on the same time slots: their
 *  updates land in the same display frames instead of each adding frames of its own. */
export const ANIM_FPS = 20;

const SLOT_MS = 1000 / ANIM_FPS;

/** Returns a gate for a requestAnimationFrame loop: true when `now` starts a new slot since the last true. */
export function frameGate(): (now: number) => boolean {
  let last = -1;
  return now => {
    const slot = Math.floor(now / SLOT_MS);
    if (slot === last) return false;
    last = slot;
    return true;
  };
}

/** Gate for an animation that runs on its own (the title screen printer): at most `fps` frames a second, but always
 *  the same number of display frames apart. frameGate's fixed slots drift against a display whose period does not divide
 *  the slot, so it lets through frames 2, 3 or 4 display frames apart and the motion judders; this gate counts from
 *  the last frame it let through, with a margin, so on a 60 Hz display at 60 fps every frame passes, at 120 Hz every
 *  second one. */
export function steadyGate(fps: number): (now: number) => boolean {
  const min = (1000 / fps) * 0.6;
  let last = -Infinity;
  return now => {
    if (now - last < min && now >= last) return false;
    last = now;
    return true;
  };
}
