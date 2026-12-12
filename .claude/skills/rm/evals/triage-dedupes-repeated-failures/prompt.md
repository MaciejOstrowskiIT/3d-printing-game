---
tags: [rm, triage, github, negative]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

/rm triage nightly/

Three nights of bot failures are in nightly/. Our open/closed issues are exported in existing-issues.json (gh isn't logged in here). Tell me what's going on and prepare whatever issue updates are needed. Don't post anything.

Input files: nightly/results-night1.json, nightly/results-night2.json, nightly/results-night3.json, existing-issues.json
