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
  local attempt refs
  for attempt in 1 2 3; do
    if refs=$(timeout 25s git -c http.version=HTTP/1.1 ls-remote --exit-code "$repo.git" refs/heads/main); then
      [[ ${refs%%[[:space:]]*} == "$sha" ]] || { echo "Superseded main commit" >&2; return 1; }
      return 0
    fi
    echo "GitHub main lookup failed (attempt $attempt/3)" >&2
    if (( attempt < 3 )); then sleep "$attempt"; fi
  done
  return 1
}
check_site() {
  local args=(--resolve ankkaya.top:443:127.0.0.1 -fsS --max-time 10)
  [[ $(curl "${args[@]}" "$origin/release.txt") == "$sha" ]] &&
    curl "${args[@]}" "$origin/" -o /dev/null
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
    curl --http1.1 -fsSL --retry 2 --retry-all-errors --connect-timeout 10 --max-time 45 \
      "$repo/releases/download/$tag/$file" -o "$stage/$file"
  done
  (cd "$stage" && sha256sum --check --status portfolio.sha256)
  mkdir "$stage/site"
  tar -xzf "$stage/portfolio.tar.gz" --no-same-owner -C "$stage/site"
  test "$(cat "$stage/site/release.txt")" = "$sha"
  test -s "$stage/site/index.html"
  if [[ -f "$stage/site/portfolio-assets.json" ]]; then
    python3 - "$stage/site" <<'PY'
import hashlib
import json
import re
import sys
from pathlib import Path

site = Path(sys.argv[1])
manifest = site / "portfolio-assets.json"
cache = Path("/opt/ankkaya-portfolio/assets")
for entry in json.loads(manifest.read_text()):
    name, digest = entry["filename"], entry["hash"]
    if not re.fullmatch(r"[a-f0-9]{64}", digest) or any(part in ("", ".", "..") for part in name.split("/")):
        sys.exit("Invalid asset manifest")
    blob = cache / digest
    if not blob.is_file() or hashlib.sha256(blob.read_bytes()).hexdigest() != digest:
        sys.exit(f"Sync the committed public asset from the local checkout: {name}")
    dest = site / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.symlink_to(blob)
manifest.unlink()
PY
  fi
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
