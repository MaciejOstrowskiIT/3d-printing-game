#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/../files/tycoon-mini/." .
mv AGENTS.fixture.md AGENTS.md
git init -q && git add -A && git -c user.email=eval@example.com -c user.name=eval commit -qm "fixture" || true
cp -R "$(dirname "$0")/../files/resume-state/." .
