import assert from "node:assert/strict";
import test from "node:test";

const registry = new Map();
class Element {
  children = [];
  style = {};
  dataset = {};
  getRootNode() { return this; }
  querySelector(tag) {
    for (const child of this.children) {
      if (child.tag === tag) return child;
      const match = child.querySelector?.(tag);
      if (match) return match;
    }
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, callback) { this[name] = callback; }
  dispatchEvent(event) { this.lastEvent = event; }
}
globalThis.Option = class {
  constructor(text, value) { Object.assign(this, { text, value }); }
};
globalThis.HTMLElement = class extends Element {
  isConnected = true;
  attachShadow() { return this.shadowRoot = new Element(); }
};
globalThis.customElements = {
  define(name, ctor) {
    assert.ok(!registry.has(name) && ![...registry.values()].includes(ctor));
    registry.set(name, ctor);
  },
  get: name => registry.get(name),
};
globalThis.window = {
  loadCardHelpers: async () => ({ createCardElement: config => ({ config }) }),
};
globalThis.document = {
  createElement: tag => registry.has(tag) ? new (registry.get(tag))() : Object.assign(new Element(), { tag }),
  createElementNS: (_, tag) => document.createElement(tag),
};
await import("../custom_components/insightarr/insightarr-cards.js");
const { customCards } = window;

function fixture() {
  const hass = { entities: {}, states: {}, devices: {} };
  function add(id, name, key, entity, state = "0") {
    hass.entities[entity] = {
      entity_id: entity, platform: "insightarr", translation_key: key, device_id: id,
    };
    hass.states[entity] = { state };
    hass.devices[id] = { name };
  }
  add("server", "Insightarr", "online", "sensor.total");
  add("server", "Insightarr", "queue", "sensor.total_queue");
  add("a", "Sonarr", "connection", "sensor.renamed");
  add("b", "Sonarr", "connection", "sensor.second", "unavailable");
  add("b", "Sonarr", "queue", "sensor.queue");
  return hass;
}

test("eight distinct searchable cards and safe defaults for limited access", () => {
  assert.equal(customCards.length, 8);
  for (const card of customCards) {
    assert.match(card.name, /^Insightarr /);
    assert.deepEqual(registry.get(card.type).getStubConfig({}), {});
    assert.equal(card.getEntitySuggestion(fixture(), "sensor.unrelated"), null);
  }
  assert.deepEqual(registry.get("insightarr-history").getStubConfig(fixture()), {});
});

test("suggestions honor registered devices, hidden entities and user access", () => {
  const hass = fixture();
  const { getEntitySuggestion } = customCards.find(c => c.type === "insightarr-service");
  assert.equal(getEntitySuggestion(hass, "sensor.renamed").config.device_id, "a");
  assert.equal(getEntitySuggestion(hass, "sensor.queue").config.device_id, "b");
  assert.equal(getEntitySuggestion(hass, "sensor.total_queue"), null);
  delete hass.states["sensor.queue"];
  assert.equal(getEntitySuggestion(hass, "sensor.queue"), null);
  const restricted = fixture();
  restricted.entities["sensor.renamed"].hidden = true;
  restricted.entities["sensor.second"].platform = "other";
  assert.equal(getEntitySuggestion(restricted, "sensor.renamed"), null);
  assert.equal(getEntitySuggestion(restricted, "sensor.second"), null);
});

test("saved selection follows renames and never falls back to another service", async () => {
  const Service = registry.get("insightarr-service");
  const card = new Service();
  const hass = fixture();
  card.setConfig({ device_id: "b" });
  card.hass = hass;
  await Promise.resolve();
  assert.deepEqual(card.child.config.entities.map(row => row.entity), ["sensor.second", "sensor.queue"]);
  const child = card.child;
  card.hass = { ...hass, states: { ...hass.states, "sensor.queue": { state: "2" } } };
  assert.equal(card.child, child);
  assert.equal(child.hass.states["sensor.queue"].state, "2");
  hass.devices.b.name_by_user = "Renamed";
  card.hass = hass;
  await Promise.resolve();
  assert.equal(card.child.config.title, "Renamed · Service");
  delete hass.states["sensor.second"];
  card.hass = hass;
  await Promise.resolve();
  assert.equal(card.child, undefined);
});

