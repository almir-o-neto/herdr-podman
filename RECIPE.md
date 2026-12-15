# Herdr Podman Pane

A right-docked Herdr mod pane that lists Podman containers and compose stacks, with per-row lifecycle actions, logs in new tabs, compose discovery and file adding, plus a Podman toggle button in the tabs bar beside Files and Changes.

![Herdr Podman Pane](preview.png)

## What you see

The pane is a 360 px right-hand column (docked by `mod.json` with `"place": "right"`) on the theme's `background`, using the user's theme colors and 12.5 px UI text.

- **Tabs bar button:** in the right group of the tabs bar, immediately left of `Files` and `Changes`, a `panel-podman` button (28 px high, 9 px horizontal padding, 6 px gap, 7 px radius, 12.5 px text) with a 14 px cube icon from `mods/sheet-tabs-podman/podman.svg` and the label "Podman". When the docked Podman block is visible it uses `selected` background and `foreground` text; when hidden it uses `muted` text like an inactive panel button; hover uses `hover` background. In narrow windows the label drops and the button becomes icon-only with the tooltip "Toggle Podman pane". Clicking runs `layout.toggle` on the Podman block.
- **Header (38 px):** a `container.svg` cube tinted `accent`, the bold title "Podman", a status dot with `running` count (green when connected, red "offline" when Podman fails, spinner + "connecting" before the first read), a refresh icon button, and a `panel.svg` toggle button.
- **Filter row:** a full-width `Input` (placeholder `Filter containers…`), with an `x` clear button when a query is present.
- **Banners (optional):** a dismissible notice banner for action results/warnings, and an error banner reading `Podman unavailable: <detail>` with a dismiss action that retries.
- **Compose section:** eyebrow `COMPOSE` with a stack count, plus-icon add-file and folder-plus add-current-folder buttons. Each stack is a card on `surface` with a compose icon, project name, status pill (`Not created`, `Up`, `Up N/N`, `Partial N/N`, `Stopped (N)`), tilde-shortened compose path, and buttons `Up` (play, `done` tone), `Down` (stop, `blocked` tone), `Restart`, `Logs`; saved stacks also show a trash icon to remove from the list, and discovered stacks show a plus icon to save. Empty state explains how to add a compose file and shows `Add file…` / `Current folder` buttons.
- **Containers section:** eyebrow `CONTAINERS` with total or filtered count and number running. Each container is a card on `surface`: state dot (or spinner while acting), name, colored `podman ps` status, truncated image name, compose project pill if labeled, published ports line (first two mappings, `+N` in tooltip), and an action row. Running rows show Stop/Restart/Logs/trash; paused rows show Resume/Stop/Logs/trash; exited/created rows show Start/Logs/trash; dead/restarting/removing rows omit the primary action. Removing swaps the row to `Remove this container?` with Cancel and Remove buttons.

## How it behaves

- Refreshes by running `podman ps -a --format json` every 3.5 seconds while the window is visible and no action is pending, plus once 50 ms after init and on manual refresh (`r` or header button).
- Compose stacks are the saved files from shared key `podman.composeFiles` plus stacks discovered from container labels `com.docker.compose.project.working_dir` / `com.docker.compose.project.config_files` / `com.docker.compose.project`. Matching containers by working dir + compose file basename produces the stack pill; `Up N/N` is green, `Partial` is `blocked`, `Stopped`/`Not created` are `dim`.
- Container actions run `podman start <id>`, `podman stop -t 10 <id>`, `podman restart -t 10 <id>`, `podman unpause <id>`, or `podman rm -f <id>` with a 60–120 s timeout. While pending, the card shows a spinner and one label (`Starting…`, `Stopping…`, etc.).
- Compose actions run in the compose file's folder: `podman-compose --no-ansi -f <file> up -d` (600 s timeout), `down` (180 s), `restart` (180 s). Pending shows a spinner + `Starting stack…` / `Stopping stack…`.
- Failures show an inline `error` banner and an error toast with the last lines of stderr/stdout; successful actions trigger a fresh container read.
- `Logs` opens a new tab (`tab.new`) running `podman logs -f --tail 200 <id>` for containers, or `podman-compose --no-ansi -f <file> logs -f --tail 200` in the stack folder for stacks.
- Add compose file opens `pickFiles` (multiple, `.yml`/`.yaml` only, deduplicated, path normalized). Add current folder checks `compose.yaml`, `compose.yml`, `docker-compose.yaml`, `docker-compose.yml`, `podman-compose.yaml`, `podman-compose.yml` in the focused terminal's folder (falling back to the tab/space folder/home) with `readTextFile`.
- Toggle: tabs bar `Podman` button, header panel button, palette `Podman: Toggle Pane` (`layout.toggle { id: "podman" }`), or key `ctrl-cmd-d` → `layout.toggle:podman` in the layout section. The tabs bar button finds the Podman layout block by walking `layout()` for `content.mod === "podman"` and runs `layout.toggle` with its id (and reflects `!block.hidden` as its selected state). The header button does the same, or runs `pane.close` for a focused tab mod pane. The layout block's id is set to `podman` in `main-git` so the palette and keybinding work while the block is hidden (Herdr does not deliver `<mod>.<command>` to hidden copies).
- Keys on the root focus handle: `/` focuses the filter (Esc clears, then blurs), `r` refreshes, `a` opens the file picker, Esc cancels inline removal or dismisses a notice. Mod commands: `podman.refresh`, `podman.add`, `podman.add-current`.

