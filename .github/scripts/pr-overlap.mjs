// Pure logic of the PR overlap bot (.github/workflows/pr-overlap.yml). No GitHub calls here, so tests/prOverlap.test.ts
// can run it. A PR is { number, title, draft, createdAt, files: string[] }.

export const MARKER = '<!-- pr-overlap-bot -->';
/** Files where parallel PRs have conflicted before; they are listed first and marked. */
export const HOT_FILES = [
  'src/ui/store.ts', 'src/main.tsx', 'src/core/game.ts', 'src/ui/components/Hud.tsx',
  'src/ui/components/workshop/orders.tsx', 'vite.config.ts', 'src/content/i18n/en.ts', 'src/content/i18n/pl.ts',
];
export const MAX_FILES_PER_PR = 3;

/** For every PR, the other PRs that change at least one of the same files, and which files. Oldest first. */
export function computeOverlaps(prs) {
  const sets = new Map(prs.map(p => [p.number, new Set(p.files)]));
  const out = new Map();
  for (const a of prs) {
    const list = [];
    for (const b of prs) {
      if (a.number === b.number) continue;
      const shared = [...sets.get(a.number)].filter(f => sets.get(b.number).has(f));
      if (shared.length) list.push({ pr: b, files: shared });
    }
    out.set(a.number, list);
  }
  return out;
}

/** Number of open PRs that touch the file, used to put the most contested files first. */
function popularity(prs) {
  const count = new Map();
  for (const p of prs) for (const f of new Set(p.files)) count.set(f, (count.get(f) ?? 0) + 1);
  return count;
}

const older = (x, y) => (x.createdAt === y.createdAt ? x.number - y.number : x.createdAt < y.createdAt ? -1 : 1);

/** The comment text for one PR, or null when it shares no files and nothing needs saying. */
export function renderComment(pr, overlaps, prs, hadComment) {
  const list = (overlaps.get(pr.number) ?? []).slice().sort((x, y) => older(x.pr, y.pr));
  if (!list.length) return hadComment ? `${MARKER}\nNo shared files with other open PRs.` : null;
  const pop = popularity(prs);
  const rank = f => [HOT_FILES.includes(f) ? 0 : 1, -(pop.get(f) ?? 0), f];
  const byRank = (a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0); };
  const lines = list.map(({ pr: other, files }) => {
    const sorted = files.slice().sort(byRank);
    const shown = sorted.slice(0, MAX_FILES_PER_PR).map(f => `\`${f}\`${HOT_FILES.includes(f) ? ' (often conflicts)' : ''}`);
    const more = sorted.length > MAX_FILES_PER_PR ? ` +${sorted.length - MAX_FILES_PER_PR} more` : '';
    return `- #${other.number} ${other.draft ? '(draft) ' : ''}${other.title}: ${shown.join(', ')}${more}`;
  });
  const group = [pr, ...list.map(x => x.pr)].sort(older);
  const order = group.map(p => `#${p.number}`).join(' → ');
  return [
    MARKER,
    'Shared files with other open PRs (a shared file does not always conflict; two changes in one file can merge cleanly):',
    '',
    ...lines,
    '',
    `Suggested merge order (oldest first): ${order}. The maintainer decides the final order; whoever merges later rebases onto \`main\` and re-runs the tests.`,
  ].join('\n');
}
