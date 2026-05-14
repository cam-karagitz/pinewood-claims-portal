#!/usr/bin/env bash
# Re-create the two demo PRs from scratch. Run from the repo root.
#
#   PR "advisory" — vuln + default workflow → green check, comments only
#   PR "gated"    — vuln + merge-gate step  → red check, merge blocked
#
# Safe to re-run: force-pushes the branches and re-opens any closed PRs.
set -euo pipefail

REPO="${1:-cam-karagitz/pinewood-claims-portal}"
ADVISORY_BRANCH="add-vehicle-lookup"
GATED_BRANCH="add-vehicle-lookup-gated"

echo "→ Repo: $REPO"
git fetch origin

ensure_pr() {
  local branch="$1" title="$2" body="$3"
  local num
  num=$(gh pr list --repo "$REPO" --head "$branch" --state all --json number,state \
        --jq '.[] | select(.state != "MERGED") | .number' | head -1 || true)
  if [ -z "$num" ]; then
    echo "→ Opening new PR for $branch"
    gh pr create --repo "$REPO" --base main --head "$branch" --title "$title" --body "$body"
  else
    state=$(gh pr view "$num" --repo "$REPO" --json state --jq '.state')
    if [ "$state" = "CLOSED" ]; then
      echo "→ Reopening PR #$num for $branch"
      gh pr reopen "$num" --repo "$REPO"
    else
      echo "→ PR #$num for $branch is already open"
    fi
  fi
}

# Re-push both branches from local refs (or remote-tracking if local doesn't exist)
for b in "$ADVISORY_BRANCH" "$GATED_BRANCH"; do
  if git show-ref --verify --quiet "refs/heads/$b"; then
    echo "→ Pushing local $b"
    git push origin "$b" --force-with-lease
  elif git show-ref --verify --quiet "refs/remotes/origin/$b"; then
    echo "→ Branch $b only exists on remote, leaving as-is"
  else
    echo "✗ Branch $b not found locally or on origin. Re-create it manually."
    exit 1
  fi
done

ensure_pr "$ADVISORY_BRANCH" \
  "Add vehicle lookup endpoints for adjuster desk client" \
  "Adds GET /vehicles/search and GET /vehicles/decode/:vin. Default security review workflow — advisory only."

ensure_pr "$GATED_BRANCH" \
  "Add vehicle lookup endpoints — with merge gate" \
  "Same endpoints, plus a merge-gate workflow step that fails the check on HIGH-severity findings."

echo
echo "Done. PRs:"
gh pr list --repo "$REPO" --state open
echo
echo "If a workflow run is missing, push an empty commit to retrigger:"
echo "  git commit --allow-empty -m 'retrigger' && git push"
