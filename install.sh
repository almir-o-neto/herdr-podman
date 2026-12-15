#!/bin/sh
# Install the Podman pane into Herdr's mods folder.
set -eu
PROJECT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DEST="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/podman"
mkdir -p "$DEST"
cp "$PROJECT/main.js" "$PROJECT/podman.js" "$PROJECT/mod.json" "$PROJECT"/*.svg "$DEST"/
printf 'Installed Podman pane to %s\n' "$DEST"
if command -v herdr-app >/dev/null 2>&1; then
  herdr-app check "$DEST"
fi
printf '\nToggle setup: give the docked layout block the id "podman", then bind:\n'
printf '  "layout:main-git": { "ctrl-cmd-d": "layout.toggle:podman" }\n'