test("every empty picker identifies the required device and grant", () => {
  const hints = [/Status summary/, /Status summary/, /Status summary/, /Service status/,
    /Sonarr.*scheduling/, /qBittorrent.*live/, /qBittorrent.*live/, /Jellyfin.*live/];
  customCards.forEach(({ type }, i) => {
    const Card = registry.get(type);
    const editor = Card.getConfigElement();
    editor.hass = { entities: {}, states: {} };
    editor.setConfig({});
    assert.equal(editor.select.disabled, true);
    assert.match(editor.help.textContent, hints[i]);
    assert.equal(editor.lastEvent, undefined);
  });
});

test("one choice is preselected only when creating a stub, never on a state change", () => {
  const Service = registry.get("insightarr-service");
  const hass = fixture();
  assert.deepEqual(Service.getStubConfig(hass), {});
  const editor = Service.getConfigElement();
  editor.setConfig({ layout: "keep" });
  editor.hass = hass;
  assert.equal(editor.select.value, "");
  assert.match(editor.help.textContent, /before saving/);
  assert.match(editor.select.children[2].text, /sensor.second.*unavailable/);
  assert.equal(editor.select.children[2].disabled, false);
  editor.select.value = "b";
  editor.select.change();
  assert.match(editor.help.textContent, /You can save/);
  const event = editor.lastEvent;
  assert.deepEqual(event.detail.config, { layout: "keep", device_id: "b" });
  delete hass.states["sensor.second"];
  editor.hass = hass;
  assert.deepEqual(Service.getStubConfig(hass), { device_id: "a" });
  assert.equal(editor.select.value, "b");
  assert.equal(editor.select.children[0].disabled, true);
  assert.match(editor.help.textContent, /Selected device unavailable/);
  hass.states["sensor.second"] = { state: "Online" };
  editor.hass = hass;
  assert.equal(editor.select.value, "b");
  assert.equal(editor.help.textContent, "");
  assert.equal(editor.lastEvent, event);
});

function transferFixture(callWS) {
  const hass = { entities: {}, states: {}, callWS };
  for (const key of ["download", "upload"]) {
    const id = "sensor." + key;
    hass.entities[id] = { entity_id: id, device_id: "client", translation_key: key, platform: "insightarr" };
    hass.states[id] = { state: "0" };
  }
  return hass;
}

const History = registry.get("insightarr-history");
const settle = () => new Promise(resolve => setImmediate(resolve));
async function historyCard(hass) {
  const card = new History();
  card.setConfig({ device_id: "client" });
  card.hass = hass;
  await settle();
  clearTimeout(card.timer);
  return card;
}
const message = card => card.shadowRoot.children[0].children[0].textContent;

test("no numeric samples, failed requests and measured zero have distinct outcomes", async () => {
  for (const response of [{}, { "sensor.download": [{ s: "unknown", lu: 1 }, { s: "unavailable", lu: 2 }, { s: "", lu: 3 }] }]) {
    const card = await historyCard(transferFixture(async () => response));
    assert.match(message(card), /No samples.*Recorder/);
    assert.equal(card.child, undefined);
  }
  const failed = await historyCard(transferFixture(async () => { throw new Error(); }));
  assert.match(message(failed), /History unavailable/);
  const zero = await historyCard(transferFixture(async () => ({ "sensor.download": [{ s: "0", lu: 1 }] })));
  assert.match(zero.child.querySelector("input")["aria-valuetext"], /Download 0 B\/s$/);
  assert.match(zero.child.querySelector("a").href, /entity_id=sensor.download&/);
  assert.match(zero.child.querySelector("p").textContent, /Upload.*No samples/);
});

