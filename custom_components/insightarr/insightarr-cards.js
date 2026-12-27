// Home Assistant dashboard cards. All readings come from the current user's states.
const cards = [
  ["overview", "Overview", "Service coverage, queue and data freshness.",
    ["online", "enabled", "queue", "queue_partial", "freshness", "observed"]],
  ["alerts", "Alerts", "Active alerts, open incidents and the latest open alert.",
    ["alerts", "incidents", "unacknowledged", "alert_type", "acknowledged"]],
  ["system", "System", "RSS health, worker status and the latest observation.",
    ["rss", "healthy", "freshness", "observed"]],
  ["service", "Service", "Connection and available checks for one service.",
    ["connection", "name", "health", "queue"]],
  ["rss", "RSS schedule", "Planned and simulated starts, results and fallback for one manager.",
    ["rss_mode", "timer", "next", "simulation", "result", "duration", "fallback"]],
  ["transfers", "Transfers", "Current qBittorrent download and upload speeds.",
    ["download", "upload", "connection"]],
  ["history", "Transfer history", "Eight hours of recorded qBittorrent speeds.",
    ["download", "upload"]],
  ["playback", "Playback", "Active Jellyfin sessions and connection.",
    ["playing", "connection"]],
];

const labels = {
  online: "Online services", enabled: "Enabled services", queue: "Queue",
  queue_partial: "Incomplete queue", freshness: "Data freshness", observed: "Last check",
  alerts: "Active alerts", incidents: "Open incidents", unacknowledged: "Unacknowledged",
  alert_type: "Latest alert", acknowledged: "Alert acknowledged",
  rss: "RSS health", healthy: "Workers healthy", connection: "Connection",
  name: "Configured name", health: "Health", rss_mode: "RSS mode", timer: "Native timer",
  next: "Next planned start", simulation: "Next simulation", result: "Last result",
  duration: "Last duration", fallback: "Fallback due", download: "Download",
  upload: "Upload", playing: "Active sessions",
};

// Index the registry once per revision. Entity IDs and device names are editable.
const registries = new WeakMap();
function devices(hass, fields, selected) {
  if (!hass?.entities) return [];
  let index = registries.get(hass.entities);
  if (!index) {
    index = new Map();
    for (const entity of Object.values(hass.entities)) {
      const { platform, device_id, entity_id, translation_key } = entity;
      if (platform !== "insightarr" || !device_id || entity.hidden || !translation_key) continue;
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
    const rows = fields.filter(key => hass.states[sensors.get(key)])
      .map(key => ({ entity: sensors.get(key), name: labels[key] }));
    const device = hass.devices?.[id];
    const name = device?.name_by_user || device?.name || rows[0].entity;
    matches.push({ id, name, rows });
  }
  return matches.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

class InsightarrEditor extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      label { display: grid; gap: 8px; margin-block: 12px; }
      select { font: inherit; color: var(--primary-text-color); width: 100%; min-width: 0;
        border: 1px solid var(--divider-color); border-radius: 8px; padding: 12px;
        background: var(--card-background-color); }
    `;
    const label = document.createElement("label");
    label.textContent = "Insightarr device";
    this.select = document.createElement("select");
    label.append(this.select);
    root.append(style, label);
    this.select.addEventListener("change", () => {
      this.config = { ...this.config, device_id: this.select.value };
      this.dispatchEvent(new CustomEvent("config-changed", {
        detail: { config: this.config }, bubbles: true, composed: true,
      }));
    });
  }

  set hass(value) { this.ha = value; this.update(); }
  setConfig(config) { this.config = config; this.update(); }

  update() {
    if (!this.config || !this.ha) return;
    const options = devices(this.ha, this.fields).map(({ id, name, rows }, i, all) =>
      [id, all.some((other, j) => i !== j && other.name === name)
        ? name + " · " + rows[0].entity : name]);
    const current = this.config.device_id;
    if (!options.some(([id]) => id === current)) {
      options.unshift(["", current ? "Device unavailable" : "Choose a device"]);
    }
    const key = JSON.stringify(options);
    if (this.key !== key) {
      this.key = key;
      this.select.replaceChildren(...options.map(([id, name]) => {
        const option = new Option(name, id);
        option.disabled = !id;
        return option;
      }));
    }
    this.select.value = current || "";
  }
}

class InsightarrCard extends HTMLElement {
  static getStubConfig(hass) {
    const device = devices(hass, this.fields)[0];
    return device ? { device_id: device.id } : {};
  }

  static getConfigElement() {
    const editor = document.createElement("insightarr-card-editor");
    editor.fields = this.fields;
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
    if (!this.config || !this.ha) return;
    const { fields, title, history } = this.constructor;
    const [device] = devices(this.ha, fields, this.config.device_id || "");
    // Keep the native card (including history and focus) across state updates.
    const key = JSON.stringify([device, this.config.device_id]);
    if (key === this.key) {
      if (this.child) this.child.hass = this.ha;
      return;
    }
    this.key = key;
    this.child = undefined;
    this.shadowRoot.replaceChildren();
    if (!device) {
      this.message(this.config.device_id ? "Selected device unavailable. Check the device and permissions."
        : "Select a compatible device. Check the Insightarr permissions if none are listed.");
      return;
    }
    const config = {
      title: device.name + " · " + title,
      entities: device.rows,
      ...(history ? { type: "history-graph", hours_to_show: 8 }
        : { type: "entities", show_header_toggle: false }),
    };
    window.loadCardHelpers().then(helpers => {
      if (this.key !== key) return;
      this.child = helpers.createCardElement(config);
      this.child.hass = this.ha;
      this.shadowRoot.replaceChildren(this.child);
    }).catch(() => {
      if (this.key === key) this.message("Could not load the dashboard card. Reload the page.");
    });
  }

  message(text) {
    const card = document.createElement("ha-card");
    card.header = "Insightarr " + this.constructor.title;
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
  Object.assign(Card, { fields, title, history: slug === "history" });
  customElements.define(type, Card);
  window.customCards.push({
    type, name: "Insightarr " + title, description, preview: true,
    documentationURL: "https://github.com/Warc0ck/insightarr-home-assistant#dashboard-cards",
    getEntitySuggestion(hass, entityId) {
      const device = devices(hass, fields).find(item =>
        item.rows.some(row => row.entity === entityId));
      if (!device) return null;
      return { config: { type: "custom:" + type, device_id: device.id } };
    },
  });
}
