#!/usr/bin/env bash
# Povećava verziju aplikacije na JEDNOM mjestu i upisuje je u oba fajla (VERSION i js/app.js).
# Upotreba: scripts/bump-version.sh [minor|major|patch|<tačna verzija npr. 2.0>]     (default: minor)
#   minor: 1.0 -> 1.1      major: 1.7 -> 2.0      patch: 1.1 -> 1.1.1 (hitna ispravka)
set -euo pipefail
cd "$(dirname "$0")/.."
cur=$(tr -d '[:space:]' < VERSION)
IFS=. read -r maj min pat <<< "$cur"; pat=${pat:-0}
case "${1:-minor}" in
  major) maj=$((maj+1)); min=0; pat=0 ;;
  minor) min=$((min+1)); pat=0 ;;
  patch) pat=$((pat+1)) ;;
  [0-9]*) IFS=. read -r maj min pat <<< "$1"; pat=${pat:-0} ;;
  *) echo "Nepoznata vrsta: $1 (minor|major|patch|npr. 2.0)" >&2; exit 1 ;;
esac
new="$maj.$min"; [ "$pat" -gt 0 ] && new="$new.$pat"
printf '%s' "$new" > VERSION
sed -i -E "s/const APP_VERSION = '[0-9.]+'/const APP_VERSION = '$new'/" js/app.js
grep -q "const APP_VERSION = '$new'" js/app.js || { echo "Greška: APP_VERSION nije ažuriran" >&2; exit 1; }
# Cache-busting: svaki lokalni JS/CSS u index.html nosi ?v=<verzija>, pa pregledač/SW nikad ne mogu
# poslužiti staru verziju fajla uz novi index.html (uzrok "stalno je dostupna nova verzija").
sed -i -E "s#((src|href)=\"(js/[^\"?]+\\.js|css/[^\"?]+\\.css|idb-helper\\.js|data-sync\\.js))(\\?v=[0-9.]+)?\"#\\1?v=$new\"#g" index.html
echo "$cur -> $new"
