"""Home Assistant integration for Insightarr."""
from datetime import timedelta
import logging

from homeassistant.const import Platform
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import DOMAIN, Client, Problem

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
PLATFORMS = [Platform.SENSOR]


async def async_setup_entry(hass, entry):
    client = Client(async_get_clientsession(hass), entry.data["url"], entry.data["api_key"])

    async def update():
        try:
            return await client.snapshot(entry.unique_id)
        except Problem as ex:
            if str(ex) in ("invalid_auth", "permissions", "wrong_installation"):
                raise ConfigEntryAuthFailed("Check Insightarr access") from None
            raise UpdateFailed("Insightarr readings unavailable") from None

    coordinator = DataUpdateCoordinator(
        hass, logging.getLogger(__name__), name=DOMAIN, config_entry=entry,
        update_interval=timedelta(seconds=30), update_method=update,
    )
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)


async def async_unload_entry(hass, entry):
    await hass.config_entries.async_unload_platforms_or_raise(entry, PLATFORMS)
