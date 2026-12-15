# Herdr Podman Pane

<p align="center">
  <img src="preview.png" alt="Herdr Podman Pane: containers and compose stacks in a right-hand pane, with a Podman toggle button beside Files and Changes in the tabs bar" width="300">
</p>

<p align="center">
  A <a href="https://herdr.dev">Herdr</a> mod that manages Podman containers and compose stacks from a pane beside your terminals.<br>
  Start, stop, restart, remove and tail logs, add compose stacks, and toggle the pane from the tabs bar.
</p>

## What you get

- **Your containers, in a pane.** Lists every container from `podman ps -a --format json`: state dot, name, `podman ps` status, image, compose project pill and published ports.
- **Container actions.** Start, stop, restart, pause/resume, follow logs in a new tab, and remove after an inline confirmation. A pending action shows a spinner and a short label (`Starting…`, `Stopping…`, etc.).
- **Filter and search.** Filter containers by name, image, state, ports, compose project or ID. Press `/` to focus the filter, `r` to refresh, `a` to add a compose file, and `Esc` to clear or dismiss.
- **Compose stacks.** Discover stacks from container labels, or add compose files with the native file picker (`+`) or from the current terminal folder (`folder+`). Each stack shows its path and status (`Up 4/4`, `Partial 3/4`, `Stopped (4)`, `Not created`), with **Up** (`podman-compose up -d`), **Down**, **Restart** and **Logs** actions.
- **Save discovered stacks.** Stacks found through container labels can be saved to a persistent compose list; saved entries stay even when the stack is not running.
- **A Podman button in the tabs bar.** The companion `sheet-tabs-podman` mod adds a cube **Podman** button immediately left of **Files** and **Changes**. It is highlighted while the pane is shown and muted while hidden; click it to toggle the pane.
- **Several ways to toggle.** The tabs bar button, the panel icon in the pane header, the command palette entry **Podman: Toggle Pane**, or `ctrl-cmd-d` all hide and show the pane.
- **Errors you can see.** Failed commands show an inline error banner plus a toast with the last lines of `podman`/`podman-compose` output. If Podman cannot be reached, the pane shows the error and keeps retrying when refreshed.

## Install

Ask your agent:

> Read ~/.config/herdr-app/AGENTS.md, then install this mod: https://github.com/almir-o-neto/herdr-podman

Or by hand:

```sh
git clone https://github.com/almir-o-neto/herdr-podman.git ~/herdr-podman
cd ~/herdr-podman
./install.sh
```

(Do not clone directly into `~/.config/herdr-app/mods/`: Herdr would only look inside a clone's `mods/` folder anyway. `install.sh` copies each `mods/<name>/` folder from the clone into Herdr's mods folder.)

`install.sh` copies the runtime files into Herdr's mods folder:

- `~/.config/herdr-app/mods/podman` — the pane mod
- `~/.config/herdr-app/mods/sheet-tabs-podman` — the tabs bar mod (a clone of the shipped `sheet-tabs` mod with the Podman button added)

Then:

1. **Point your layout at the tabs bar clone.** Shipped mods are read-only and replaced on every start, so `sheet-tabs-podman` is a personal clone. In `~/.config/herdr-app/layouts/<your-layout>.json`, change the `tabs` block to use it:

   ```json
   {
     "id": "tabs",
     "type": "block",
     "content": { "mod": "sheet-tabs-podman" },
     "size": { "px": 46 },
     "window_drag": true
   }
   ```

2. **Give the Podman block the stable id `podman`.** Herdr docks a block on the right the first time it sees the mod folder; its auto-generated id is random. Rename it to `podman` in the same layout file so the tabs bar button, palette entry and keybinding can find it:

   ```json
   {
     "id": "podman",
     "type": "block",
     "content": { "mod": "podman" },
     "size": { "px": 360 }
   }
   ```

3. **Merge the keybinding.** Add the `ctrl-cmd-d` binding to `~/.config/herdr-app/keys.json` (adjust the layout section name if yours differs):

   ```json
   {
     "layout:main-git": {
       "ctrl-cmd-d": "layout.toggle:podman"
     }
   }
   ```

4. **Validate and reload.** Check both mods, and quit and reopen Herdr once if the window does not refresh by itself:

   ```sh
   herdr-app check ~/.config/herdr-app/mods/podman
   herdr-app check ~/.config/herdr-app/mods/sheet-tabs-podman
   ```

If you edit files in the cloned repo later, run `./install.sh` again: Herdr hot-reloads real files under `mods/<name>`, but not through a symlinked mod folder.

Mods are trusted code and Herdr does not sandbox them. This mod runs `podman` and `podman-compose` locally, reads compose files you pick or that sit in the current folder, and stores the saved compose list in Herdr's shared state (`podman.composeFiles`). It does not send anything over the network.

## Toggle the pane

The pane is a layout block with `content.mod === "podman"`. Hide/show it with:

- the **Podman** button in the tabs bar, immediately left of **Files** and **Changes** (highlighted when shown, muted when hidden, icon-only in narrow windows)
- the panel icon button in the pane header (hides the docked block, or closes a split mod pane)
- the command palette entry **Podman: Toggle Pane** (`layout.toggle { id: "podman" }`)
- `ctrl-cmd-d`, bound in `keys.json` (`layout.toggle:podman`)

Herdr does not deliver mod commands to a hidden block, so toggling back on uses the app-level `layout.toggle` command rather than a mod command.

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

## Project layout

```text
herdr-podman/
  mods/podman/                          # the Podman pane mod itself
  mods/sheet-tabs-podman/               # tabs bar clone with the Podman toggle button
  install.sh                            # installs both mods into Herdr
  keys.json                             # expected keybinding
  README.md, RECIPE.md, preview.png
```

## Requirements

- `podman` on `PATH`
- `podman-compose` on `PATH`
- Herdr 0.1.21+
