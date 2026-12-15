#!/bin/sh
# Install the Podman pane into Herdr's mods folder.
set -eu
PROJECT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
MODS="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods"
DEST="$MODS/podman"
TABS_DEST="$MODS/sheet-tabs-podman"
COMPANION="$PROJECT/companion/sheet-tabs-podman"
mkdir -p "$DEST" "$TABS_DEST"
cp "$PROJECT/main.js" "$PROJECT/podman.js" "$PROJECT/mod.json" "$PROJECT"/*.svg "$DEST"/
cp "$COMPANION/main.js" "$COMPANION/sidebar.js" "$COMPANION/mod.json" "$COMPANION"/*.svg "$TABS_DEST"/
printf 'Installed Podman pane to %s\n' "$DEST"
printf 'Installed tabs bar with Podman button to %s\n' "$TABS_DEST"
if command -v herdr-app >/dev/null 2>&1; then
  herdr-app check "$DEST"
  herdr-app check "$TABS_DEST"
fi
printf '\nToggle setup: give the docked layout block the id "podman", point the tabs block at\n'
printf 'the "sheet-tabs-podman" mod, then bind:\n'
printf '  "layout:main-git": { "ctrl-cmd-d": "layout.toggle:podman" }\n'
