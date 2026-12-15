#!/bin/sh
# Install the Podman pane into Herdr's mods folder.
set -eu
PROJECT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
MODS="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods"
DEST="$MODS/podman"
TABS_DEST="$MODS/sheet-tabs-podman"
SOURCE="$PROJECT/mods/podman"
TABS_SOURCE="$PROJECT/mods/sheet-tabs-podman"
mkdir -p "$DEST" "$TABS_DEST"
cp "$SOURCE/main.js" "$SOURCE/podman.js" "$SOURCE/mod.json" "$SOURCE"/*.svg "$DEST"/
cp "$TABS_SOURCE/main.js" "$TABS_SOURCE/sidebar.js" "$TABS_SOURCE/mod.json" "$TABS_SOURCE"/*.svg "$TABS_DEST"/
printf 'Installed Podman pane to %s\n' "$DEST"
printf 'Installed tabs bar with Podman button to %s\n' "$TABS_DEST"
if command -v herdr-app >/dev/null 2>&1; then
  herdr-app check "$DEST"
  herdr-app check "$TABS_DEST"
fi
printf '\nToggle setup: give the docked layout block the id "podman", point the tabs block at\n'
printf 'the "sheet-tabs-podman" mod, then bind:\n'
printf '  "layout:main-git": { "ctrl-cmd-d": "layout.toggle:podman" }\n'
