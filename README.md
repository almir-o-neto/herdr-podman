# Herdr Podman Pane

A [Herdr](https://herdr.dev) mod plugin for managing Podman containers and compose stacks, with a **Podman** button in the tabs bar beside **Files** and **Changes**.

## Features

- List all containers from `podman ps -a --format json`
- Start, stop, restart, pause/resume, remove, and follow logs for containers
- Filter containers by name, image, state, ports, project, or ID
- List compose stacks detected from container labels, and add compose files via file picker or the current terminal folder
- Start (`podman-compose up -d`), stop (`down`), restart, and follow logs for compose stacks
- Save discovered stacks to a persistent compose list
- Toggle the pane from the **Podman** button beside **Files** and **Changes**, the header button, the command palette, or `ctrl-cmd-d`

## Project layout

```text
herdr-podman/
  main.js, podman.js, mod.json, *.svg   # the Podman pane mod itself
  companion/sheet-tabs-podman/          # tabs bar clone with the Podman toggle button
  install.sh                            # installs both mods into Herdr
  keys.json                             # expected keybinding
  README.md, RECIPE.md, preview.png
```

## Install

Run the installer, which copies both mods into Herdr's mods folder and checks them:

```sh
./install.sh
```

It installs:

- `~/.config/herdr-app/mods/podman` — the pane mod
- `~/.config/herdr-app/mods/sheet-tabs-podman` — the tabs bar mod (a clone of the shipped `sheet-tabs` mod with the Podman button added)

Herdr docks the pane on the right (`place: "right"`, 360 px) the first time it sees the folder.

> The live app only hot-reloads real files under `mods/<name>`. A symlinked mod
> folder loads on start but edits in the project folder will not hot-reload. Use
> `./install.sh` after changing files, or copy the files yourself.

Validate with:

```sh
herdr-app check ~/.config/herdr-app/mods/podman
herdr-app check ~/.config/herdr-app/mods/sheet-tabs-podman
```

## Toggle the pane

The pane is a layout block with `content.mod === "podman"`. Hide/show it with:

- the **Podman** button in the tabs bar, immediately left of **Files** and **Changes**
  (icon cube + label; highlighted when the pane is shown, muted when hidden;
  collapses to an icon-only button in narrow windows)
- the panel icon button in the pane header (hides the docked block, or closes a split mod pane)
- the command palette entry **Podman: Toggle Pane** (`layout.toggle { id: "podman" }`)
- `ctrl-cmd-d`, bound in `keys.json` (`layout.toggle:podman`)

The tabs bar button lives in the companion mod `sheet-tabs-podman`, cloned from the
shipped `sheet-tabs` mod (shipped mods are read-only and replaced on start). Point
the `tabs` block in your personal layout at the clone:

```json
{
  "id": "tabs",
  "type": "block",
  "content": { "mod": "sheet-tabs-podman" },
  "size": { "px": 46 },
  "window_drag": true
}
```

Give the docked Podman block the stable id `podman` so the button, palette entry
and keybinding can find it:

```json
{
  "id": "podman",
  "type": "block",
  "content": { "mod": "podman" },
  "size": { "px": 360 }
}
```

Merge `keys.json` into `~/.config/herdr-app/keys.json` (adjust the layout section
name if yours differs):

```json
{
  "layout:main-git": {
    "ctrl-cmd-d": "layout.toggle:podman"
  }
}
```

Herdr does not deliver mod commands to a hidden block, so toggling back on uses the
app-level `layout.toggle` command rather than a mod command.

## Keys in the pane

| Key | Action |
| --- | --- |
| `/` | Focus the filter |
| `r` | Refresh containers |
| `a` | Add compose file |
| `Esc` | Clear filter / dismiss notice / cancel remove confirmation |

Palette commands:

- **Podman: Refresh Containers**
- **Podman: Add Compose File…**
- **Podman: Add Compose from Current Folder**
- **Podman: Toggle Pane**

## Requirements

- `podman` on `PATH`
- `podman-compose` on `PATH`
- Herdr 0.1.21+
