#!/usr/bin/env bash
# Merges the boilerplate's latest master into the current branch of a site
# repository built from it. Used by .github/workflows/sync-from-boilerplate.yml;
# can also be run by hand from the site repo's root.
#
# Usage: scripts/sync-from-boilerplate.sh <boilerplate-git-url> [branch]
#
# Conflicts in files the site owns are resolved automatically in the site's
# favour. List those files, one path per line, in `.github/site-owned-files`
# (e.g. README.md, or a boilerplate file the site deleted on purpose).
# Any other conflict stops the script with exit code 1, for a manual merge.
#
# Exit codes: 0 = merged (new commit), 3 = already up to date, 1 = needs a manual merge.
set -euo pipefail

readonly BOILERPLATE_URL="${1:?Usage: sync-from-boilerplate.sh <boilerplate-git-url> [branch]}"
readonly BOILERPLATE_BRANCH="${2:-master}"
readonly SITE_OWNED_FILES_LIST=".github/site-owned-files"

git fetch --quiet "$BOILERPLATE_URL" "$BOILERPLATE_BRANCH"

if git merge-base --is-ancestor FETCH_HEAD HEAD; then
  echo "Already up to date with the boilerplate."
  exit 3
fi

if git merge --no-edit --no-ff FETCH_HEAD -m "Merge boilerplate/$BOILERPLATE_BRANCH"; then
  echo "Merged the boilerplate cleanly."
  exit 0
fi

# Resolve conflicts in site-owned files: keep the site's version, or keep the
# file deleted if the site deleted it.
site_owned_files=()
if [[ -f "$SITE_OWNED_FILES_LIST" ]]; then
  while IFS= read -r listed_path; do
    [[ -n "$listed_path" && "$listed_path" != \#* ]] && site_owned_files+=("$listed_path")
  done < "$SITE_OWNED_FILES_LIST"
fi

unresolved_files=()
while IFS= read -r conflicted_path; do
  is_site_owned=false
  for site_owned_path in "${site_owned_files[@]+"${site_owned_files[@]}"}"; do
    [[ "$conflicted_path" == "$site_owned_path" ]] && is_site_owned=true
  done
  if ! $is_site_owned; then
    unresolved_files+=("$conflicted_path")
  elif git cat-file -e "HEAD:$conflicted_path" 2>/dev/null; then
    git checkout --ours -- "$conflicted_path" && git add -- "$conflicted_path"
    echo "Kept the site's version of $conflicted_path"
  else
    git rm --quiet -- "$conflicted_path"
    echo "Kept $conflicted_path deleted (the site removed it)"
  fi
done < <(git diff --name-only --diff-filter=U)

if (( ${#unresolved_files[@]} > 0 )); then
  git merge --abort
  echo "Needs a manual merge; conflicts in: ${unresolved_files[*]}" >&2
  exit 1
fi

git commit --quiet --no-edit
echo "Merged the boilerplate; site-owned conflicts resolved."
