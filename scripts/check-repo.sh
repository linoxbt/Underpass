#!/usr/bin/env bash
# Repository hygiene. Runs as a git hook and by hand:
#   scripts/check-repo.sh pre-commit        staged files (names, secrets, wording) and the committer
#   scripts/check-repo.sh commit-msg FILE   the commit message
#   scripts/check-repo.sh pre-push          formatting and the README, the CI steps that fail fastest
#   scripts/check-repo.sh all               every tracked file and every commit in history
#   scripts/check-repo.sh install           point .git/hooks at this script
# Exits 1 on the first rule broken, naming the file and line.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

NAME="linoxbt"
EMAIL="97504279+linoxbt@users.noreply.github.com"
fail() { echo "check-repo: $*" >&2; exit 1; }

# Files that hold notes to self rather than product.
BANNED_NAMES='(^|/)(SPEC|HANDOFF|NOTES|STATUS|PROBES|AUDIT|QUESTIONS|DECISIONS|TODO)[^/]*$'
# Words that describe the process instead of the product, and empty praise. "unlock" is a
# product term here (the vault key is derived from the signed "Unlock Underpass" message) and
# stays allowed.
BANNED_WORDS='\b(spec|specs|milestone|milestones|phase [0-9]+|probe|probes|handoff|seamless|seamlessly|leverage|empower|cutting-edge|revolutionary|game-changing|robust|next-generation|tax-free|risk-free)\b'
ATTRIBUTION='Co-authored-by|Generated with|Claude|Anthropic|🤖'
# In commit messages, any case: trailers and session links as well as names.
ATTRIBUTION_MSG='co-authored-by|generated with|claude|anthropic|🤖'
# Private keys, API tokens and JWTs (the 1Click key is one).
SECRETS='-----BEGIN [A-Z ]*PRIVATE KEY|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|xox[bp]-[A-Za-z0-9-]{10,}|eyJhbGciOi[A-Za-z0-9_-]{10,}|PRIVATE_KEY *= *0x[0-9a-fA-F]{64}|[Pp]rivate key: *(0x)?[0-9a-fA-F]{64}|[Ss]eed phrase: *[a-z]+ [a-z]+|"(key|privateKey|private_key|secret|mnemonic)" *: *"(0x)?[0-9a-fA-F]{64}"|"mnemonic" *: *"[a-z]+ [a-z]+'
# Zcash spending and viewing keys, WIF private keys, and keys or seed phrases set in code.
SECRETS="$SECRETS"'|secret-extended-key-main1[0-9a-z]{20,}|zxviews1[0-9a-z]{20,}|uview1[0-9a-z]{20,}|uivk1[0-9a-z]{20,}|\b[KL][1-9A-HJ-NP-Za-km-z]{51}\b'"|(privateKey|private_key|secretKey)['\"]? *[:=] *['\"]0x[0-9a-fA-F]{64}|(mnemonic|seedPhrase|seed_phrase|seedWords)['\"]? *[:=] *['\"][a-z]+( [a-z]+){11,}"
# The owner's private addresses are matched from a file git never tracks or pushes
# (.git/info/private-patterns, one extended regex per line), so the repo doesn't publish them.
PRIVATE_FILE="$(git rev-parse --git-path info/private-patterns)"
if [[ -s "$PRIVATE_FILE" ]]; then
  SECRETS="$SECRETS|$(grep -v '^[[:space:]]*\(#\|$\)' "$PRIVATE_FILE" | paste -sd'|' -)"
fi
# Wallet, key and seed files never enter git, whatever they hold.
KEY_FILES='(^|/)(wallet\.json|recipient2?\.txt|.*[-_.](key|keys|seed|mnemonic)\.(txt|json)|.*test-wallets.*|.*\.keystore)$'
# Prose only (Markdown, code spans removed): "gate" is a process word, and short labels
# like M1 or G2 are internal names. Code keeps its identifiers (the "gated" step is stored
# in users' vaults).
PROSE_WORDS='\b(gate|gates|gated|gating)\b'
PROSE_LABELS='(?<![-/.#\w])[A-Z][0-9]{1,2}(?![\w-])'
# Prose and code the words rule reads. Run records and the lockfile are data, not prose.
WORDS_IN='\.(md|ts|tsx|mts|mjs|cjs|vue)$'
SKIP='^(pnpm-lock\.yaml|evidence/runs/|scripts/check-repo\.sh$)'

# Where check_files reads file contents from: the working tree, or (pre-commit) a copy of
# the staged index, so what is checked is what the commit will hold.
SRC_ROOT=""

