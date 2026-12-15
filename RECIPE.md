# Herdr Podman Pane

A right-docked Herdr mod pane that lists Podman containers and compose stacks, with per-row lifecycle actions, logs in new tabs, compose discovery and file adding, plus a toggle button and a floating "Show Podman" chip that appears at the right edge while the pane is hidden.

![Herdr Podman Pane](preview.png)

## What you see

The pane is a 360 px right-hand column (docked by `mod.json` with `"place": "right"`) on the theme's `background`, using the user's theme colors and 12.5 px UI text.

- **Header (38 px):** a `container.svg` cube tinted `accent`, the bold title "Podman", a status dot with `running` count (green when connected, red "offline" when Podman fails, spinner + "connecting" before the first read), a refresh icon button, and a `panel.svg` toggle button.
- **Floating untoggle chip:** a second copy of the mod with props `{ floatingToggle: true }` renders nothing while the docked pane is visible. While the docked layout block is hidden it renders a `Show Podman` row (cube icon tinted `accent`, 11.5 px medium text, transparent over Herdr's floating frame, hover `hover` background and `accent` text); the layout places it at `edge: "right"`, `align: "center"` with id `podman-untoggle`. Clicking runs `layout.toggle` on the docked block.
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
- Toggle: header panel button, palette `Podman: Toggle Pane` (`layout.toggle { id: "podman" }`), key `ctrl-cmd-d` → `layout.toggle:podman` in the layout section, or the floating `Show Podman` chip while hidden. The header button and chip walk `layout()` for a node whose `content.mod === "podman"` (skipping the floating copy whose props have `floatingToggle: true`) and run `layout.toggle` with its id; for a focused tab mod pane the header button runs `pane.close`. The layout block's id is set to `podman` in `main-git` so the app-level command works while the block is hidden (Herdr does not deliver `<mod>.<command>` to hidden copies). The floating copy subscribes to `layout()` changes and returns an empty `div()` while the block is shown.
- Keys on the root focus handle: `/` focuses the filter (Esc clears, then blurs), `r` refreshes, `a` opens the file picker, Esc cancels inline removal or dismisses a notice. Mod commands: `podman.refresh`, `podman.add`, `podman.add-current`.

## Built from

- Layout: none shipped; `mod.json` docks it right at 360 px with `focusable: true` and palette entries using `podman.refresh`, `podman.add`, `podman.add-current`, and app command `layout.toggle` with `{ "id": "podman" }`. The personal layout adds a root `floating` block with id `podman-untoggle`, content `{ mod: "podman", props: { floatingToggle: true } }`, `edge: "right"`, `align: "center"`.
- `main.js`: `View` from `gpui-kit`; `v_flex`, `h_flex`, `InputState`, `Input`, `ScrollHandle` from `gpui-base`; `checking`, `exec`, `focused`, `home`, `layout`, `nextCommand`, `notify`, `panes`, `pickFiles`, `readTextFile`, `run`, `setShared`, `shared`, `spaces`, `theme`, `window` from `herdr`.
- `podman.js`: pure helpers `parseContainers`, `sortContainers`, `formatPorts`, `prettyImage`, `prettyPath`, `allComposeStacks`, `containersOfStack`, `stackStatus`, `matchesQuery`, `summarizeError`, `parseSavedCompose`.
- Shared state: `podman.composeFiles` (array of absolute compose paths).
- Own SVGs: `container.svg`, `compose.svg`, `play.svg`, `stop.svg`, `restart.svg`, `refresh.svg`, `logs.svg`, `trash.svg`, `plus.svg`, `folder-plus.svg`, `x.svg`, `alert.svg`, `info.svg`, `panel.svg`; `spinner.svg` is tinted and spun (900 ms) natively.
- `install.sh` copies the runtime files into `~/.config/herdr-app/mods/podman`; `keys.json` carries the `layout:main-git` binding `ctrl-cmd-d` → `layout.toggle:podman`.
- App commands: `layout.toggle`, `pane.close`, `tab.new`. Programs: `podman`, `podman-compose`.

## Watch out

- The palette entry and keybinding use `layout.toggle` with the fixed id `podman`. Herdr's auto-dock gives a new block a random id, so set the layout block id to `podman` (the current `main-git` layout does) or the palette/key will report an unknown node. The header button finds the id dynamically and works regardless.
- Herdr does not deliver `<mod>.<command>` to a hidden block, so showing the pane again must go through the app-level `layout.toggle` command, not a mod command.
- The live app only hot-reloads real files under `mods/podman`; a symlinked mod folder does not receive edits from the project folder. Run `./install.sh` (or copy the runtime files) after changing the project.
- Clicking the header toggle in a tab-split copy closes that pane, while the layout block toggle handles the docked copy.
- The floating untoggle chip only exists where the personal layout declares the `floating` block; Herdr's mod auto-dock adds only the docked pane. The floating copy early-returns from `init()` (no timers, input, or `nextCommand()` loop) and reads `block.hidden` from `layout()` each render.
- `layoutBlock()` must skip the floating copy (`content.props.floatingToggle === true`) or it could target its own block when walking the layout.
- `podman ps` polling pauses while `window()?.visible === false` and while an action is pending; hidden layout copies keep their timer (Herdr keeps timers alive while hidden).
- Compose matching assumes labels carry `com.docker.compose.project.working_dir` and `config_files`; containers without compose labels are only listed under Containers.
- Removing a container uses `podman rm -f` after inline confirmation. `Down` uses `podman-compose down` (removes stack containers, not volumes).

## Done when

- `herdr-app check ~/.config/herdr-app/mods/podman` exits 0.
- `herdr-app status` reports no errors and the pane lists containers from `podman ps -a`.
- Clicking refresh or pressing `r` re-reads containers; filtering narrows the cards.
- `herdr-app do layout.toggle --id podman` hides the docked pane; a floating `Show Podman` chip appears at the right edge; toggling again (or clicking the chip) brings the pane back and the chip disappears.
- Pressing `ctrl-cmd-d` toggles the pane through the keybinding merged into `keys.json` (layout `main-git`, id `podman`), and the palette entry toggles it too.
- Adding a compose file stores its path under shared key `podman.composeFiles` and a stack card appears with Up/Down/Restart/Logs actions.
