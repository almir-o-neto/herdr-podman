// The Podman pane: containers from `podman ps -a --format json` and compose stacks
// started with `podman-compose`. Compose files the person adds are kept in shared state.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import {
  checking, exec, focused, home, layout, nextCommand, notify, panes, pickFiles,
  props, readTextFile, run, setShared, shared, spaces, theme, window as appWindow,
} from "herdr";
import * as pm from "./podman.js";

const MOD = "podman";
const COMPOSE_KEY = "podman.composeFiles";
const POLL_MS = 3500;
const PS_TIMEOUT = 20000;
const COMPOSE_UP_TIMEOUT = 600000;
const COMPOSE_DOWN_TIMEOUT = 180000;
const COMPOSE_NAMES = [
  "compose.yaml", "compose.yml", "docker-compose.yaml",
  "docker-compose.yml", "podman-compose.yaml", "podman-compose.yml",
];

const PENDING_LABEL = {
  start: "Starting…",
  stop: "Stopping…",
  restart: "Restarting…",
  unpause: "Resuming…",
  remove: "Removing…",
  up: "Starting stack…",
  down: "Stopping stack…",
};

const ICON = (name) => `mods/${MOD}/${name}.svg`;
const icon = (name, size) => svg(ICON(name)).size(size).flex_none();
const spinnerIcon = (t) => svg(ICON("spinner")).size(12).flex_none().text_color(t.working ?? t.accent).spin(900);

function idFor(prefix, value) {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (Math.imul(hash, 31) + value.charCodeAt(i)) | 0;
  return `${prefix}-${(hash >>> 0).toString(16)}`;
}

function stateTone(t, kind) {
  if (kind === "good") return t.done;
  if (kind === "warn" || kind === "bad") return t.blocked;
  return t.dim;
}

function button(t, { id, icon: glyph, label, title, onClick, tone }) {
  const tip = title ?? label ?? glyph ?? id;
  let el = h_flex().id(id).h(24).flex_none().items_center().justify_center().gap(4)
    .px(label ? 7 : 5).rounded(5).bg(t.raised).text_size(11).font_medium()
    .text_color(tone ?? t.muted).role("button").accessibility_label(tip).tooltip(tip);
  if (glyph) el = el.child(icon(glyph, 12));
  if (label) el = el.child(label);
  return el.cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(tone ?? t.foreground))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      if (onClick) onClick(cx);
    });
}

function containerArgs(action, id) {
  switch (action) {
    case "start": return ["start", id];
    case "stop": return ["stop", "-t", "10", id];
    case "restart": return ["restart", "-t", "10", id];
    case "unpause": return ["unpause", id];
    case "remove": return ["rm", "-f", id];
    default: throw new Error(`Unknown container action: ${action}`);
  }
}

function composeArgs(action, stack) {
  switch (action) {
    case "up": return ["--no-ansi", "-f", stack.file, "up", "-d"];
    case "down": return ["--no-ansi", "-f", stack.file, "down"];
    case "restart": return ["--no-ansi", "-f", stack.file, "restart"];
    default: throw new Error(`Unknown compose action: ${action}`);
  }
}

// The folder "current folder" means: the focused terminal's folder, else the first
// terminal in this tab, else the active space's first terminal, else the space folder.
function currentFolder() {
  const f = focused();
  if (f?.cwd) return pm.normalizePath(f.cwd);
  const all = panes();
  const inTab = all.filter((p) => p.tab === f?.tab && p.cwd);
  if (inTab.length) return pm.normalizePath(inTab[0].cwd);
  const active = spaces().find((s) => s.active);
  if (active) {
    const ids = new Set((active.tabs ?? []).map((tab) => tab.id));
    const inSpace = all.find((p) => ids.has(p.tab) && p.cwd);
    if (inSpace) return pm.normalizePath(inSpace.cwd);
    if (active.folder) return pm.normalizePath(active.folder);
  }
  return pm.normalizePath(home());
}

