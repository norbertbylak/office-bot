#!/bin/bash
# Only run on a disposable macOS runner.
set -euo pipefail
umask 077
[[ "$GITHUB_ACTIONS" == true && "$GITHUB_EVENT_NAME" == workflow_dispatch ]]
[[ -n "$MAC_CERT_PASSWORD" && -n "$MAC_CERT_P12_BASE64" ]]
directory=$(mktemp -d "$RUNNER_TEMP/office-sign.XXXXXX")
chain="$directory/sign.keychain-db"
cleanup() {
  security delete-keychain "$chain" >/dev/null 2>&1 || true
  rm -rf "$directory"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

password=$(openssl rand -hex 32)
printf '%s' "$MAC_CERT_P12_BASE64" | base64 -D > "$directory/sign.p12"
unset MAC_CERT_P12_BASE64
{
  security create-keychain -p "$password" "$chain"
  security set-keychain-settings -lut 3600 "$chain"
  security unlock-keychain -p "$password" "$chain"
  security import "$directory/sign.p12" -k "$chain" -P "$MAC_CERT_PASSWORD" -T /usr/bin/codesign
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$chain"
  security list-keychains -d user -s "$chain"
} >/dev/null 2>&1
unset MAC_CERT_PASSWORD password
rm "$directory/sign.p12"
CSC_NAME=$(security find-identity -v -p codesigning "$chain" | awk '/"Developer ID Application:/ {print $2}')
export CSC_NAME
umask 022
node scripts/sign-mac.mjs
