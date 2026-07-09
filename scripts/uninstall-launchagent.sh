#!/usr/bin/env bash
set -euo pipefail

LABEL="${PERSONA_FIT_LAUNCH_LABEL:-com.persona-fit-bot}"
PLIST_FILE="$HOME/Library/LaunchAgents/$LABEL.plist"

launchctl bootout "gui/$(id -u)" "$PLIST_FILE" >/dev/null 2>&1 || true
rm -f "$PLIST_FILE"

echo "Uninstalled LaunchAgent: $LABEL"
echo "Removed plist: $PLIST_FILE"