test("history checks follow visibility and never use a stale response or a live fallback", async () => {
  const requests = [];
  const hass = transferFixture(request => new Promise(resolve => requests.push({ request, resolve })));
  const card = await historyCard(hass);
  card.hass = hass;
  assert.equal(requests.length, 1);
  const { request } = requests[0];
  assert.equal(request.type, "history/history_during_period");
  assert.equal(request.no_attributes, true);
  assert.equal(Date.parse(request.end_time) - Date.parse(request.start_time), 8 * 3600000);
  assert.deepEqual(request.entity_ids, ["sensor.download", "sensor.upload"]);
  delete hass.states["sensor.upload"];
  card.hass = hass;
  assert.deepEqual(requests[1].request.entity_ids, ["sensor.download"]);
  requests[1].resolve({});
  requests[0].resolve({ "sensor.download": [{ s: "5" }] });
  await settle();
  assert.match(message(card), /No samples/);
  clearTimeout(card.timer);
  const restricted = transferFixture(() => assert.fail("hidden primary sensor"));
  restricted.entities["sensor.download"].hidden = true;
  card.hass = restricted;
  await settle();
  assert.match(message(card), /Selected device unavailable/);
  assert.equal(card.child, undefined);
});

test("detached cards stop history checks and recheck when reconnected", async () => {
  let calls = 0;
  const hass = transferFixture(async () => ++calls === 1 ? {} : { "sensor.download": [{ s: "0", lu: 1 }] });
  const card = new History();
  card.isConnected = false;
  card.setConfig({ device_id: "client" });
  card.hass = hass;
  assert.equal(calls, 0);
  for (const n of [1, 2]) {
    card.isConnected = true;
    card.connectedCallback();
    await settle();
    const child = card.child;
    card.isConnected = false;
    card.disconnectedCallback();
    assert.equal(calls, n);
    assert.equal(Boolean(child), n === 2);
    assert.equal(card.shadowRoot.children.length, 0);
  }
});

test("attention and current scheduling lead without replacing legacy devices", async () => {
  const hass = fixture();
  for (const [slug, keys, expected, fallback] of [
    ["alerts", ["alerts", "incidents", "unacknowledged", "acknowledged_count", "snoozed", "acknowledged"],
      ["Needs attention", "Acknowledged", "Open incidents", "Snoozed", "Latest acknowledged"], "Active alerts"],
    ["system", ["rss", "scheduler", "rss_due", "rss_pending", "rss_confirmed", "rss_unconfirmed"],
      ["RSS scheduler now", "Confirmed · 24 h", "Due · 24 h", "Pending · 24 h", "Unconfirmed · 24 h"], "RSS combined"],
  ]) {
    const type = "insightarr-" + slug;
    const Card = registry.get(type);
    const card = new Card();
    const entities = {};
    for (const key of keys) {
      const entity = "sensor.custom_" + key;
      entities[entity] = { entity_id: entity, platform: "insightarr", translation_key: key, device_id: "server" };
      hass.states[entity] = {state: "0"};
    }
    const primary = Object.keys(entities)[0];
    hass.entities = { ...entities };
    card.setConfig({device_id:"server"});
    card.hass = hass;
    await Promise.resolve();
    assert.deepEqual(card.child.config.entities.map(row => row.name), expected);
    const suggestion = customCards.find(c => c.type === type).getEntitySuggestion;
    assert.equal(suggestion(hass, primary).config.device_id, "server");
    const detail = slug === "alerts" ? "unacknowledged" : "scheduler";
    for (const state of ["unavailable", "unknown", "0"]) {
      hass.states["sensor.custom_" + detail] = {state};
      card.hass = hass;
      await Promise.resolve();
      assert.deepEqual(card.child.config.entities.map(row => row.name),
        state === "0" ? expected : [fallback, ...expected]);
    }
    hass.entities = { [primary]: entities[primary] };
    card.hass = hass;
    await Promise.resolve();
    assert.deepEqual(card.child.config.entities.map(row => row.name), [fallback]);
    hass.entities = { ...entities, [primary]: {...entities[primary], hidden:true} };
    assert.equal(suggestion(hass, primary), null);
  }
});

