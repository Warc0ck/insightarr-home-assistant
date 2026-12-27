"""Return no endpoint, credentials, names, IDs, exception text or readings."""


async def async_get_config_entry_diagnostics(hass, entry):
    return {"connected": entry.runtime_data.last_update_success, "config_version": entry.version}
