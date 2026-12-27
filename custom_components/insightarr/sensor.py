"""One device per service and shared entities for the installation."""
from datetime import datetime, timezone

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .api import DOMAIN

# Object ID suffix, friendly label, field name, optional unit or timestamp.
SUMMARY = (
    ("online", "Online services", "online", None),
    ("enabled", "Enabled services", "enabled", None),
    ("queue", "Queue", "queue", None),
    ("queue_partial", "Incomplete queue", "queuePartial", None),
    ("alerts", "Active alerts", "alerts", None),
    ("incidents", "Open incidents", "openIncidents", None),
    ("rss", "RSS health", "rss", None),
    ("freshness", "Data freshness", "freshness", None),
    ("observed", "Last observation", "updatedAt", "time"),
    ("healthy", "Workers healthy", "healthy", None),
    ("unacknowledged", "Unacknowledged alerts", "unacknowledged", None),
    ("acknowledged_count", "Acknowledged incidents", "acknowledgedCount", None),
    ("snoozed", "Snoozed incidents", "snoozed", None),
    ("scheduler", "RSS scheduler", "schedulerHealth", None),
    ("rss_confirmed", "RSS confirmed in 24 h", "confirmedPercent", "%"),
    ("rss_due", "RSS due in 24 h", "due", None),
    ("rss_completed", "RSS completed in 24 h", "completed", None),
    ("rss_pending", "RSS pending in 24 h", "pending", None),
    ("rss_skipped", "RSS skipped in 24 h", "skipped", None),
    ("rss_failed", "RSS failed in 24 h", "failed", None),
    ("rss_unconfirmed", "RSS unconfirmed in 24 h", "unconfirmed", None),
    ("alert_type", "Latest open alert", "type", None),
    ("acknowledged", "Latest alert acknowledged", "acknowledged", None),
)
SERVICE = (
    ("connection", "Connection", "state", None),
    ("health", "Health", "health", None),
    ("name", "Configured name", "name", None),
    ("queue", "Queue", "queue", None),
    ("download", "Download speed", "downloadBps", "B/s"),
    ("upload", "Upload speed", "uploadBps", "B/s"),
    ("playing", "Active playback sessions", "playing", None),
    ("rss_mode", "RSS mode", "mode", None),
    ("timer", "Native timer", "timer", None),
    ("next", "Next planned RSS start", "nextPlanned", "time"),
    ("simulation", "Next simulated RSS start", "nextSimulated", "time"),
    ("result", "Last RSS result", "lastResult", None),
    ("duration", "Last RSS duration", "lastDurationSeconds", "s"),
    ("fallback", "Native fallback due", "nativeFallbackDue", "time"),
)


def readings(snapshot):
    """Project only known fields. Missing keys mean unavailable, null values unknown."""
    services, summary, extra = snapshot
    # Optional readings must come from their own authorized endpoint.
    root = {field: summary[field] for field in (
        "online", "enabled", "queue", "queuePartial", "alerts", "openIncidents",
        "rss", "freshness", "updatedAt"
    ) if field in summary}
    if "health" in extra:
        root["healthy"] = extra["health"].get("healthy")
    if "alerts" in extra:
        alerts = extra["alerts"]
        latest = (alerts.get("items") or [{}])[0]
        # The existing unacknowledged entity already has the shared attention semantics.
        root.update(unacknowledged=alerts.get("needsAttention", alerts.get("unacknowledged")),
                    type=latest.get("type"), acknowledged=latest.get("acknowledged"))
        for key, field in (("acknowledged", "acknowledgedCount"), ("snoozed", "snoozed")):
            count = alerts.get(key)
            if type(count) is int and count >= 0:
                root[field] = count
    scheduling = extra.get("scheduling", {})
    state = scheduling.get("schedulerHealth")
    if state in ("Healthy", "Degraded", "Unknown", "Off", "Dry Run", "Recovery"):
        root["schedulerHealth"] = state
    day = scheduling.get("reliability24h")
    if isinstance(day, dict):
        for key in ("due", "completed", "pending", "skipped", "failed", "unconfirmed"):
            count = day.get(key)
            if type(count) is int and count >= 0:
                root[key] = count
        percent = day.get("confirmedPercent")
        if root.get("due") == 0:
            root["confirmedPercent"] = None
        elif root.get("due") and type(percent) in (float, int) and 0 <= percent <= 100:
            root["confirmedPercent"] = percent
    result = {0:root}
    schedule = {row["service"]:row for row in scheduling.get("items", [])}
    for sid, row in services.items():
        fields = {**row, **schedule.get(sid,{})}
        if row.get("kind") not in {"Sonarr","Radarr","Whisparr"}:
            fields.pop("queue", None)
        result[sid] = fields
    return result


async def async_setup_entry(hass, entry, async_add_entities):
    coordinator = entry.runtime_data
    known = set()
    values = {}

    @callback
    def discover():
        values.clear()
        if not coordinator.last_update_success:
            return
        values.update(readings(coordinator.data))
        entities = []
        for sid, row in values.items():
            for spec in (SERVICE if sid else SUMMARY):
                identity = sid, spec[0]
                if spec[2] in row and identity not in known:
                    known.add(identity)
                    entities.append(Reading(coordinator, entry.unique_id, sid, spec, values))
        if entities:
            async_add_entities(entities)

    entry.async_on_unload(coordinator.async_add_listener(discover))
    discover()


class Reading(CoordinatorEntity, SensorEntity):
    _attr_has_entity_name = True

    def __init__(self, coordinator, installation, sid, spec, values):
        super().__init__(coordinator)
        slug, self._attr_name, self._field, unit = spec
        self._attr_translation_key = slug
        self._values = values
        self._sid = sid
        self._attr_unique_id = f"{installation}:{sid}:{slug}"
        self.entity_id = "sensor.insightarr_" + (f"{sid}_" if sid else "") + slug
        if unit == "time":
            self._attr_device_class = SensorDeviceClass.TIMESTAMP
        elif unit:
            self._attr_native_unit_of_measurement = unit
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, f"{installation}:{sid}")},
            name=f"{values[sid]['kind']} {sid}" if sid else "Insightarr",
            manufacturer="Insightarr", model=values[sid]["kind"] if sid else "Server",
        )

    @property
    def available(self):
        return super().available and self._field in self._values.get(self._sid, {})

    @property
    def native_value(self):
        value = self._values.get(self._sid, {}).get(self._field)
        if self.device_class == SensorDeviceClass.TIMESTAMP:
            if type(value) not in (float, int):
                return None
            try:
                return datetime.fromtimestamp(value, timezone.utc)
            except (ValueError, OverflowError, OSError):
                return None
        return str(value) if isinstance(value, bool) else value
