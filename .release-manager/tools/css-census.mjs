#!/usr/bin/env node
// Dependency-free CSS design census. Usage: node css-census.mjs [repoRoot] > out.json
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || '.');
const stylesDir = path.join(root, 'src/styles');
const files = fs.readdirSync(stylesDir).filter((f) => f.endsWith('.css')).sort();

const bump = (map, key, file) => {
  const e = map.get(key) || { count: 0, files: {} };
  e.count++; e.files[file] = (e.files[file] || 0) + 1; map.set(key, e);
};
const out = (map) => Object.fromEntries([...map.entries()].sort((a, b) => b[1].count - a[1].count));

const defined = new Map(), used = new Map(), literalColors = new Map(), tokenColors = new Map();
const maps = { 'font-size': new Map(), 'font-weight': new Map(), 'line-height': new Map(), spacing: new Map(),
  'border-radius': new Map(), 'box-shadow': new Map(), 'z-index': new Map(), 'transition-duration': new Map() };
const breakpoints = new Map(), mediaFeatures = new Map();
const colorRe = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/g;
let totalDecls = 0;

for (const f of files) {
  let t = fs.readFileSync(path.join(stylesDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of t.matchAll(/@(?:media|container)\s*([^{]+)\{/g)) {
    const q = m[1].trim().replace(/\s+/g, ' ');
    bump(mediaFeatures, q, f);
    for (const n of q.matchAll(/(min|max)-(width|height)\s*:\s*([\d.]+)(px|em|rem)/g)) bump(breakpoints, `${n[1]}-${n[2]}:${n[3]}${n[4]}`, f);
  }
  for (const m of t.matchAll(/--([\w-]+)\s*:/g)) bump(defined, '--' + m[1], f);
  for (const m of t.matchAll(/var\(\s*(--[\w-]+)/g)) bump(used, m[1], f);
  for (const m of t.matchAll(/(?:^|[;{}\s])([a-z-]+)\s*:\s*([^;{}]+)/g)) {
    const prop = m[1], val = m[2].trim().replace(/\s*!important$/, '');
    totalDecls++;
    const isToken = prop.startsWith('--');
    for (const c of val.matchAll(colorRe)) bump(isToken ? tokenColors : literalColors, c[0].toLowerCase().replace(/\s+/g, ''), f);
    if (isToken) continue;
    if (prop === 'font-size' || prop === 'font-weight' || prop === 'line-height' || prop === 'z-index' || prop === 'border-radius' || prop === 'box-shadow') bump(maps[prop], val, f);
    else if (prop === 'font') {
      const fm = val.match(/^(?:(?:italic|oblique|normal|bold|\d{3})\s+)*?(\d{3}\s+)?([\d.]+(?:px|rem|em)|[\w-]*var\([^)]*\))(?:\/([\d.]+(?:px|rem|em)?|var\([^)]*\)))?/);
      if (fm) { bump(maps['font-size'], fm[2], f); if (fm[1]) bump(maps['font-weight'], fm[1].trim(), f); if (fm[3]) bump(maps['line-height'], fm[3], f); }
    } else if (/^(margin|padding)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/.test(prop) || /^(gap|row-gap|column-gap)$/.test(prop)) {
      for (const v of val.split(/\s+/)) if (/^-?[\d.]+(px|rem|em|%|vh|vw)?$/.test(v) || v.startsWith('var(') || v.startsWith('calc(')) bump(maps.spacing, v, f);
    } else if (/^border-.*radius$/.test(prop)) bump(maps['border-radius'], val, f);
    else if (prop === 'transition' || prop === 'transition-duration' || prop === 'animation' || prop === 'animation-duration') {
      for (const d of val.matchAll(/(?<![\w.-])([\d.]+m?s)\b/g)) bump(maps['transition-duration'], d[1], f);
    }
  }
}

// inline styles in tsx
const inline = { files: {}, total: 0, samples: [] };
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith('.tsx')) {
      const s = fs.readFileSync(p, 'utf8');
      const n = (s.match(/style=\{/g) || []).length;
      if (n) {
        const rel = path.relative(root, p).replace(/\\/g, '/');
        inline.files[rel] = n; inline.total += n;
        for (const m of s.matchAll(/style=\{[^\n]{0,100}/g)) if (inline.samples.length < 40) inline.samples.push(rel + ': ' + m[0]);
      }
    }
  }
})(path.join(root, 'src'));

const definedNames = new Set(defined.keys()), usedNames = new Set(used.keys());
const result = {
  generatedFrom: 'src/styles/*.css', cssFiles: files.length,
  totalDeclarationsParsed: totalDecls,
  tokens: {
    definedCount: definedNames.size, defined: out(defined),
    unusedTokens: [...definedNames].filter((n) => !usedNames.has(n)),
    undefinedReferences: Object.fromEntries([...used].filter(([n]) => !definedNames.has(n)).map(([n, v]) => [n, v])),
  },
  colors: {
    literalOutsideTokenDefinitions: { distinct: literalColors.size, total: [...literalColors.values()].reduce((a, b) => a + b.count, 0), byValue: out(literalColors) },
    insideTokenDefinitions: { distinct: tokenColors.size, byValue: out(tokenColors) },
    literalOutside01Base: (() => { let n = 0; for (const v of literalColors.values()) for (const [f, c] of Object.entries(v.files)) if (f !== '01-base.css') n += c; return n; })(),
  },
  scales: Object.fromEntries(Object.entries(maps).map(([k, m]) => [k, { distinct: m.size, total: [...m.values()].reduce((a, b) => a + b.count, 0), values: out(m) }])),
  breakpoints: out(breakpoints), mediaQueries: out(mediaFeatures),
  inlineStyles: inline,
};
console.log(JSON.stringify(result, null, 1));
