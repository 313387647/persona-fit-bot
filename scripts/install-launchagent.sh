#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="${PERSONA_FIT_LAUNCH_LABEL:-com.persona-fit-bot}"
PLIST_DIR="$HOME/Library/LaunchAgents"
PLIST_FILE="$PLIST_DIR/$LABEL.plist"
LOG_DIR="$ROOT_DIR/logs"
NPM_BIN="$(command -v npm || true)"

if [[ -z "$NPM_BIN" ]]; then
  echo "npm was not found. Install Node.js first, then rerun this script." >&2
  exit 1
fi

if [[ ! -f "$ROOT_DIR/package.json" ]]; then
  echo "Cannot find package.json in $ROOT_DIR" >&2
  exit 1
fi

if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
  echo "node_modules is missing. Run npm install before installing the LaunchAgent." >&2
  exit 1
fi

mkdir -p "$PLIST_DIR" "$LOG_DIR"
cd "$ROOT_DIR"

npm run setup >/dev/null
npm run init-db >/dev/null
npm run doctor >/dev/null

PLIST_COMMAND="cd '$ROOT_DIR' && exec '$NPM_BIN' run start"
PLIST_COMMAND_ESCAPED="$(printf '%s' "$PLIST_COMMAND" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g')"
STDOUT_ESCAPED="$(printf '%s' "$LOG_DIR/launchagent.out.log" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g')"
STDERR_ESCAPED="$(printf '%s' "$LOG_DIR/launchagent.err.log" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g')"
ROOT_ESCAPED="$(printf '%s' "$ROOT_DIR" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g')"

cat > "$PLIST_FILE" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-lc</string>
    <string>$PLIST_COMMAND_ESCAPED</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$ROOT_ESCAPED</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$STDOUT_ESCAPED</string>
  <key>StandardErrorPath</key>
  <string>$STDERR_ESCAPED</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>NODE_ENV</key>
    <string>production</string>
  </dict>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)" "$PLIST_FILE" >/dev/null 2>&1 || true
launchctl bootstrap "gui/$(id -u)" "$PLIST_FILE"
launchctl enable "gui/$(id -u)/$LABEL"
launchctl kickstart -k "gui/$(id -u)/$LABEL"

echo "Installed LaunchAgent: $PLIST_FILE"
echo "Label: $LABEL"
echo "Logs: $LOG_DIR/launchagent.out.log and $LOG_DIR/launchagent.err.log"
echo "Check status: launchctl print gui/$(id -u)/$LABEL"
