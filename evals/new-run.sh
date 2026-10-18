#!/usr/bin/env bash
# Creates a clean project for one skill run: this repo's committed engine, tools and skill, with no
# diagrams, no decisions and no git history, so the model can't copy the example answer.
#   evals/new-run.sh <design-name> <run-id> [runs-dir]
#   e.g. evals/new-run.sh tiny tiny-1   → ../archstory-runs/tiny-1
set -euo pipefail

design=${1:?usage: evals/new-run.sh <design-name> <run-id> [runs-dir]}
run=${2:?usage: evals/new-run.sh <design-name> <run-id> [runs-dir]}
repo=$(cd "$(dirname "$0")/.." && pwd)
dir=${3:-$repo/../archstory-runs}/$run

[ -f "$repo/evals/designs/$design/design.md" ] || { echo "No design evals/designs/$design/design.md" >&2; exit 1; }
[ -e "$dir" ] && { echo "$dir already exists" >&2; exit 1; }
mkdir -p "$dir"

# Committed files only (git archive), then strip project content and anything describing the answer.
git -C "$repo" archive "${ARCHSTORY_REF:-HEAD}" | tar -x -C "$dir"
rm -rf "$dir/examples" "$dir/evals" "$dir/AGENTS.md" "$dir/CLAUDE.md" "$dir/CONTRIBUTING.md" "$dir/.github"
# Keep only the docs the skill reads; the rest describe archstory itself
find "$dir/docs" -type f ! -name authoring-guide.md -delete
mkdir -p "$dir/input" "$dir/diagrams"
cp "$repo/evals/designs/$design/design.md" "$dir/input/design.md"
printf '{\n  "$schema": "./schema/json/decisions.schema.json",\n  "decisions": []\n}\n' > "$dir/decisions.json"
printf '{\n  "$schema": "./schema/json/project.schema.json",\n  "schemaVersion": 2,\n  "title": "Architecture Stories",\n  "order": []\n}\n' > "$dir/project.json"
ln -s "$repo/node_modules" "$dir/node_modules"
# Installs the skill stamped with the package version (replacing the archived symlink), as a real project has it.
node "$dir/bin/archstory.mjs" migrate --root "$dir" >/dev/null
# migrate opened a run; drop it so the model's first command opens the run the eval reads.
rm -rf "$dir/work"

git -C "$dir" init -q
git -C "$dir" add -A
git -C "$dir" -c user.name=archstory -c user.email=archstory@localhost commit -qm "Run $run: $design design, engine at $(git -C "$repo" rev-parse --short "${ARCHSTORY_REF:-HEAD}")"

echo "Run project: $dir"
echo "Next: cd \"$dir\" && claude, then ask it to make story diagrams from input/design.md"