check_files() {
  local files=("$@") f name
  for name in "${files[@]}"; do
    f="${SRC_ROOT:+$SRC_ROOT/}$name"
    [[ -f "$f" ]] || continue
    [[ "$name" =~ $SKIP ]] && continue
    if [[ "$name" =~ $BANNED_NAMES ]]; then fail "$name: file name looks like a working note"; fi
    if [[ "$(basename "$name")" =~ ^\.env ]] && [[ "$(basename "$name")" != ".env.example" ]]; then
      fail "$name: .env files stay out of git"
    fi
    if [[ "$name" =~ $KEY_FILES ]]; then fail "$name: wallet, key and seed files stay out of git"; fi
    if grep -n -I -E -- "$SECRETS" "$f" >/dev/null 2>&1; then
      fail "$name:$(grep -n -I -E -- "$SECRETS" "$f" | head -1 | cut -d: -f1): looks like a secret or a private address"
    fi
    # Binary files (screenshots, video, PDFs) can carry text in their metadata.
    if ! grep -q -I '' "$f" 2>/dev/null && [[ -s "$f" ]] && command -v strings >/dev/null; then
      if strings -n 8 "$f" | grep -q -E -- "$SECRETS"; then
        fail "$name: a binary file holds text that looks like a secret or a private address"
      fi
    fi
    if grep -n -I -E -- "$ATTRIBUTION" "$f" >/dev/null 2>&1; then
      fail "$name:$(grep -n -I -E -- "$ATTRIBUTION" "$f" | head -1 | cut -d: -f1): attribution text"
    fi
    if [[ "$name" =~ $WORDS_IN ]] && [[ ! "$name" =~ \.test\.ts$ ]]; then
      local hit
      hit=$(grep -n -I -i -o -P -- "$BANNED_WORDS" "$f" | head -1 || true)
      [[ -n "$hit" ]] && fail "$name:${hit%%:*}: \"${hit#*:}\" describes the process or is empty praise"
    fi
    if [[ "$name" =~ \.md$ ]]; then
      local prose
      # Code spans and fenced blocks are code, not prose.
      prose=$(awk '/^ *```/{c=!c; print ""; next} {print c ? "" : $0}' "$f" | sed -E 's/`[^`]*`//g')
      hit=$(grep -n -i -o -P -- "$PROSE_WORDS" <<<"$prose" | head -1 || true)
      [[ -n "$hit" ]] && fail "$name:${hit%%:*}: \"${hit#*:}\" is a process word; say what waits for what"
      hit=$(grep -n -o -P -- "$PROSE_LABELS" <<<"$prose" | head -1 || true)
      [[ -n "$hit" ]] && fail "$name:${hit%%:*}: \"${hit#*:}\" is an internal label; name the thing"
    fi
  done
  return 0
}

check_identity() {
  local who
  who=$(git var GIT_AUTHOR_IDENT | sed 's/ [0-9]* [-+][0-9]*$//')
  [[ "$who" == "$NAME <$EMAIL>" ]] || fail "author is $who, not $NAME <$EMAIL>"
  who=$(git var GIT_COMMITTER_IDENT | sed 's/ [0-9]* [-+][0-9]*$//')
  [[ "$who" == "$NAME <$EMAIL>" ]] || fail "committer is $who, not $NAME <$EMAIL>"
}

case "${1:-all}" in
  pre-commit)
    check_identity
    mapfile -t staged < <(git diff --cached --name-only --diff-filter=ACMR)
    if ((${#staged[@]})); then
      SRC_ROOT=$(mktemp -d)
      trap 'rm -rf "$SRC_ROOT"' EXIT
      git checkout-index --prefix="$SRC_ROOT/" -- "${staged[@]}"
    fi
    check_files "${staged[@]}"
    ;;
  commit-msg)
    msg="${2:?commit-msg needs the message file}"
    check_identity
    if grep -v '^#' "$msg" | grep -i -E -- "$ATTRIBUTION_MSG" >/dev/null; then fail "commit message has attribution text"; fi
    if grep -v '^#' "$msg" | grep -i -P -- "$BANNED_WORDS|$PROSE_WORDS" >/dev/null; then
      fail "commit message describes the process; say what the product does"
    fi
    ;;
  pre-push)
    pnpm -s format:check >/dev/null 2>&1 || fail "formatting differs; run pnpm format"
    node scripts/fill-readme.mjs --check >/dev/null || fail "README is out of date; run pnpm readme"
    ;;
  all)
    mapfile -t tracked < <(git ls-files)
    check_files "${tracked[@]}"
    # Every commit is the owner's: made locally as linoxbt, or on github.com under the same email.
    bad=$(git log --format='%h %ae %ce' | awk -v e="$EMAIL" '$2 != e || ($3 != e && $3 != "noreply@github.com")' | head -1)
    [[ -z "$bad" ]] || fail "commit $bad is not the owner's"
    if git log --format=%B | grep -i -E -- "$ATTRIBUTION_MSG" >/dev/null; then fail "a commit message has attribution text"; fi
    # A secret removed from the tree stays in history: check every line ever added. This file
    # names the patterns, so it is left out.
    hit=$(git log -p --format='commit %h' -- . ':(exclude)scripts/check-repo.sh' |
      awk '/^commit /{c=$2} /^\+[^+]/{print c": "$0}' | grep -m1 -E -- "$SECRETS" | cut -c1-80 || true)
    [[ -z "$hit" ]] || fail "history: ${hit%%:*} added a line that looks like a secret or a private address"
    if grep -q -E -- "$SECRETS" < <(git log --format=%B); then fail "a commit message holds a secret or a private address"; fi
    echo "check-repo: ${#tracked[@]} files and $(git rev-list --count HEAD) commits clean"
    ;;
  install)
    for h in pre-commit commit-msg pre-push; do
      printf '#!/usr/bin/env bash\nexec "$(git rev-parse --show-toplevel)/scripts/check-repo.sh" %s "$@"\n' "$h" > ".git/hooks/$h"
      chmod +x ".git/hooks/$h"
    done
    echo "check-repo: hooks installed"
    ;;
  *) fail "unknown mode ${1}" ;;
esac
