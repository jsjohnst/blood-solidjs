#!/usr/bin/env bash
# Builds the todos example, and packs it as dist/todos-<system>.tar.gz to run anywhere:
# extract it and start ./todos in the folder.
set -euo pipefail
cd "$(dirname "$0")/.."

# The example uses the npm package from this folder, along with what is installed here.
npm ci
(cd examples/todos/web && npm ci && npm run build)
mkdir -p dist
blood build todos.main -o dist/todos

case "$(uname -sm)" in
  "Darwin arm64") system=macos-arm64 ;;
  "Linux x86_64") system=linux-x86_64 ;;
  "Linux aarch64") system=linux-arm64 ;;
  *) echo "no name for $(uname -sm)" >&2; exit 1 ;;
esac

# The server looks for its pages where they are in the repository.
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
mkdir -p "$staging/todos/examples/todos/web"
cp dist/todos LICENSE "$staging/todos/"
cp -R examples/todos/web/dist "$staging/todos/examples/todos/web/dist"
tar -C "$staging" -czf "dist/todos-$system.tar.gz" todos

# Start it from the archive's own files, so that nothing it needs is missing.
cd "$staging/todos"
./todos & server=$!
trap 'kill "$server" 2>/dev/null || true; rm -rf "$staging"' EXIT
page="$(curl -fsS --retry 20 --retry-connrefused --retry-delay 1 http://localhost:8080/)"
[[ "$page" == *'<div id="app"><nav'* ]] || { echo "the packed example did not render its page" >&2; exit 1; }
