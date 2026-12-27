// Home Assistant dashboard cards. All readings come from the current user's states.
const recorderHelp = "Allow time for Recorder to collect samples. Current speeds can appear without history. A gap does not mean zero.";
const cards = [
  ["overview", "Overview", "Service coverage, queue and data freshness.",
    ["online", "enabled", "queue", "queue_partial", "freshness", "observed"]],
  ["alerts", "Alerts", "Shared attention, acknowledgements, notification pauses and open incidents.",
    ["alerts", "unacknowledged", "acknowledged_count", "incidents", "snoozed", "alert_type", "acknowledged"]],
  ["system", "System", "RSS scheduler now, confirmed starts over 24 hours and worker health.",
    ["rss", "scheduler", "healthy", "freshness", "observed", "rss_confirmed", "rss_completed",
      "rss_due", "rss_pending", "rss_unconfirmed", "rss_failed", "rss_skipped"]],
  ["service", "Service", "Connection and available checks for one service.",
    ["connection", "name", "health", "queue"]],
  ["rss", "RSS schedule", "Planned and simulated starts, results and fallback for one manager.",
    ["rss_mode", "timer", "next", "simulation", "result", "duration", "fallback"]],
  ["transfers", "Transfers", "Current qBittorrent download and upload speeds.",
    ["download", "upload", "connection"]],
  ["history", "Transfer history", "Eight hours of qBittorrent speeds. " + recorderHelp,
    ["download", "upload"]],
  ["playback", "Playback", "Active Jellyfin sessions and connection.",
    ["playing", "connection"]],
];

const labels = {
  online: "Online services", enabled: "Enabled services", queue: "Queue",
  queue_partial: "Incomplete queue", freshness: "Data freshness", observed: "Last check",
  alerts: "Active alerts", incidents: "Open incidents", unacknowledged: "Needs attention",
  acknowledged_count: "Acknowledged", snoozed: "Snoozed", alert_type: "Latest open alert",
  acknowledged: "Latest acknowledged", rss: "RSS combined", scheduler: "RSS scheduler now",
  rss_confirmed: "Confirmed · 24 h", rss_completed: "Completed · 24 h", rss_due: "Due · 24 h",
  rss_pending: "Pending · 24 h", rss_unconfirmed: "Unconfirmed · 24 h",
  rss_failed: "Failed · 24 h", rss_skipped: "Skipped · 24 h",
  healthy: "Workers healthy", connection: "Connection",
  name: "Configured name", health: "Source health", rss_mode: "RSS mode", timer: "Native timer",
  next: "Next planned start", simulation: "Next simulation", result: "Last result",
  duration: "Last duration", fallback: "Fallback due", download: "Download",
  upload: "Upload", playing: "Active sessions",
};

// A missing state cannot tell us whether access, discovery or visibility changed.
const requirements = {
  overview: "an Insightarr server with Status summary",
  alerts: "an Insightarr server with Status summary. Alerts adds the latest alert and its acknowledgement",
  system: "an Insightarr server with Status summary. Scheduler status adds current and 24-hour readings. Health check adds worker health",
  service: "a service covered by Service status",
  rss: "Radarr, Sonarr or Whisparr with Scheduler status (scheduling)",
  transfers: "qBittorrent with Transfer speeds and playback count (live)",
  history: "qBittorrent with Transfer speeds and playback count (live)",
  playback: "Jellyfin with Transfer speeds and playback count (live)",
};

function guidance(slug, current, options) {
  const match = options.find(item => item.id === current);
  if (match && !match.unavailable) return "";
  const check = " Check device access, sensor visibility and the API key. Requires " + requirements[slug] + ".";
  if (match) return "Device unavailable. You can save this selection, but readings may stay unavailable." + check;
  if (current) return "Selected device unavailable. The saved selection is kept unless you choose another device." + check;
  return options.length ? "Choose a device before saving. Without a selection this card has no readings."
    : "No compatible device visible. Cancel setup until a device is available." + check;
}

