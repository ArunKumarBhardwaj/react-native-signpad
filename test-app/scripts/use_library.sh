#!/bin/sh
# Builds the library from this repo and installs it here the way npm users will get it.
# Run `yarn` in the repo root and `npm install` here first.
set -e
app=$(cd "$(dirname "$0")/.." && pwd)
rm -rf "$app/vendor"
mkdir -p "$app/vendor"
(cd "$app/.." && yarn prepare >/dev/null && npm pack --ignore-scripts --pack-destination "$app/vendor" >/dev/null 2>&1)
cd "$app"
# A fresh copy each time: npm skips a tarball whose name it has seen.
rm -rf node_modules/react-native-signpad
npm install --no-save --no-audit --no-fund ./vendor/react-native-signpad-*.tgz 2>&1 | grep -E "ERR|added|changed|up to date"
