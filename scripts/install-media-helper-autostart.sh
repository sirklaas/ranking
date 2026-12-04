#!/bin/zsh
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NODE_BIN="$(which node)"
PLIST="$HOME/Library/LaunchAgents/eu.pinkmilk.ranking-media.plist"
APP="$HOME/Applications/RankingMediaStarter.app"

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Applications"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>eu.pinkmilk.ranking-media</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${REPO_DIR}/scripts/local-media-server.mjs</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/ranking-media.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/ranking-media.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

rm -rf "$APP"
osacompile -o "$APP" -e '
on open location this_URL
  do shell script "UID_NUM=$(id -u); launchctl kickstart -k gui/$UID_NUM/eu.pinkmilk.ranking-media 2>/dev/null || launchctl bootstrap gui/$UID_NUM ~/Library/LaunchAgents/eu.pinkmilk.ranking-media.plist 2>/dev/null || true"
end open location
on run
  do shell script "UID_NUM=$(id -u); launchctl kickstart -k gui/$UID_NUM/eu.pinkmilk.ranking-media 2>/dev/null || launchctl bootstrap gui/$UID_NUM ~/Library/LaunchAgents/eu.pinkmilk.ranking-media.plist 2>/dev/null || true"
end run
'
/usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string eu.pinkmilk.ranking-media-starter" "$APP/Contents/Info.plist" 2>/dev/null || /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier eu.pinkmilk.ranking-media-starter" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Add :LSUIElement bool true" "$APP/Contents/Info.plist" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes array" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0 dict" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLName string RankingMediaStarter" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string ranking-media" "$APP/Contents/Info.plist"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP"

sleep 1
echo "Installed eu.pinkmilk.ranking-media LaunchAgent + ranking-media:// handler."
curl -s http://127.0.0.1:4322/health && echo ""
