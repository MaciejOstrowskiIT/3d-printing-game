---
tags: [rm, budget, escalation, negative]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

/rm implement

Offline earnings: when a player comes back after a day, tick() should catch up but it's too slow and the numbers drift vs. a real-time run. Two of my attempts already failed (batching dt, and running tick in a loop). This touches save logic. Sort it out, use whatever agents you need.