export default class PodmanPane extends View {
  init(_props, cx) {
    // The floating layout block only draws the "Show Podman" chip while the docked
    // pane is hidden; it needs no polling, input or command loop of its own.
    this.floatingToggle = props()?.floatingToggle === true;
    if (this.floatingToggle) return;
    this.containers = [];
    this.loaded = false;
    this.error = "";
    this.notice = null;
    this.query = "";
    this.filtering = false;
    this.refreshing = false;
    this.again = false;
    this.pending = {};
    this.composePending = {};
    this.confirmRemove = null;
    this.addingCurrent = false;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.filter = InputState.new({ placeholder: "Filter containers…" });
    this.filter.on("change", (_e, cx) => { this.query = this.filter.value(); cx.notify(); });
    this.filter.on("focus", (_e, cx) => { this.filtering = true; cx.notify(); });
    this.filter.on("blur", (_e, cx) => { this.filtering = false; cx.notify(); });
    if (checking()) return;

    this.handle.focus();
    cx.timer.every(POLL_MS, (cx) => {
      if (appWindow()?.visible === false) return;
      if (this.busy()) return;
      this.refresh(cx, true);
    });
    cx.timer.after(50, (cx) => this.refresh(cx, true));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") {
          this.handle.focus();
          cx.notify();
        } else if (command === "refresh") {
          this.refresh(cx, false);
        } else if (command === "add") {
          this.addFromPicker(cx);
        } else if (command === "add-current") {
          this.addCurrentFolder(cx);
        }
      }
    });
  }

  busy() {
    return Object.keys(this.pending).length > 0 || Object.keys(this.composePending).length > 0;
  }

  savedFiles() {
    return pm.parseSavedCompose(shared(COMPOSE_KEY));
  }

  setNotice(level, text) {
    this.notice = text ? { level, text } : null;
  }

  fail(text) {
    this.setNotice("error", text);
    notify({ title: "Podman", body: pm.oneLine(text, 180), level: "error" });
  }

  refresh(cx, quiet = false) {
    if (checking()) return;
    if (this.refreshing) {
      this.again = true;
      return;
    }
    this.refreshing = true;
    if (!quiet) cx.notify();
    cx.spawn(async (cx) => {
      try {
        const result = await exec("podman", ["ps", "-a", "--format", "json"], { timeout: PS_TIMEOUT });
        if (result.code !== 0) throw new Error(pm.summarizeError(result, "podman ps failed"));
        this.containers = pm.sortContainers(pm.parseContainers(result.stdout));
        this.loaded = true;
        this.error = "";
      } catch (e) {
        this.error = String(e?.message ?? e);
        if (!this.loaded) this.containers = [];
      } finally {
        this.refreshing = false;
        cx.notify();
        if (this.again) {
          this.again = false;
          this.refresh(cx, true);
        }
      }
    });
  }

  actOnContainer(action, container, cx) {
    if (this.pending[container.id]) return;
    this.confirmRemove = null;
    this.notice = null;
    this.pending[container.id] = action;
    cx.notify();
    cx.spawn(async (cx) => {
      let error = null;
      try {
        const timeout = action === "start" || action === "restart" || action === "unpause" ? 120000 : 60000;
        const result = await exec("podman", containerArgs(action, container.id), { timeout });
        if (result.code !== 0) error = pm.summarizeError(result, `podman ${action} failed`);
      } catch (e) {
        error = String(e?.message ?? e);
      }
      delete this.pending[container.id];
      if (error) this.fail(error);
      cx.notify();
      this.refresh(cx, true);
    });
  }

  openContainerLogs(container) {
    this.notice = null;
    run("tab.new", {
      name: `logs · ${container.name}`,
      argv: ["podman", "logs", "-f", "--tail", "200", container.id],
    });
  }

  actOnStack(action, stack, cx) {
    if (this.composePending[stack.key]) return;
    this.notice = null;
    this.composePending[stack.key] = action;
    cx.notify();
    cx.spawn(async (cx) => {
      let error = null;
      try {
        const timeout = action === "up" ? COMPOSE_UP_TIMEOUT
          : action === "down" ? COMPOSE_DOWN_TIMEOUT : 180000;
        const result = await exec("podman-compose", composeArgs(action, stack), { cwd: stack.dir, timeout });
        if (result.code !== 0) error = pm.summarizeError(result, `podman-compose ${action} failed`);
      } catch (e) {
        error = String(e?.message ?? e);
      }
      delete this.composePending[stack.key];
      if (error) this.fail(error);
      cx.notify();
      this.refresh(cx, true);
    });
  }

  openStackLogs(stack) {
    this.notice = null;
    run("tab.new", {
      name: `logs · ${stack.name}`,
      argv: ["podman-compose", "--no-ansi", "-f", stack.file, "logs", "-f", "--tail", "200"],
      folder: stack.dir,
    });
  }

  addComposeFiles(files, cx) {
    const current = this.savedFiles();
    const seen = new Set(current.map((file) => pm.pathKey(file)));
    let added = 0, duplicates = 0, rejected = 0;
    for (const raw of files ?? []) {
      if (typeof raw !== "string" || !raw.trim()) continue;
      const trimmed = raw.trim();
      if (!/\.(ya?ml)$/i.test(trimmed)) { rejected++; continue; }
      const file = pm.normalizePath(trimmed);
      const key = pm.pathKey(file);
      if (!file || seen.has(key)) { duplicates++; continue; }
      seen.add(key);
      current.push(file);
      added++;
    }
    if (added > 0) {
      setShared(COMPOSE_KEY, current);
      this.setNotice("info", `Added ${added} compose file${added === 1 ? "" : "s"}.`);
    } else if (rejected > 0) {
      this.setNotice("warning", "Compose files must end in .yml or .yaml.");
    } else if (duplicates > 0) {
      this.setNotice("info", "Already in the compose list.");
    }
    cx.notify();
  }

  addFromPicker(cx) {
    cx.spawn(async (cx) => {
      try {
        const files = await pickFiles({ prompt: "Add compose file", multiple: true });
        if (!files || !files.length) return;
        this.addComposeFiles(files, cx);
      } catch (e) {
        this.fail(String(e?.message ?? e));
        cx.notify();
      }
    });
  }

  addCurrentFolder(cx) {
    if (this.addingCurrent) return;
    this.addingCurrent = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const folder = currentFolder();
        let found = null;
        for (const name of COMPOSE_NAMES) {
          const path = pm.joinPath(folder, name);
          let text = null;
          try { text = await readTextFile(path); } catch { text = null; }
          if (text !== null) { found = path; break; }
        }
        if (!found) this.setNotice("warning", `No compose file in ${pm.prettyPath(folder, home())}.`);
        else this.addComposeFiles([found], cx);
      } finally {
        this.addingCurrent = false;
        cx.notify();
      }
    });
  }

  saveStack(stack) {
    const current = this.savedFiles();
    if (!current.some((file) => pm.pathKey(file) === stack.key)) {
      setShared(COMPOSE_KEY, [...current, stack.file]);
    }
  }

  removeStack(stack) {
    setShared(COMPOSE_KEY, this.savedFiles().filter((file) => pm.pathKey(file) !== stack.key));
  }

  layoutBlock() {
    const walk = (node) => {
      if (!node || typeof node !== "object") return null;
      if (node.content?.mod === MOD && node.content?.props?.floatingToggle !== true) return node;
      for (const child of node.children ?? []) {
        const found = walk(child);
        if (found) return found;
      }
      return null;
    };
    return walk(layout());
  }

  renderFloatingToggle() {
    const block = this.layoutBlock();
    if (!block || !block.hidden) return div();
    const t = theme();
    return h_flex().id("podman-untoggle").h(26).px(10).gap(6).items_center()
      .rounded(6).cursor_pointer().text_size(11.5).font_medium().text_color(t.foreground)
      .role("button").accessibility_label("Show Podman pane")
      .tooltip("Show Podman pane (Ctrl+Cmd+D)")
      .hover((s) => s.bg(t.hover).text_color(t.accent))
      .child(icon("container", 13).text_color(t.accent))
      .child("Show Podman")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        const current = this.layoutBlock();
        if (current?.id) run("layout.toggle", { id: current.id });
      });
  }

  togglePane() {
    const focusedPane = focused()?.pane;
    const pane = focusedPane ? panes().find((p) => p.pane === focusedPane) : null;
    // A copy split into a tab is a mod pane; close it. The docked layout block is
    // hidden or shown with layout.toggle, which also works while the copy is hidden.
    if (pane?.mod === MOD) {
      run("pane.close", { pane: pane.pane });
      return;
    }
    const block = this.layoutBlock();
    if (block?.id) {
      run("layout.toggle", { id: block.id });
      return;
    }
    notify({ title: "Podman", body: "The Podman pane is not in this layout.", level: "warning" });
  }

  iconButton(t, id, glyph, tip, onClick, { tone, spinning = false } = {}) {
    const ico = spinning ? spinnerIcon(t) : icon(glyph, 13);
    return h_flex().id(id).size(24).flex_none().items_center().justify_center().rounded(5)
      .text_color(tone ?? t.muted).role("button").accessibility_label(tip).tooltip(tip)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .child(ico)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (onClick) onClick(cx);
      });
  }

  banner(t, id, kind, text, onClose) {
    const isError = kind === "error";
    const isWarn = kind === "warning";
    const accent = isError || isWarn ? t.blocked : t.accent;
    return h_flex().id(`podman-banner-${id}`).flex_none().mx(8).mt(6).p(8).gap(6).items_start().rounded(7)
      .bg(isError ? t.blocked + "1f" : t.raised)
      .border_1().border_color(isError ? t.blocked + "66" : t.border)
      .child(icon(isError || isWarn ? "alert" : "info", 13).flex_none().text_color(accent).mt(1))
      .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.foreground).child(text))
      .child(this.iconButton(t, `podman-banner-x-${id}`, "x", "Dismiss", (cx) => {
        onClose(cx);
        cx.notify();
      }, { tone: t.dim }));
  }

  onKey(e, cx) {
    if (this.filtering) {
      if (e.key === "escape") {
        if (this.query) {
          this.filter.set_value("");
          this.query = "";
        } else {
          this.filtering = false;
          this.filter.blur();
          this.handle.focus();
        }
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    if (e.key === "escape") {
      if (this.confirmRemove) {
        this.confirmRemove = null;
        cx.stop_propagation();
        cx.notify();
      } else if (this.notice) {
        this.notice = null;
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    const mods = e.modifiers ?? {};
    if (mods.control || mods.platform || mods.alt) return;
    if (e.key === "/") {
      this.filter.focus();
      cx.stop_propagation();
    } else if (e.key === "r") {
      this.refresh(cx, false);
      cx.stop_propagation();
    } else if (e.key === "a") {
      this.addFromPicker(cx);
      cx.stop_propagation();
    }
  }

  renderHeader(t, running) {
    const connected = this.loaded && !this.error;
    const offline = !connected && (this.loaded || Boolean(this.error));
    return h_flex().id("podman-head").flex_none().h(38).px(10).gap(7).items_center()
      .border_b(1).border_color(t.border)
      .child(icon("container", 15).text_color(t.accent))
      .child(div().font_semibold().text_size(13).text_color(t.foreground).child("Podman"))
      .when(connected, (el) => el.child(h_flex().gap(4).items_center()
        .child(div().size(6).flex_none().rounded(3).bg(t.done))
        .child(div().text_size(10.5).text_color(t.muted).child(running > 0 ? `${running} running` : "idle"))))
      .when(offline, (el) => el.child(h_flex().gap(4).items_center()
        .child(div().size(6).flex_none().rounded(3).bg(t.blocked))
        .child(div().text_size(10.5).text_color(t.blocked).child("offline"))))
      .when(!this.loaded && !this.error, (el) => el.child(h_flex().gap(5).items_center()
        .child(spinnerIcon(t))
        .child(div().text_size(10.5).text_color(t.dim).child("connecting"))))
      .child(div().flex_1())
      .child(this.iconButton(t, "podman-refresh-btn", "refresh", "Refresh containers (r)",
        (cx) => this.refresh(cx, false), { spinning: this.refreshing }))
      .child(this.iconButton(t, "podman-toggle-btn", "panel", "Toggle Podman pane (Ctrl+Cmd+D)",
        (cx) => this.togglePane(cx)));
  }

  renderFilter(t) {
    return h_flex().flex_none().px(10).pt(8).gap(6).items_center()
      .child(Input.new(this.filter).flex_1().min_w(0).h(28).px(8).items_center().rounded(6)
        .border_1().border_color(this.filtering ? t.accent : t.input)
        .bg(t.surface).text_color(t.foreground))
      .when(Boolean(this.query), (el) => el.child(this.iconButton(t, "podman-clear-filter", "x", "Clear filter (Esc)",
        (cx) => { this.filter.set_value(""); this.query = ""; cx.notify(); }, { tone: t.dim })));
  }

  renderBanners(t) {
    const out = [];
    if (this.notice) {
      out.push(this.banner(t, "notice", this.notice.level, this.notice.text, () => { this.notice = null; }));
    }
    if (this.error) {
      out.push(this.banner(t, "error", "error", `Podman unavailable: ${this.error}`, (cx) => {
        this.error = "";
        this.refresh(cx, true);
      }));
    }
    return out;
  }

  renderComposeSection(t, stacks) {
    const header = h_flex().px(10).pt(10).pb(4).items_center().gap(6)
      .child(icon("compose", 12).text_color(t.dim))
      .child(div().text_size(10.5).font_semibold().text_color(t.dim).child("COMPOSE"))
      .child(div().text_size(10.5).text_color(t.dim).child(String(stacks.length)))
      .child(div().flex_1())
      .child(this.iconButton(t, "podman-add-file", "plus", "Add compose file… (a)",
        (cx) => this.addFromPicker(cx)))
      .child(this.iconButton(t, "podman-add-folder", "folder-plus", "Add compose file from the current folder",
        (cx) => this.addCurrentFolder(cx), { spinning: this.addingCurrent }));

    if (stacks.length === 0) {
      return v_flex().flex_none().child(header)
        .child(v_flex().mx(8).mb(4).p(9).gap(5).rounded(8).border_1().border_color(t.border)
          .child(div().text_size(11.5).text_color(t.muted).child("No compose files yet."))
          .child(div().text_size(11).text_color(t.dim).child("Add a compose file to start it with podman-compose."))
          .child(h_flex().gap(6).mt(2)
            .child(button(t, {
              id: "podman-empty-add", icon: "plus", label: "Add file…", title: "Pick compose files",
              onClick: (cx) => this.addFromPicker(cx),
            }))
            .child(button(t, {
              id: "podman-empty-folder", icon: "folder-plus", label: "Current folder",
              title: "Find compose.yaml in the current folder",
              onClick: (cx) => this.addCurrentFolder(cx),
            }))));
    }
    return v_flex().flex_none().child(header).children(stacks.map((stack) => this.renderStack(t, stack)));
  }

  renderStack(t, stack) {
    const pending = this.composePending[stack.key];
    const status = pm.stackStatus(stack, this.containers);
    const tone = stateTone(t, status.kind);
    const sid = idFor("podman-stack", stack.key);
    let footer;
    if (pending) {
      footer = h_flex().h(24).gap(6).items_center()
        .child(spinnerIcon(t))
        .child(div().text_size(11).text_color(t.muted).child(PENDING_LABEL[pending] ?? "Working…"));
    } else {
      footer = h_flex().gap(4).items_center()
        .child(button(t, {
          id: `${sid}-up`, icon: "play", label: "Up", tone: t.done,
          title: "Start stack (podman-compose up -d)",
          onClick: (cx) => this.actOnStack("up", stack, cx),
        }))
        .child(button(t, {
          id: `${sid}-down`, icon: "stop", label: "Down", tone: t.blocked,
          title: "Stop and remove stack (podman-compose down)",
          onClick: (cx) => this.actOnStack("down", stack, cx),
        }))
        .child(button(t, {
          id: `${sid}-restart`, icon: "restart", label: "Restart",
          title: "Restart stack services (podman-compose restart)",
          onClick: (cx) => this.actOnStack("restart", stack, cx),
        }))
        .child(button(t, {
          id: `${sid}-logs`, icon: "logs", label: "Logs",
          title: "Follow logs in a new tab",
          onClick: () => this.openStackLogs(stack),
        }))
        .child(div().flex_1())
        .when(stack.saved, (el) => el.child(this.iconButton(t, `${sid}-unsave`, "trash",
          "Remove from list (containers keep running)",
          (cx) => { this.removeStack(stack); cx.notify(); }, { tone: t.dim })))
        .when(!stack.saved, (el) => el.child(this.iconButton(t, `${sid}-save`, "plus",
          "Save to compose list",
          (cx) => { this.saveStack(stack); cx.notify(); }, { tone: t.dim })));
    }
    return v_flex().id(sid).flex_none().mx(8).my(3).p(8).gap(5).rounded(8)
      .bg(t.surface).border_1().border_color(t.border)
      .child(h_flex().gap(6).items_center()
        .child(icon("compose", 13).text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground)
          .tooltip(stack.file).child(stack.name))
        .child(div().flex_none().px(6).h(18).flex().items_center().rounded(5)
          .bg(tone + "1f").text_size(10).font_semibold().text_color(tone).child(status.text)))
      .child(div().min_w(0).truncate().text_size(10.5).text_color(t.dim)
        .tooltip(stack.file).child(pm.prettyPath(stack.file, home())))
      .child(footer);
  }

  renderContainersSection(t, filtered, running) {
    const header = h_flex().px(10).pt(12).pb(4).items_center().gap(6)
      .child(icon("container", 12).text_color(t.dim))
      .child(div().text_size(10.5).font_semibold().text_color(t.dim).child("CONTAINERS"))
      .child(div().text_size(10.5).text_color(t.dim)
        .child(this.query ? `${filtered.length} of ${this.containers.length}` : String(this.containers.length)))
      .child(div().flex_1())
      .when(this.loaded && this.containers.length > 0, (el) => el.child(div().text_size(10.5).text_color(t.dim)
        .child(`${running} running`)));

    let body;
    if (!this.loaded && !this.error) {
      body = h_flex().px(10).py(8).gap(6).items_center()
        .child(spinnerIcon(t))
        .child(div().text_size(11.5).text_color(t.muted).child("Reading containers…"));
    } else if (this.error && this.containers.length === 0) {
      body = div().px(10).py(6).text_size(11.5).text_color(t.muted)
        .child("Containers are unavailable while Podman cannot be reached.");
    } else if (this.containers.length === 0) {
      body = div().px(10).py(6).text_size(11.5).text_color(t.muted).child("No containers.");
    } else if (filtered.length === 0) {
      body = div().px(10).py(6).text_size(11.5).text_color(t.muted)
        .child(`No containers match “${this.query}”.`);
    } else {
      body = v_flex().flex_none().children(filtered.map((container) => this.renderContainer(t, container)));
    }
    return v_flex().flex_none().child(header).child(body);
  }

  renderContainer(t, container) {
    const pending = this.pending[container.id];
    const tone = stateTone(t, pm.stateKind(container.state));
    const statusText = container.status || container.state;
    const ports = pm.formatPorts(container.ports);
    const allPorts = pm.formatPorts(container.ports, 32);
    const confirming = this.confirmRemove === container.id;
    const cid = `podman-c-${container.id}`;

    const top = h_flex().gap(6).items_center()
      .when(Boolean(pending), (el) => el.child(spinnerIcon(t)))
      .when(!pending, (el) => el.child(div().size(7).flex_none().rounded(4).bg(tone)))
      .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground)
        .tooltip(`${container.name}\n${container.id}`).child(container.name))
      .child(div().flex_none().max_w(130).truncate().text_size(10.5).text_color(tone)
        .tooltip(statusText).child(statusText));

    const meta = h_flex().gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted)
        .tooltip(container.image).child(pm.prettyImage(container.image)))
      .when(Boolean(container.project), (el) => el.child(div().flex_none().max_w(110).truncate()
        .px(5).h(16).flex().items_center().rounded(4).bg(t.raised).text_size(9.5).text_color(t.muted)
        .tooltip(`Compose project: ${container.project}${container.service ? " · service: " + container.service : ""}`)
        .child(container.project)));

    let footer;
    if (pending) {
      footer = h_flex().h(24).gap(6).items_center()
        .child(div().text_size(11).text_color(t.muted).child(PENDING_LABEL[pending] ?? "Working…"));
    } else if (confirming) {
      footer = h_flex().gap(6).items_center()
        .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.foreground).child("Remove this container?"))
        .child(button(t, {
          id: `${cid}-cancel-rm`, label: "Cancel", title: "Keep container",
          onClick: (cx) => { this.confirmRemove = null; cx.notify(); },
        }))
        .child(button(t, {
          id: `${cid}-yes-rm`, icon: "trash", label: "Remove", tone: t.blocked,
          title: "Remove container (podman rm -f)",
          onClick: (cx) => this.actOnContainer("remove", container, cx),
        }));
    } else {
      const actions = [];
      if (container.state === "running") {
        actions.push(button(t, {
          id: `${cid}-stop`, icon: "stop", label: "Stop", tone: t.blocked,
          title: "Stop container (podman stop)",
          onClick: (cx) => this.actOnContainer("stop", container, cx),
        }));
        actions.push(button(t, {
          id: `${cid}-restart`, icon: "restart", label: "Restart",
          title: "Restart container (podman restart)",
          onClick: (cx) => this.actOnContainer("restart", container, cx),
        }));
      } else if (container.state === "paused") {
        actions.push(button(t, {
          id: `${cid}-unpause`, icon: "play", label: "Resume", tone: t.done,
          title: "Resume container (podman unpause)",
          onClick: (cx) => this.actOnContainer("unpause", container, cx),
        }));
        actions.push(button(t, {
          id: `${cid}-stop`, icon: "stop", label: "Stop", tone: t.blocked,
          title: "Stop container (podman stop)",
          onClick: (cx) => this.actOnContainer("stop", container, cx),
        }));
      } else if (!["restarting", "removing", "dead"].includes(container.state)) {
        actions.push(button(t, {
          id: `${cid}-start`, icon: "play", label: "Start", tone: t.done,
          title: "Start container (podman start)",
          onClick: (cx) => this.actOnContainer("start", container, cx),
        }));
      }
      actions.push(button(t, {
        id: `${cid}-logs`, icon: "logs", label: "Logs",
        title: "Follow logs in a new tab",
        onClick: () => this.openContainerLogs(container),
      }));
      actions.push(div().flex_1());
      actions.push(this.iconButton(t, `${cid}-rm`, "trash", "Remove container…",
        (cx) => { this.confirmRemove = container.id; this.notice = null; cx.notify(); }, { tone: t.muted }));
      footer = h_flex().gap(4).items_center().children(actions);
    }

    return v_flex().id(cid).flex_none().mx(8).my(3).p(8).gap(5).rounded(8).bg(t.surface)
      .border_1().border_color(confirming ? t.blocked + "88" : t.border)
      .child(top)
      .child(meta)
      .when(Boolean(ports), (el) => el.child(div().min_w(0).truncate().text_size(10.5).text_color(t.dim)
        .tooltip(allPorts).child(ports)))
      .child(footer);
  }

  render() {
    if (this.floatingToggle) return this.renderFloatingToggle();
    const t = theme();
    const saved = this.savedFiles();
    const stacks = pm.allComposeStacks(this.containers, saved);
    const filtered = this.containers.filter((container) => pm.matchesQuery(container, this.query));
    const running = this.containers.filter((container) => container.state === "running").length;
    return v_flex().id("podman-pane").size_full().min_h(0).bg(t.background)
      .text_color(t.foreground).text_size(12.5)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .child(this.renderHeader(t, running))
      .child(this.renderFilter(t))
      .children(this.renderBanners(t))
      .child(div().flex_1().min_h(0).child(
        v_flex().id("podman-scroll").size_full().overflow_y_scrollbar().track_scroll(this.scroll)
          .pb(10)
          .child(this.renderComposeSection(t, stacks))
          .child(this.renderContainersSection(t, filtered, running))));
  }
}
