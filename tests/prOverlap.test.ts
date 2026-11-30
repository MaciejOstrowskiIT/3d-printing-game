import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module used by the GitHub workflow
import { computeOverlaps, MARKER, renderComment } from '../.github/scripts/pr-overlap.mjs';

interface Pr { number: number; title: string; draft: boolean; createdAt: string; files: string[] }
const pr = (number: number, files: string[], over: Partial<Pr> = {}): Pr =>
  ({ number, title: `PR ${number}`, draft: false, createdAt: `2026-11-0${number}T00:00:00Z`, files, ...over });

describe('PR overlap bot', () => {
  it('finds shared files in both directions and ignores unrelated PRs', () => {
    const prs = [pr(1, ['a.ts', 'b.ts']), pr(2, ['b.ts', 'c.ts']), pr(3, ['z.ts'])];
    const o = computeOverlaps(prs);
    expect(o.get(1)).toEqual([{ pr: prs[1], files: ['b.ts'] }]);
    expect(o.get(2)).toEqual([{ pr: prs[0], files: ['b.ts'] }]);
    expect(o.get(3)).toEqual([]);
  });

  it('says nothing to a PR with no shared files, unless a comment already exists', () => {
    const prs = [pr(1, ['a.ts']), pr(2, ['b.ts'])];
    const o = computeOverlaps(prs);
    expect(renderComment(prs[0], o, prs, false)).toBeNull();
    expect(renderComment(prs[0], o, prs, true)).toContain('No shared files');
  });

  it('suggests the oldest PR first and marks drafts', () => {
    const prs = [pr(3, ['x.ts'], { createdAt: '2026-11-01T00:00:00Z' }), pr(2, ['x.ts'], { draft: true, createdAt: '2026-11-02T00:00:00Z' })];
    const text = renderComment(prs[1], computeOverlaps(prs), prs, false)!;
    expect(text.startsWith(MARKER)).toBe(true);
    expect(text).toContain('#3 → #2');
    expect(text).toContain('maintainer decides');
    expect(renderComment(prs[0], computeOverlaps(prs), prs, false)).toContain('(draft) PR 2');
  });

  it('lists at most three files per PR, hot files first, with a count of the rest', () => {
    const files = ['src/z1.ts', 'src/z2.ts', 'src/z3.ts', 'src/ui/store.ts', 'src/a.ts'];
    const prs = [pr(1, files), pr(2, files)];
    const text = renderComment(prs[0], computeOverlaps(prs), prs, false)!;
    expect(text).toContain('`src/ui/store.ts` (often conflicts)');
    expect(text).toContain('+2 more');
    expect(text.indexOf('src/ui/store.ts')).toBeLessThan(text.indexOf('src/a.ts'));
  });

  it('does not count a PR against itself and drops closed PRs from the lists', () => {
    const open = [pr(1, ['a.ts'])]; // #2 was closed: it is no longer in the list the workflow passes
    expect(renderComment(open[0], computeOverlaps(open), open, true)).toContain('No shared files');
  });
});
