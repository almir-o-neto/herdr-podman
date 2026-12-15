// Pure helpers for the Podman pane: parsing `podman ps` output and compose paths.

export function cleanOutput(text) {
  return String(text ?? "")
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""))
    .join("\n")
    .trim();
}

export function summarizeError(result, fallback = "Podman command failed") {
  const err = cleanOutput(result?.stderr);
  const out = cleanOutput(result?.stdout);
  const text = err || out;
  if (!text) return `${fallback} (exit ${result?.code ?? "?"}).`;
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.slice(-4).join("\n").slice(0, 600);
}

export function oneLine(text, max = 160) {
  const line = cleanOutput(text).split("\n").filter(Boolean).pop() ?? "";
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
}

export function normalizePath(value) {
  let p = String(value ?? "").replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p;
}

export function pathKey(path) {
  return normalizePath(path);
}

export function dirname(path) {
  const p = normalizePath(path);
  const at = p.lastIndexOf("/");
  if (at < 0) return "";
  if (at === 0) return "/";
  return p.slice(0, at);
}

export function basename(path) {
  const p = normalizePath(path);
  const at = p.lastIndexOf("/");
  return at < 0 ? p : p.slice(at + 1);
}

export function joinPath(dir, rel) {
  const r = String(rel ?? "").replace(/\\/g, "/");
  if (!r) return normalizePath(dir);
  if (r.startsWith("/") || /^[A-Za-z]:\//.test(r)) return normalizePath(r);
  return normalizePath(normalizePath(dir) + "/" + r);
}

export function prettyPath(path, homeDir) {
  const p = normalizePath(path);
  const h = normalizePath(homeDir);
  if (!h) return p;
  if (p === h) return "~";
  return p.startsWith(h + "/") ? "~" + p.slice(h.length) : p;
}

export function prettyImage(image) {
  let s = String(image ?? "").trim();
  s = s.replace(/^docker\.io\/library\//i, "").replace(/^docker\.io\//i, "").replace(/^library\//i, "");
  return s || "(no image)";
}

export function shortId(id) {
  return String(id ?? "").slice(0, 12);
}

export function formatPorts(ports, limit = 2) {
  if (!Array.isArray(ports)) return "";
  const parts = [];
  for (const p of ports) {
    if (!p || typeof p !== "object") continue;
    const c = p.container_port ?? p.containerPort;
    const h = p.host_port ?? p.hostPort;
    const proto = p.protocol && p.protocol !== "tcp" ? "/" + p.protocol : "";
    const host = typeof p.host_ip === "string" && p.host_ip && !["0.0.0.0", "127.0.0.1", "::", "[::]"].includes(p.host_ip)
      ? p.host_ip + ":" : "";
    if (h !== undefined && h !== null && h !== "") parts.push(`${host}${h}→${c}${proto}`);
    else if (c !== undefined && c !== null) parts.push(`${c}${proto}`);
  }
  if (!parts.length) return "";
  if (parts.length > limit) return parts.slice(0, limit).join(" · ") + ` +${parts.length - limit}`;
  return parts.join(" · ");
}

function normalizeState(value) {
  const lower = String(value || "").toLowerCase();
  if (lower.includes("paused")) return "paused";
  if (lower.includes("restarting")) return "restarting";
  if (lower.includes("removing")) return "removing";
  if (lower.includes("running") || lower.startsWith("up")) return "running";
  if (lower.includes("created")) return "created";
  if (lower.includes("exited")) return "exited";
  if (lower.includes("dead")) return "dead";
  if (lower.includes("stopped")) return "stopped";
  return lower || "unknown";
}

function normalizeContainer(raw) {
  const id = String(raw?.Id ?? raw?.ID ?? "").trim();
  if (!id) return null;
  const names = Array.isArray(raw.Names) ? raw.Names : [raw.Names ?? raw.Name ?? ""];
  const name = String(names[0] ?? "").replace(/^\//, "");
  const labels = raw.Labels && typeof raw.Labels === "object" ? raw.Labels : {};
  return {
    id,
    name: name || shortId(id),
    image: String(raw.Image ?? ""),
    state: normalizeState(raw.State || raw.Status),
    status: String(raw.Status ?? ""),
    ports: Array.isArray(raw.Ports) ? raw.Ports : [],
    created: typeof raw.Created === "number" ? raw.Created : Number(raw.Created) || 0,
    project: labels["com.docker.compose.project"] || labels["io.podman.compose.project"] || "",
    service: labels["com.docker.compose.service"] || labels["io.podman.compose.service"] || "",
    workingDir: labels["com.docker.compose.project.working_dir"] || "",
    configFiles: labels["com.docker.compose.project.config_files"] || "",
  };
}

export function parseContainers(stdout) {
  const text = String(stdout ?? "").trim();
  const raw = text ? JSON.parse(text) : [];
  if (!Array.isArray(raw)) throw new Error("Unexpected podman ps output.");
  return raw.map(normalizeContainer).filter(Boolean);
}

const STATE_ORDER = {
  running: 0, restarting: 1, paused: 1, removing: 1, created: 2, exited: 2, stopped: 2, unknown: 2, dead: 3,
};

export function sortContainers(list) {
  return [...list].sort((a, b) =>
    (STATE_ORDER[a.state] ?? 2) - (STATE_ORDER[b.state] ?? 2) ||
    (a.project || "").localeCompare(b.project || "") ||
    a.name.localeCompare(b.name));
}

export function stateKind(state) {
  if (state === "running") return "good";
  if (state === "paused" || state === "restarting" || state === "removing") return "warn";
  if (state === "dead") return "bad";
  return "dim";
}

export function matchesQuery(container, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return true;
  const hay = [
    container.name, container.image, container.state, container.status,
    container.project, container.service, container.id, formatPorts(container.ports, 32),
  ].join(" ").toLowerCase();
  return q.split(/\s+/).every((part) => hay.includes(part));
}

export function parseSavedCompose(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (const item of value) {
    const file = typeof item === "string" ? item : item?.file;
    if (typeof file !== "string" || !file.trim()) continue;
    const p = normalizePath(file.trim());
    if (!p) continue;
    const key = pathKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export function configFileList(value) {
  return String(value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
}

export function makeStack(file, saved, project = "", dir = "") {
  const normalized = normalizePath(file);
  const directory = normalizePath(dir || dirname(normalized));
  const base = basename(normalized);
  const projectName = project || basename(directory) || base.replace(/\.(ya?ml)$/i, "");
  return {
    key: pathKey(normalized),
    file: normalized,
    dir: directory,
    base,
    name: projectName,
    project: projectName,
    saved: Boolean(saved),
  };
}

export function allComposeStacks(containers, savedFiles) {
  const saved = [];
  const seen = new Set();
  for (const file of savedFiles) {
    const stack = makeStack(file, true);
    if (seen.has(stack.key)) continue;
    seen.add(stack.key);
    saved.push(stack);
  }
  const discovered = [];
  for (const c of containers) {
    if (!c.workingDir || !c.configFiles) continue;
    for (const item of configFileList(c.configFiles)) {
      const file = joinPath(c.workingDir, item);
      const stack = makeStack(file, false, c.project, c.workingDir);
      if (seen.has(stack.key)) continue;
      seen.add(stack.key);
      discovered.push(stack);
    }
  }
  return saved.concat(discovered);
}

export function containersOfStack(stack, containers) {
  return containers.filter((c) => {
    if (c.workingDir) {
      if (normalizePath(c.workingDir) !== stack.dir) return false;
      const files = configFileList(c.configFiles).map((item) => basename(normalizePath(item)));
      if (!files.length) return true;
      return files.includes(stack.base);
    }
    return Boolean(c.project && c.project === stack.project);
  });
}

export function stackStatus(stack, containers) {
  const all = containersOfStack(stack, containers);
  const total = all.length;
  const up = all.filter((c) => c.state === "running").length;
  if (total === 0) return { total, up, text: "Not created", kind: "dim" };
  if (up === total) return { total, up, text: total === 1 ? "Up" : `Up ${up}/${total}`, kind: "good" };
  if (up > 0) return { total, up, text: `Partial ${up}/${total}`, kind: "warn" };
  return { total, up, text: `Stopped (${total})`, kind: "dim" };
}
