import { BRANCHES, NODE, prereqs, TREE } from '../../../content/tree';

/** Where the nodes of one branch sit, in node widths (x) and rows (depth). Computed once from the content: a node keeps
 *  its place whatever is unlocked, so nothing in the tree moves during the game. */
export interface BranchLayout {
  x: Record<string, number>;
  /** Row of each node, from 1; row 0 is the branch header. */
  depth: Record<string, number>;
  /** The deepest prerequisite in the same branch; nodes without one grow from the branch header. */
  parent: Record<string, string | undefined>;
  headX: number;
  /** Leftmost and rightmost used x per row: neighbouring subtrees and branches are packed by these outlines. */
  left: number[];
  right: number[];
  rows: number;
}

/** A branch header is wider than a node: half of the extra width, in node widths. */
const HEAD_EXTRA = 0.28;
const BRANCH_GAP = 1.06;

/** How far `next` has to move right to clear the outline of what is already placed. */
function clearance(right: number[], left: number[], gap: number): number {
  const shifts = left.flatMap((x, row) => (right[row] === undefined ? [] : [right[row] + gap - x]));
  return shifts.length ? Math.max(...shifts) : 0;
}

function merge(target: number[], from: number[], shift: number, pick: (a: number, b: number) => number) {
  from.forEach((x, row) => { target[row] = target[row] === undefined ? x + shift : pick(target[row], x + shift); });
}

export function layoutBranch(col: number): BranchLayout {
  const nodes = TREE.filter(n => n.col === col).sort((a, b) => a.row - b.row);
  const depth: Record<string, number> = {}, parent: Record<string, string | undefined> = {};
  const children: Record<string, string[]> = { '': [] };
  for (const n of nodes) {
    const own = prereqs(n).filter(id => NODE[id].col === col && depth[id]).sort((a, b) => depth[b] - depth[a]);
    parent[n.id] = own[0];
    depth[n.id] = own[0] ? depth[own[0]] + 1 : 1;
    (children[own[0] ?? ''] ??= []).push(n.id);
  }
  const place = (id: string, row: number) => {
    const x: Record<string, number> = {}, left: number[] = [], right: number[] = [];
    const kids = children[id] ?? [];
    for (const kid of kids) {
      const sub = place(kid, row + 1);
      const shift = clearance(right, sub.left, 1);
      for (const k in sub.x) x[k] = sub.x[k] + shift;
      merge(left, sub.left, shift, Math.min);
      merge(right, sub.right, shift, Math.max);
    }
    const own = kids.length ? (x[kids[0]] + x[kids[kids.length - 1]]) / 2 : 0;
    x[id] = left[row] = right[row] = own;
    return { x, left, right };
  };
  const t = place('', 0);
  const min = Math.min(...Object.values(t.x));
  const { '': head, ...x } = Object.fromEntries(Object.entries(t.x).map(([id, v]) => [id, v - min]));
  return { x, depth, parent, headX: head, left: t.left.map(v => v - min), right: t.right.map(v => v - min), rows: Math.max(...Object.values(depth)) };
}

export const BRANCH_LAYOUT: BranchLayout[] = BRANCHES.map((_, col) => layoutBranch(col));

export interface TreePlan { offset: Record<number, number>; /** Distance between the outermost nodes, in node widths. */ span: number; rows: number }

/** Puts branches side by side, as close as their outlines allow. */
export function planBranches(cols: number[]): TreePlan {
  const offset: Record<number, number> = {}, right: number[] = [];
  if (cols.length === 1) {
    const only = BRANCH_LAYOUT[cols[0]];
    return { offset: { [cols[0]]: 0 }, span: Math.max(...only.right), rows: only.rows };
  }
  for (const col of cols) {
    const l = BRANCH_LAYOUT[col];
    const left = l.left.map((x, row) => (row ? x : x - HEAD_EXTRA));
    offset[col] = right.length ? clearance(right, left, BRANCH_GAP) : Math.max(0, -Math.min(...left));
    merge(right, l.right.map((x, row) => (row ? x : x + HEAD_EXTRA)), offset[col], Math.max);
  }
  return { offset, span: Math.max(0, ...right), rows: Math.max(0, ...cols.map(c => BRANCH_LAYOUT[c].rows)) };
}

/** A connector: down from the parent, along a line just above the child, down into the child. */
export function elbow(x1: number, y1: number, x2: number, y2: number): string {
  if (Math.abs(x2 - x1) < 1) return `M${x1} ${y1}V${y2}`;
  const bus = y2 - 14, r = Math.min(10, Math.abs(x2 - x1) / 2), s = Math.sign(x2 - x1);
  return `M${x1} ${y1}V${bus - r}q0 ${r} ${s * r} ${r}H${x2 - s * r}q${s * r} 0 ${s * r} ${r}V${y2}`;
}
