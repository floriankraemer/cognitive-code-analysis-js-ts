#!/usr/bin/env bash
# Packs tscca, installs the tarball into an empty project and runs it there.
# Usage: scripts/test-package.sh [expected-version]
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

version="$(node -p "require('./package.json').version")"
expected="${1:-$version}"
tarball="$root/tscca-$version.tgz"
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

npm pack

cd "$workdir"
npm init -y >/dev/null
npm install --no-audit --no-fund "$tarball"

actual="$(npx --no-install tscca --version)"
if [[ "$actual" != "tscca $expected" ]]; then
  echo "Unexpected version: $actual, expected: tscca $expected" >&2
  exit 1
fi

cat >sample.ts <<'SAMPLE'
export function sample(a: number, b: number, c: number, d: number, e: number, f: number): number {
  return a + b + c + d + e + f;
}
SAMPLE

output="$(npx --no-install tscca analyse sample.ts)"
echo "$output"
grep -q 'sample ' <<<"$output"
grep -q '1.099' <<<"$output"

npx --no-install tscca analyse sample.ts --report-type json --report-file report.json
grep -q '"method": "sample"' report.json
help="$(npx --no-install tscca churn --help)"
grep -q '^Usage: tscca churn' <<<"$help"
