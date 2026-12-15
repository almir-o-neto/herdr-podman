# Herdr Podman Pane

A [Herdr](https://herdr.dev) mod pane for managing Podman containers and compose stacks.

## Features

- List all containers from `podman ps -a --format json`
- Start, stop, restart, pause/resume, remove, and follow logs for containers
- Filter containers by name, image, state, ports, project, or ID
- List compose stacks detected from container labels, and add compose files via file picker or the current terminal folder
- Start (`podman-compose up -d`), stop (`down`), restart, and follow logs for compose stacks
- Save discovered stacks to a persistent compose list
- Toggle the pane from its header button, the command palette, or with a keybinding

## Install

Run the installer, which copies the runtime files into Herdr's mods folder and checks the mod:

```sh
./install.sh
```

It copies `main.js`, `podman.js`, `mod.json`, and the SVGs into
`~/.config/herdr-app/mods/podman` (or `$HERDR_APP_HOME/mods/podman`). Herdr docks
the pane on the right (`place: "right"`, 360 px) the first time it sees the folder.

> The live app only hot-reloads real files under `mods/podman`; a symlinked mod
> folder loads on start but edits in the project folder will not hot-reload. Use
> `./install.sh` after changing files, or copy the files yourself.

Validate with:

```sh
herdr-app check ~/.config/herdr-app/mods/podman
```

## Toggle the pane

The pane is a layout block with `content.mod === "podman"`. Hide/show it with:

- the panel icon button in the pane header (hides the docked block, or closes a split mod pane)
- the command palette entry **Podman: Toggle Pane** (`layout.toggle { id: "podman" }`)
- `ctrl-cmd-d`, bound in `keys.json` (`layout.toggle:podman`)
- the floating **Show Podman** chip that appears at the right edge while the pane is hidden

The floating chip is a second copy of the mod with `props: { floatingToggle: true }`.
It renders nothing while the docked pane is visible and draws the chip only when
the block is hidden; clicking it runs `layout.toggle` to show the pane again. Add
it to your personal layout at the root, next to `children`:

```json
{
  "id": "podman",
  "type": "block",
  "content": { "mod": "podman" },
  "size": { "px": 360 }
}
```

```json
"floating": [
  {
    "id": "podman-untoggle",
    "content": { "mod": "podman", "props": { "floatingToggle": true } },
    "edge": "right",
    "align": "center"
  }
]
```

Herdr's auto-dock gives a new block a random id. For the palette entry and
keybinding to find the pane, give the block the stable id `podman` in your
personal layout. The current `main-git` layout already uses this id and the
floating block. Merge `keys.json` into `~/.config/herdr-app/keys.json` (adjust
the layout section name if yours differs):

```json
{
  "layout:main-git": {
    "ctrl-cmd-d": "layout.toggle:podman"
  }
}
```

The mod's header button calls the same `layout.toggle` path. Herdr does not
deliver mod commands to a hidden block, so palette/key toggles use the
app-level `layout.toggle` command instead of a mod command.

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
