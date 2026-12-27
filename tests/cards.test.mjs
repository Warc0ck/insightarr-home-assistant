import assert from "node:assert/strict";
import test from "node:test";

const registry = new Map();
globalThis.HTMLElement = class {
  attachShadow() { this.shadowRoot = { replaceChildren() {} }; }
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
globalThis.document = { createElement: () => ({ style: {}, append() {} }) };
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
