#!/usr/bin/env bash
set -euo pipefail
umask 022
root=/var/www/ankkaya-portfolio
repo=https://github.com/Ankkaya/ankkaya-portfolio
origin=https://ankkaya.top
sha=${SSH_ORIGINAL_COMMAND:-}
[[ $sha =~ ^[0-9a-f]{40}$ ]] || { echo "Expected a commit SHA" >&2; exit 1; }
cd "$root"
exec 9>.deploy.lock
flock -w 120 9
tag="site-$sha"
target="releases/$sha"
previous=$(readlink current || true)
check_head() {
  local refs
  refs=$(git ls-remote --exit-code "$repo.git" refs/heads/main)
  [[ ${refs%%[[:space:]]*} == "$sha" ]] || { echo "Superseded main commit" >&2; return 1; }
}
check_site() {
  local args=(--resolve ankkaya.top:443:127.0.0.1 -fsS --max-time 10)
  [[ $(curl "${args[@]}" "$origin/release.txt") == "$sha" ]] &&
    curl "${args[@]}" "$origin/universe/" -o /dev/null
}
check_head
if [[ $previous == "$target" ]]; then
  check_site
  echo "Published $sha"
  exit 0
fi
mkdir -p releases
stage=$(mktemp -d "$root/.update.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
if [[ ! -d $target ]]; then
  for file in portfolio.tar.gz portfolio.sha256; do
    curl -fsSL --retry 2 --max-time 180 "$repo/releases/download/$tag/$file" -o "$stage/$file"
  done
  (cd "$stage" && sha256sum --check --status portfolio.sha256)
  mkdir "$stage/site"
  tar -xzf "$stage/portfolio.tar.gz" --no-same-owner -C "$stage/site"
  test "$(cat "$stage/site/release.txt")" = "$sha"
  test -s "$stage/site/universe/index.html"
  test -s "$stage/site/solar/sky-8k.webp"
  mv -T "$stage/site" "$target"
fi
activate() {
  ln -s "$1" "$stage/next"
  mv -Tf "$stage/next" current
}
check_head
activate "$target"
if check_site; then
  echo "Published $sha"
else
  if [[ -n $previous ]]; then activate "$previous"; else unlink current; fi
  echo "Nginx release check failed" >&2
  exit 1
fi
