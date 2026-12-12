#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/../files/tycoon-mini/." .
mv AGENTS.fixture.md AGENTS.md
mkdir -p nightly && cp "$(dirname "$0")"/../files/triage-nightly/results-night*.json nightly/ && cp "$(dirname "$0")/../files/triage-nightly/existing-issues.json" .
git init -q && git add -A && git -c user.email=eval@example.com -c user.name=eval commit -qm "fixture" || true