## Built from

- Layout: none shipped; `mod.json` docks it right at 360 px with `focusable: true` and palette entries using `podman.refresh`, `podman.add`, `podman.add-current`, and app command `layout.toggle` with `{ "id": "podman" }`. The personal layout's `tabs` block uses `{ "mod": "sheet-tabs-podman" }`, and the docked block has id `podman`.
- Companion mod `mods/sheet-tabs-podman/` (installed as `~/.config/herdr-app/mods/sheet-tabs-podman`): a clone of the shipped `sheet-tabs` mod made with `mod.clone` (asset prefixes and self-opening popup mod names rewritten to `sheet-tabs-podman`). Changes from the shipped mod: `podmanBlock(node)` finds the layout block with `content.mod === "podman"`; `panelWidths` adds 82 and `iconWidths` adds 32 when that block exists; `podmanButton()` renders `panel-podman` before the Files/Changes buttons in the right-hand group; `podman.svg` is a copy of `container.svg`.
- `main.js`: `View` from `gpui-kit`; `v_flex`, `h_flex`, `InputState`, `Input`, `ScrollHandle` from `gpui-base`; `checking`, `exec`, `focused`, `home`, `layout`, `nextCommand`, `notify`, `panes`, `pickFiles`, `readTextFile`, `run`, `setShared`, `shared`, `spaces`, `theme`, `window` from `herdr`.
- Companion `main.js`: shipped `sheet-tabs` imports plus the inline `podmanBlock` helper and `podmanButton()`; icons come from `mods/sheet-tabs-podman/podman.svg`.
- `podman.js`: pure helpers `parseContainers`, `sortContainers`, `formatPorts`, `prettyImage`, `prettyPath`, `allComposeStacks`, `containersOfStack`, `stackStatus`, `matchesQuery`, `summarizeError`, `parseSavedCompose`.
- Shared state: `podman.composeFiles` (array of absolute compose paths).
- Own SVGs: `container.svg`, `compose.svg`, `play.svg`, `stop.svg`, `restart.svg`, `refresh.svg`, `logs.svg`, `trash.svg`, `plus.svg`, `folder-plus.svg`, `x.svg`, `alert.svg`, `info.svg`, `panel.svg`; `spinner.svg` is tinted and spun (900 ms) natively. Companion folder has `podman.svg`, `foot-left.svg`, `foot-right.svg`, `preview.svg`.
- `install.sh` copies the pane files into `~/.config/herdr-app/mods/podman` and the companion files into `~/.config/herdr-app/mods/sheet-tabs-podman`, then runs `herdr-app check` on both; `keys.json` carries the `layout:main-git` binding `ctrl-cmd-d` → `layout.toggle:podman`.
- App commands: `layout.toggle`, `pane.close`, `tab.new`. Programs: `podman`, `podman-compose`.

## Watch out

- The palette entry and keybinding use `layout.toggle` with the fixed id `podman`. Herdr's auto-dock gives a new block a random id, so set the layout block id to `podman` (the current `main-git` layout does) or the palette/key will report an unknown node. The tab bar and header buttons find the id dynamically and work regardless.
- Herdr does not deliver `<mod>.<command>` to a hidden block, so showing the pane again must go through the app-level `layout.toggle` command, not a mod command.
- The live app only hot-reloads real files under `mods/<name>`; a symlinked mod folder does not receive edits from the project folder. Run `./install.sh` (or copy the runtime files) after changing the project.
- Shipped `sheet-tabs` is read-only and replaced on start; the Podman button lives in the clone `sheet-tabs-podman`, and the layout's `tabs` block must point at the clone. Future Herdr updates to the shipped tabs bar will not automatically flow into the clone.
- Clicking the header toggle in a tab-split copy closes that pane; the tabs bar and layout block toggle handle the docked copy.
- `podman ps` polling pauses while `window()?.visible === false` and while an action is pending; hidden layout copies keep their timer (Herdr keeps timers alive while hidden).
- Compose matching assumes labels carry `com.docker.compose.project.working_dir` and `config_files`; containers without compose labels are only listed under Containers.
- Removing a container uses `podman rm -f` after inline confirmation. `Down` uses `podman-compose down` (removes stack containers, not volumes).

## Done when

- `herdr-app check ~/.config/herdr-app/mods/podman` and `herdr-app check ~/.config/herdr-app/mods/sheet-tabs-podman` exit 0.
- `herdr-app status` reports no errors and the pane lists containers from `podman ps -a`.
- The tabs bar shows the cube **Podman** button immediately left of **Files** and **Changes**; it is highlighted while the pane is visible and muted while hidden.
- Clicking the tabs bar **Podman** button (or `herdr-app do layout.toggle --id podman`) hides the docked pane and toggles it back; no floating chip is rendered.
- Pressing `ctrl-cmd-d` toggles the pane through the keybinding merged into `keys.json` (layout `main-git`, id `podman`), and the palette entry toggles it too.
- Adding a compose file stores its path under shared key `podman.composeFiles` and a stack card appears with Up/Down/Restart/Logs actions.