// Index the registry once per revision. Entity IDs and device names are editable.
const registries = new WeakMap();
function devices(hass, fields, selected) {
  if (!hass?.entities || !hass.states) return [];
  let index = registries.get(hass.entities);
  if (!index) {
    index = new Map();
    for (const entity of Object.values(hass.entities)) {
      const { platform, device_id, entity_id, translation_key } = entity;
      if (platform !== "insightarr" || !device_id || !translation_key ||
          entity.hidden || entity.hidden_by || entity.disabled_by) continue;
      if (!index.has(device_id)) index.set(device_id, new Map());
      index.get(device_id).set(translation_key, entity_id);
    }
    registries.set(hass.entities, index);
  }
  const matches = [];
  for (const [id, sensors] of index) {
    if (selected !== undefined && selected !== id) continue;
    // The first field identifies the target device, e.g. a server or a manager.
    if (!hass.states[sensors.get(fields[0])]) continue;
    // Keep the original primary entities for device selection and older servers.
    // Once detailed readings exist, avoid presenting a combined count or status as current.
    const visible = fields.filter(key => hass.states[sensors.get(key)]);
    const detail = fields[0] === "alerts" ? "unacknowledged" : fields[0] === "rss" ? "scheduler" : null;
    const detailed = detail && visible.includes(detail) &&
      !["unknown", "unavailable"].includes(hass.states[sensors.get(detail)].state);
    const rows = visible.slice(detailed ? 1 : 0)
      .map(key => ({ entity: sensors.get(key), name: labels[key] }));
    const device = hass.devices?.[id];
    const name = device?.name_by_user || device?.name || rows[0].entity;
    const primary = sensors.get(fields[0]);
    matches.push({ id, name, rows, primary, unavailable: hass.states[primary].state === "unavailable" });
  }
  return matches.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

class InsightarrEditor extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      p { overflow-wrap: anywhere; line-height: 1.45; }
      label { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-block: 12px; }
      select { box-sizing: border-box; font: inherit; color: var(--primary-text-color); width: 100%; min-width: 0;
        border: 1px solid var(--divider-color); border-radius: 8px; padding: 12px;
        background: var(--card-background-color); }
    `;
    const label = document.createElement("label");
    label.textContent = "Insightarr device";
    this.select = document.createElement("select");
    label.append(this.select);
    this.help = document.createElement("p");
    this.help.id = "guidance";
    this.help.setAttribute("role", "status");
    this.select.setAttribute("aria-describedby", this.help.id);
    this.select.required = true;
    root.append(style, label, this.help);
    this.select.addEventListener("change", () => {
      const device_id = this.select.value;
      if (!devices(this.ha, this.fields, device_id).length) return;
      this.config = { ...this.config, device_id };
      this.update();
      this.dispatchEvent(new CustomEvent("config-changed", {
        detail: { config: this.config }, bubbles: true, composed: true,
      }));
    });
  }

  set hass(value) { this.ha = value; this.update(); }
  setConfig(config) { this.config = config; this.update(); }

  update() {
    if (!this.config || !this.ha) return;
    const choices = devices(this.ha, this.fields);
    const current = this.config.device_id;
    const message = guidance(this.slug, current, choices);
    const text = [message, this.slug === "history" ? recorderHelp : ""].filter(Boolean).join(" ");
    if (this.help.textContent !== text) this.help.textContent = text;
    this.select.setAttribute("aria-invalid", String(!current));
    this.select.disabled = choices.length === 0;
    const options = choices.map(({ id, name, rows, unavailable }, i, all) => {
      const duplicate = all.some((other, j) => i !== j && other.name === name);
      return [id, name + (duplicate ? " · " + rows[0].entity : "") + (unavailable ? " (unavailable)" : "")];
    });
    if (!current) options.unshift(["", "Choose a device"]);
    else if (!choices.some(item => item.id === current)) {
      options.unshift([current, "Selected device unavailable"]);
    }
    const key = JSON.stringify(options);
    if (this.key !== key) {
      this.key = key;
      this.select.replaceChildren(...options.map(([id, name]) => {
        const option = new Option(name, id);
        option.disabled = !id || !choices.some(item => item.id === id);
        return option;
      }));
    }
    this.select.value = current || "";
  }
}

const speedUnits = ["B/s", "KiB/s", "MiB/s", "GiB/s"];
const historySeconds = 8 * 3600;

function speed(state) {
  if (typeof state !== "string" || !state.trim()) return null;
  const value = Number(state);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function scaleFor(peak) {
  let index = 0;
  while (index < speedUnits.length - 1 && peak >= 1024 ** (index + 1)) index++;
  return { unit: speedUnits[index], divisor: 1024 ** index };
}

// Only the native entities card sees these copies. More-info and automations
// still use the real entity ID and the original B/s state.
function transferView(hass, rows) {
  const states = {};
  for (const { entity, name } of rows) {
    if (name !== labels.download && name !== labels.upload) continue;
    const source = hass.states[entity];
    const value = speed(source.state);
    if (value === null) continue;
    const { unit, divisor } = scaleFor(value);
    states[entity] = {
      ...source, state: String(Number((value / divisor).toFixed(2))),
      attributes: { ...source.attributes, unit_of_measurement: unit },
    };
  }
  return { ...hass, states: Object.setPrototypeOf(states, hass.states) };
}

// Recorder returns state changes in seconds, including the state at the
// left edge. Keep explicit gaps and clip that first state to the window.
function recordedSpeeds(rows, history, end) {
  const start = end - historySeconds;
  let peak = 0;
  const lines = [];
  const missing = [];
  for (const row of rows) {
    const points = [];
    for (const { s, lu } of history[row.entity] ?? []) {
      if (typeof s !== "string" || !Number.isFinite(lu)) throw new Error();
      if (lu > end) continue;
      const time = Math.max(start, lu);
      if (points.at(-1)?.time === time) points.pop();
      points.push({ time, value: speed(s) });
    }
    if (!points.some(point => point.value !== null)) {
      missing.push(row.name);
      continue;
    }
    for (const point of points) peak = Math.max(peak, point.value ?? 0);
    lines.push({ ...row, points });
  }
  return { start, end, lines, missing, peak, ...scaleFor(peak) };
}

function svgElement(tag, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function historyPath(points, start, peak) {
  let path = "", active = false;
  for (const { time, value } of points) {
    const x = (1000 * (time - start) / historySeconds).toFixed(3);
    if (active) path += "H" + x;
    if (value !== null) {
      const y = (100 - 100 * value / (peak || 1)).toFixed(3);
      path += (active ? "V" : "M" + x + " ") + y;
    }
    active = value !== null;
  }
  return active ? path + "H1000" : path;
}

function node(tag, text = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function drawHistory(card, data, hass) {
  const { start, end, lines, peak, unit, divisor } = data;
  const locale = hass.locale?.language;
  const clockOptions = {
    hour: "2-digit", minute: "2-digit",
    timeZone: hass.locale?.time_zone === "server" ? hass.config?.time_zone : undefined,
  };
  const clock = new Intl.DateTimeFormat(locale, clockOptions);
  const detailedClock = new Intl.DateTimeFormat(locale, { ...clockOptions, second: "2-digit" });
  const time = seconds => clock.format(seconds * 1000);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const small = new Intl.NumberFormat(locale, { maximumSignificantDigits: 2 });
  const format = bytes => (bytes && bytes / divisor < 0.01 ? small : number).format(bytes / divisor);
  const style = node("style", `
    .history { padding: 0 16px 16px; font-variant-numeric: tabular-nums; }
    .chart { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; margin-block: 16px 10px; }
    .ticks { display: flex; flex-direction: column; justify-content: space-between;
      color: var(--secondary-text-color); font-size: .85em; line-height: 1; text-align: end; margin-block: -.5em; }
    .plot { position: relative; cursor: crosshair; }
    .marker { position: absolute; width: 7px; height: 7px; transform: translate(-50%, -50%); border-radius: 50%; }
    .plot svg { width: 100%; height: 140px; display: block; overflow: visible; }
    .axis, .legend { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .axis { color: var(--secondary-text-color); font-size: .9em; }
    .legend { margin-top: 12px; }
    .legend span { border-top: 3px solid; padding-block: 6px; }
    .history input { width: 100%; margin: 0; min-height: 32px; accent-color: var(--primary-color); }
    .history a { color: var(--primary-color); }
  `);
  const body = node("div");
  body.className = "history";
  const top = node("div");
  top.className = "axis";
  const link = node("a", "History ↗");
  const params = new URLSearchParams({ entity_id: lines.map(row => row.entity).join(","),
    back: "1", start_date: new Date(start * 1000).toISOString() });
  link.href = "/history?" + params;
  top.append(node("span", "Peak " + format(peak) + " " + unit), link);
  const chart = node("div");
  chart.className = "chart";
  const ticks = node("div");
  ticks.className = "ticks";
  if (peak) ticks.append(node("span", format(peak)), node("span", format(peak / 2)));
  else ticks.append(node("span"));
  ticks.append(node("span", "0"));
  const plot = node("div");
  plot.className = "plot";
  const svg = svgElement("svg", { viewBox: "0 0 1000 100", preserveAspectRatio: "none", "aria-hidden": "true" });
  const stroke = { "vector-effect": "non-scaling-stroke", fill: "none" };
  svg.append(svgElement("path", { ...stroke, d: "M0 0H1000 M0 50H1000 M0 100H1000", stroke: "var(--divider-color)" }));
  const legend = node("div");
  legend.className = "legend";
  const markers = [];
  const values = lines.map(({ name, points }) => {
    const upload = name === labels.upload;
    const color = upload ? "var(--warning-color, #e58900)" : "var(--primary-color, #0288d1)";
    svg.append(svgElement("path", { ...stroke, d: historyPath(points, start, peak),
      stroke: color, "stroke-width": 2, "stroke-dasharray": upload ? "6 3" : "none" }));
    const marker = node("span");
    marker.className = "marker";
    marker.style.background = color;
    markers.push(marker);
    const item = node("span");
    item.style.borderColor = color;
    item.style.borderTopStyle = upload ? "dashed" : "solid";
    legend.append(item);
    return item;
  });
  const cursor = svgElement("path", { ...stroke, stroke: "currentColor", opacity: .6 });
  svg.append(cursor);
  plot.append(svg, ...markers);
  chart.append(ticks, plot);
  const axis = node("div");
  axis.className = "axis";
  const timestamp = node("strong");
  axis.append(node("span", time(start)), timestamp, node("span", time(end)));
  const slider = node("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = String(historySeconds);
  slider.step = "1";
  const previous = card.querySelector("input");
  const focused = card.getRootNode().activeElement;
  const selected = Number(previous?.dataset.at);
  slider.value = selected >= start && selected <= end ? String(Math.round(selected - start)) : slider.max;
  slider.setAttribute("aria-label", "Transfer history time");
  function inspect() {
    const offset = Number(slider.value);
    const at = start + offset;
    cursor.setAttribute("d", "M" + (1000 * offset / historySeconds) + " 0V100");
    slider.dataset.at = offset === historySeconds ? "" : String(at);
    timestamp.textContent = detailedClock.format(at * 1000);
    lines.forEach(({ name, points }, index) => {
      const current = points.findLast(point => point.time <= at)?.value;
      const marker = markers[index];
      marker.hidden = current == null;
      marker.style.left = 100 * offset / historySeconds + "%";
      marker.style.top = 100 - 100 * (current ?? 0) / (peak || 1) + "%";
      values[index].textContent = name + " " + (current == null ? "—" : format(current) + " " + unit);
    });
    slider.setAttribute("aria-valuetext", [timestamp.textContent, ...values.map(item => item.textContent)].join(", "));
  }
  slider.addEventListener("input", inspect);
  plot.addEventListener("pointerdown", event => {
    const rect = plot.getBoundingClientRect();
    slider.value = String(Math.round(historySeconds * (event.clientX - rect.left) / rect.width));
    inspect();
  });
  inspect();
  body.append(top, chart, axis, slider, legend);
  if (data.missing.length) body.append(node("p", data.missing.join(", ") + " · No samples in the last 8 hours."));
  card.replaceChildren(style, body);
  if (previous && focused === previous) slider.focus({ preventScroll: true });
  else if (focused?.tagName === "A") link.focus({ preventScroll: true });
}

class InsightarrCard extends HTMLElement {
  static getStubConfig(hass) {
    const choices = devices(hass, this.fields);
    return choices.length === 1 ? { device_id: choices[0].id } : {};
  }

  static getConfigElement() {
    const editor = document.createElement("insightarr-card-editor");
    editor.fields = this.fields;
    editor.slug = this.slug;
    return editor;
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  getCardSize() { return this.child?.getCardSize?.() ?? this.constructor.fields.length + 1; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
  setConfig(config) { this.config = config; this.update(); }
  set hass(value) { this.ha = value; this.update(); }

  update() {
    if (!this.config || !this.ha || !this.isConnected) return;
    const { fields, slug } = this.constructor;
    const current = this.config.device_id;
    const choices = devices(this.ha, fields, current || undefined);
    const device = choices.find(item => item.id === current);
    const message = device ? "" : guidance(slug, current, choices);
    // Keep the native card and keyboard focus across ordinary state changes.
    const key = JSON.stringify([device?.id, device?.name, device?.rows, message, current]);
    if (key === this.key) {
      if (this.child && slug !== "history") this.updateNative(device);
      return;
    }
    this.reset();
    this.deviceName = device?.name;
    this.key = key;
    if (!device) {
      this.message(message);
    } else if (slug === "history") {
      this.message("Checking Recorder history…");
      this.checkHistory(device, this.revision);
    } else {
      this.renderNative(device, this.revision);
    }
  }

  connectedCallback() { this.update(); }
  disconnectedCallback() { this.reset(); }

  reset() {
    clearTimeout(this.timer);
    this.revision = (this.revision || 0) + 1;
    this.key = this.child = this.deviceName = undefined;
    this.shadowRoot.replaceChildren();
  }

  async checkHistory(device, revision) {
    // Ask only about the signed-in user's visible transfer sensors. A live
    // state, including a zero, says nothing about Recorder coverage.
    const now = Date.now();
    let data;
    try {
      const history = await this.ha.callWS({
        type: "history/history_during_period",
        start_time: new Date(now - historySeconds * 1000).toISOString(),
        end_time: new Date(now).toISOString(),
        entity_ids: device.rows.map(row => row.entity),
        minimal_response: true, no_attributes: true,
      });
      if (!history || typeof history !== "object" || Array.isArray(history)) throw new Error();
      data = recordedSpeeds(device.rows, history, now / 1000);
    } catch {
      // A failed history request cannot establish that the series is empty.
      data = undefined;
    }
    if (revision !== this.revision) return;
    if (!data?.lines.length) {
      this.child = undefined;
      this.message(data ? "No samples in the last 8 hours. " + recorderHelp
        : "History unavailable. Check Home Assistant History and Recorder.");
    } else {
      if (!this.child) {
        this.child = document.createElement("ha-card");
        this.child.header = device.name + " · " + this.constructor.title;
        this.shadowRoot.replaceChildren(this.child);
      }
      drawHistory(this.child, data, this.ha);
    }
    if (this.isConnected) this.timer = setTimeout(() => this.checkHistory(device, revision), 60000);
  }

  updateNative(device) {
    this.child.hass = this.constructor.slug === "transfers" ? transferView(this.ha, device.rows) : this.ha;
  }

  async renderNative(device, revision) {
    const config = {
      title: device.name + " · " + this.constructor.title,
      entities: device.rows, type: "entities", show_header_toggle: false,
    };
    try {
      const helpers = await window.loadCardHelpers();
      if (this.revision !== revision) return;
      this.child = helpers.createCardElement(config);
      this.updateNative(device);
      this.shadowRoot.replaceChildren(this.child);
    } catch {
      if (this.revision === revision) {
        this.message("Could not load the dashboard card. Reload the page.");
      }
    }
  }

  message(text) {
    const card = document.createElement("ha-card");
    card.header = (this.deviceName ? this.deviceName + " · " : "Insightarr ") + this.constructor.title;
    const body = document.createElement("div");
    body.textContent = text;
    body.style.padding = "0 16px 16px";
    card.append(body);
    this.shadowRoot.replaceChildren(card);
  }
}

if (!customElements.get("insightarr-card-editor")) {
  customElements.define("insightarr-card-editor", InsightarrEditor);
}
window.customCards ??= [];
for (const [slug, title, description, fields] of cards) {
  const type = "insightarr-" + slug;
  if (customElements.get(type)) continue;
  class Card extends InsightarrCard {}
  Object.assign(Card, { fields, title, slug });
  customElements.define(type, Card);
  window.customCards.push({
    type, name: "Insightarr " + title, description, preview: true,
    documentationURL: "https://github.com/Warc0ck/insightarr-home-assistant#dashboard-cards",
    getEntitySuggestion(hass, entityId) {
      const device = devices(hass, fields).find(item =>
        item.primary === entityId || item.rows.some(row => row.entity === entityId));
      if (!device) return null;
      return { config: { type: "custom:" + type, device_id: device.id } };
    },
  });
}
