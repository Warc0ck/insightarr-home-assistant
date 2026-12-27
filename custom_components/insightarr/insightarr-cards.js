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
      if (this.child) this.child.hass = this.ha;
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
    this.key = this.series = this.child = this.deviceName = undefined;
    this.shadowRoot.replaceChildren();
  }

  async checkHistory(device, revision) {
    // Ask only about the signed-in user's visible transfer sensors. A live
    // state, including a zero, says nothing about Recorder coverage.
    const now = Date.now();
    let rows;
    try {
      const history = await this.ha.callWS({
        type: "history/history_during_period",
        start_time: new Date(now - 8 * 3600000).toISOString(),
        end_time: new Date(now).toISOString(),
        entity_ids: device.rows.map(row => row.entity),
        minimal_response: true, no_attributes: true,
      });
      if (!history || typeof history !== "object" || Array.isArray(history)) throw new Error();
      rows = device.rows.filter(({ entity }) => (history[entity] ?? []).some(({ s }) => {
        if (typeof s !== "string") throw new Error();
        return s.trim() !== "" && Number.isFinite(Number(s));
      }));
    } catch {
      // A failed history request cannot establish that the series is empty.
      rows = undefined;
    }
    if (revision !== this.revision) return;
    const series = JSON.stringify(rows ?? null);
    if (series !== this.series) {
      this.series = series;
      this.child = undefined;
      if (!rows) this.message("History unavailable. Check Home Assistant History and Recorder.");
      else if (!rows.length) this.message("No samples in the last 8 hours. " + recorderHelp);
      else {
        const missing = device.rows.filter(row => !rows.includes(row)).map(row => row.name);
        this.renderNative({ ...device, rows }, revision,
          missing.length ? missing.join(", ") + " · No samples in the last 8 hours." : "");
      }
    }
    // Retry empty or incomplete history and drop stale series without querying
    // on every Home Assistant state change.
    if (this.isConnected) {
      this.timer = setTimeout(() => this.checkHistory(device, revision),
        rows?.length === device.rows.length ? 300000 : 60000);
    }
  }

  async renderNative(device, revision, note = "") {
    const { title, slug } = this.constructor;
    const series = this.series;
    const config = {
      title: device.name + " · " + title,
      entities: device.rows,
      ...(slug === "history" ? { type: "history-graph", hours_to_show: 8 }
        : { type: "entities", show_header_toggle: false }),
    };
    try {
      const helpers = await window.loadCardHelpers();
      if (this.revision !== revision || this.series !== series) return;
      this.child = helpers.createCardElement(config);
      this.child.hass = this.ha;
      this.shadowRoot.replaceChildren(this.child);
      if (note) {
        const status = document.createElement("p");
        status.textContent = note;
        this.shadowRoot.append(status);
      }
    } catch {
      if (this.revision === revision && this.series === series) {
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
