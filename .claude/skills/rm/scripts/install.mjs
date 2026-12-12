#!/usr/bin/env node
// Install the Release Manager skill and its subagents.
//   node install.mjs --project <repoRoot>   copy skill to <repo>/.claude/skills/rm and agents to <repo>/.claude/agents
//   node install.mjs --global               copy skill to ~/.claude/skills/rm and agents to ~/.claude/agents
//   node install.mjs --agents-only [--project <repoRoot> | --global]
// Never overwrites an existing agent file that differs, unless --force. Prints what it did.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const a = process.argv.slice(2);
const has = (f) => a.includes(f);
const pi = a.indexOf('--project');
const base = has('--global') ? join(homedir(), '.claude') : pi >= 0 ? join(resolve(a[pi + 1] || '.'), '.claude') : null;
if (!base) { console.error('usage: install.mjs (--project <repoRoot> | --global) [--agents-only] [--force]'); process.exit(2); }

const report = [];
if (!has('--agents-only')) {
  const target = join(base, 'skills', 'rm');
  if (resolve(target) === skillDir) report.push(`skill already at ${target}`);
  else {
    cpSync(skillDir, target, { recursive: true, filter: (src) => !/[\\/](evals|node_modules)([\\/]|$)/.test(src.slice(skillDir.length)) });
    report.push(`skill copied to ${target}`);
  }
}
const agentsSrc = join(skillDir, 'agents');
const agentsDst = join(base, 'agents');
mkdirSync(agentsDst, { recursive: true });
for (const f of readdirSync(agentsSrc).filter((x) => x.endsWith('.md'))) {
  const dst = join(agentsDst, f);
  if (existsSync(dst) && readFileSync(dst, 'utf8') !== readFileSync(join(agentsSrc, f), 'utf8') && !has('--force')) { report.push(`kept existing (differs) ${dst} — use --force to replace`); continue; }
  copyFileSync(join(agentsSrc, f), dst);
  report.push(`agent ${f} → ${agentsDst}`);
}
console.log(report.join('\n'));
console.log('Restart Claude Code or run /agents to load new agents.');
