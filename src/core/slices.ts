import type { Ctx } from './ctx';
import type { GameState } from './state';

/** Feature slices: one file per feature in src/core/slices/ (picked up by glob, in file-name order). A slice owns its
 *  state fields, their defaults, their save validation and its per-tick system, so adding a feature never edits the
 *  shared lists in state.ts, saveValidation.ts and game.ts (the lines every parallel PR used to conflict on).
 *
 *  A slice file exports any of:
 *  - `declare module '../slices' { interface SliceState { myField: number } }`: its fields (merged into GameState);
 *  - `defaults(): Pick<GameState, 'myField'>`: a fresh default for each new state (objects and arrays must be new);
 *  - `validate(s): boolean`: a save check beyond the generic number/boolean one;
 *  - `system(s, dt, ctx)`: runs every tick after the core systems, in slice file-name order. */

/** Fields contributed by the slices. GameState extends it; each slice adds its own fields by module augmentation. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SliceState {}

export interface Slice {
  defaults?: () => Partial<GameState>;
  validate?: (s: GameState) => boolean;
  system?: (s: GameState, dt: number, ctx: Ctx) => void;
}

// import.meta.glob exists only under Vite. Playwright specs import this file through createState() in plain Node,
// where there are no slices to load: the app fills the missing fields from its own defaults when it loads the save.
let modules: Record<string, Slice> = {};
try { modules = import.meta.glob<Slice>('./slices/*.ts', { eager: true }); } catch { /* not running under Vite */ }
const slices: Slice[] = Object.keys(modules).sort().map(k => modules[k]);

export const sliceDefaults = (): Partial<GameState> => Object.assign({}, ...slices.map(s => s.defaults?.()));
export const validSlices = (s: GameState): boolean => slices.every(x => !x.validate || x.validate(s));
export const sliceSystems = slices.flatMap(s => (s.system ? [s.system] : []));
