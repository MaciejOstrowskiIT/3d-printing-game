import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// Vite already supplies PostCSS in the lockfile.
import { list, parse, type Declaration, type Node, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const styles = new URL('../src/styles/', import.meta.url);
const sheets = readdirSync(styles).filter(file => file.endsWith('.css')).sort().map(file => {
  const url = new URL(file, styles);
  return { file, css: parse(readFileSync(url, 'utf8'), { from: fileURLToPath(url) }) };
});

// Keep the paint-only effects the game already uses: fills, borders and the order flash.
// Other motion uses transform or opacity. Shorthands such as background and all are too broad.
const allowed = new Set(['transform', 'opacity', 'background-color', 'border-color', 'box-shadow']);
const property = (name: string) => name.toLowerCase().replace(/^-(?:webkit|moz|o)-/, '');
const time = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?m?s$/;
const timing = /^(?:ease(?:-in|-out|-in-out)?|linear|step-start|step-end|normal|allow-discrete|(?:cubic-bezier|steps|linear|calc|min|max|clamp)\(.*\))$/s;

function transitionProperties(decl: Declaration) {
  return list.comma(decl.value.toLowerCase()).map(item => {
    if (property(decl.prop) === 'transition-property') return item;
    const names = list.space(item).filter(token => !time.test(token) && !timing.test(token));
    // A shorthand with just a duration or easing defaults to all.
    return names.join(' ') || 'all';
  });
}

function describesMotion(decl: Declaration) {
  const name = property(decl.prop);
  if (name === 'transition' || name === 'transition-property') {
    return transitionProperties(decl).some(target => target !== 'none');
  }
  return (name === 'animation' || name === 'animation-name') &&
    list.comma(decl.value.toLowerCase()).some(item => item !== 'none');
}

const pseudoElements = ['', '::before', '::after'];
const reduceQuery = '(prefers-reduced-motion:reduce)';
const reduceScopes = [
  { root: ':root[data-motion=reduced]', media: '' },
  { root: ':root:not([data-motion=full])', media: reduceQuery },
];

function unconditionalMedia(rule: Rule) {
  const parent = rule.parent;
  if (parent?.type === 'root') return '';
  if (parent?.type !== 'atrule' || parent.parent?.type !== 'root') return;
  if (parent.name.toLowerCase() === 'media') return parent.params.toLowerCase().replace(/\s/g, '');
}

describe('stylesheet motion rules', () => {
  it('only animates explicit non-layout properties', () => {
    const violations: string[] = [];
    for (const { file, css } of sheets) {
      css.walkAtRules(/^(?:-webkit-|-moz-|-o-)?keyframes$/i, frames => {
        frames.walkDecls(decl => {
          // Keyframe-level easing controls timing and is never interpolated.
          const name = property(decl.prop);
          if (!allowed.has(name) && name !== 'animation-timing-function') {
            violations.push(file + ':' + decl.source?.start?.line + ' @keyframes ' + frames.params + ' animates ' + decl.prop);
          }
        });
      });
      css.walkDecls(decl => {
        const name = property(decl.prop);
        const location = file + ':' + decl.source?.start?.line;
        if (name === 'transition' || name === 'transition-property') {
          for (const target of transitionProperties(decl)) {
            if (target !== 'none' && !allowed.has(property(target))) {
              violations.push(location + ' ' + name + ' animates ' + target);
            }
          }
        }
        if ((name === 'transition-duration' || name === 'transition-delay') && !list.comma(decl.value.toLowerCase()).every(value =>
          time.test(value) && Number.parseFloat(value) === 0)) {
          // A nonzero duration or delay can activate the default transition-property: all.
          const hasExplicitTarget = decl.parent?.nodes?.some(node => node.type === 'decl' &&
            ['transition', 'transition-property'].includes(property(node.prop)));
          if (!hasExplicitTarget) violations.push(location + ' ' + name + ' needs an explicit property in the same rule');
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('disables animations and transitions globally when motion is reduced', () => {
    const violations: string[] = [];
    const covered = new Map<string, Set<string>>(reduceScopes.map(({ media }) => [media, new Set<string>()]));
    for (const { file, css } of sheets) {
      css.walkRules(rule => {
        const media = unconditionalMedia(rule);
        if (media === undefined) return;
        const disabled = new Set(rule.nodes.flatMap(node => node.type === 'decl' &&
          node.important && node.value.toLowerCase() === 'none' ? [node.prop.toLowerCase()] : []));
        if (!disabled.has('animation') || !disabled.has('transition')) return;
        for (const selector of list.comma(rule.selector)) {
          covered.get(media)?.add(selector.replace(/\s+/g, ' ').replace(/,\s*/g, ','));
        }
      });
      css.walkDecls(decl => {
        if (!describesMotion(decl)) return;
        const location = file + ':' + decl.source?.start?.line;
        if (decl.important) violations.push(location + ' ' + decl.prop + ' can override the reduced-motion reset');
        for (let parent: Node['parent'] = decl.parent; parent; parent = parent.parent) {
          if (parent.type !== 'rule') continue;
          const selector = (parent as Rule).selector.toLowerCase();
          for (const pseudo of selector.match(/::[\w-]+|:(?:first-letter|first-line)\b/g) ?? []) {
            if (!pseudoElements.includes(pseudo)) violations.push(location + ' needs reduced-motion coverage for ' + pseudo);
          }
        }
      });
    }
    // App sets data-motion from the in-game setting or the live OS preference.
    // The media fallback also applies before App sets the attribute and preserves a player's explicit full-motion choice.
    for (const { root, media } of reduceScopes) {
      for (const pseudo of pseudoElements) {
        const selector = ':is(' + root + ',' + root + ' *)' + pseudo;
        if (!covered.get(media)?.has(selector)) violations.push('Missing motion reset for ' + selector + (media ? ' in ' + media : ''));
      }
    }
    expect(violations).toEqual([]);
  });
});