test("live units follow each direction without changing the source or connection", async () => {
  const hass = transferFixture();
  const id = "sensor.online";
  hass.entities[id] = { entity_id: id, device_id: "client", translation_key: "connection", platform: "insightarr" };
  hass.states[id] = { state: "Online" };
  const Transfers = registry.get("insightarr-transfers");
  const card = new Transfers();
  card.setConfig({ device_id: "client" });
  for (const [raw, shown, unit] of [
    ["0", "0", "B/s"], ["1023", "1023", "B/s"], ["1024", "1", "KiB/s"],
    ["1048576", "1", "MiB/s"], ["13107200", "12.5", "MiB/s"],
    ["1073741824", "1", "GiB/s"], ["2048", "2", "KiB/s"],
    ["unknown", "unknown", "B/s"], ["unavailable", "unavailable", "B/s"],
  ]) {
    const attributes = Object.freeze({ unit_of_measurement: "B/s", friendly_name: "Speed" });
    const states = Object.freeze({ ...hass.states, "sensor.download": Object.freeze({ state: raw, attributes }),
      "sensor.upload": { state: "655360", attributes } });
    card.hass = { ...hass, states };
    await settle();
    const view = card.child.hass.states;
    assert.equal(view["sensor.download"].state, shown);
    assert.equal(view["sensor.download"].attributes.unit_of_measurement, unit);
    assert.equal(view["sensor.download"].attributes.friendly_name, "Speed");
    assert.equal(view["sensor.upload"].state, "640");
    assert.equal(view["sensor.upload"].attributes.unit_of_measurement, "KiB/s");
    assert.equal(view[id], states[id]);
    assert.equal(states["sensor.upload"].state, "655360");
    assert.equal(states["sensor.download"].state, raw);
  }
});

test("history shares the recorded peak, preserves gaps, and rescales on refresh", async () => {
  let high = true;
  const hass = transferFixture(async request => {
    const start = Date.parse(request.start_time) / 1000;
    return {
      "sensor.download": [
        { lu: start - 60, s: "1024" }, { lu: start + 3600, s: "0" },
        { lu: start + 7200, s: "unavailable" }, { lu: start + 14400, s: "65536" },
      ],
      "sensor.upload": [{ lu: start, s: high ? "1048576" : "512" }],
    };
  });
  hass.locale = { language: "en-US" };
  const card = await historyCard(hass);
  const slider = card.child.querySelector("input");
  assert.match(slider["aria-valuetext"], /Download 0.06 MiB\/s, Upload 1 MiB\/s/);
  const path = card.child.querySelector("svg").children[1].d;
  assert.match(path, /H125\.000V100\.000H250\.000M500\.000/);
  for (const [at, text] of [[0, "0.00098 MiB/s"], [4000, "0 MiB/s"], [9000, "—"]]) {
    slider.value = String(at);
    slider.input();
    assert.ok(slider["aria-valuetext"].includes("Download " + text));
  }
  high = false;
  await card.checkHistory({ name: "Client", rows: [
    { entity: "sensor.download", name: "Download" }, { entity: "sensor.upload", name: "Upload" },
  ] }, card.revision);
  clearTimeout(card.timer);
  const refreshed = card.child.querySelector("input");
  assert.match(refreshed["aria-valuetext"], /Download —, Upload 0.5 KiB\/s/);
  refreshed.value = refreshed.max;
  refreshed.input();
  assert.match(refreshed["aria-valuetext"], /Download 64 KiB\/s/);
});

test("a tiny reading stays nonzero on the GiB scale and missing times are rejected", async () => {
  const hass = transferFixture(async () => ({
    "sensor.download": [{ lu: 1, s: "1073741824" }],
    "sensor.upload": [{ lu: 1, s: "1" }],
  }));
  hass.locale = { language: "en-US" };
  const card = await historyCard(hass);
  assert.match(card.child.querySelector("input")["aria-valuetext"], /Download 1 GiB\/s, Upload 0\.00000000093 GiB\/s/);
  const broken = await historyCard(transferFixture(async () => ({ "sensor.download": [{ s: "42" }] })));
  assert.match(message(broken), /History unavailable/);
});
