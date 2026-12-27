"""Connect one entry per installation and verify replacement credentials."""
import probatio

from homeassistant.config_entries import ConfigFlow, SOURCE_REAUTH, SOURCE_RECONFIGURE
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType

from .api import DOMAIN, Client, Problem


class InsightarrFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        return await self._form("user", user_input)

    async def async_step_reconfigure(self, user_input=None):
        return await self._form("reconfigure", user_input, self._get_reconfigure_entry())

    async def async_step_reauth(self, entry_data):
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input=None):
        return await self._form("reauth_confirm", user_input, self._get_reauth_entry())

    async def _form(self, step, values, entry=None):
        errors = {}
        url = entry.data["url"] if entry else "https://"
        if values is not None:
            try:
                client = Client(async_get_clientsession(self.hass), values["url"], values["api_key"].strip())
                url = client.url
                identity, _, _ = await client.inventory()
                await client.get("status")
            except Problem as ex:
                errors["base"] = str(ex)
            else:
                data = {"url": url, "api_key": values["api_key"].strip()}
                await self.async_set_unique_id(identity)
                if self.source in (SOURCE_REAUTH, SOURCE_RECONFIGURE):
                    self._abort_if_unique_id_mismatch(reason="wrong_installation")
                    return self.async_update_reload_and_abort(entry, data=data)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title="Insightarr", data=data)
        return self.async_show_form(
            step_id=step, errors=errors,
            data_schema=probatio.Schema({
                probatio.Required("url", default=url): str,
                probatio.Required(probatio.Secret("api_key")): TextSelector(
                    TextSelectorConfig(type=TextSelectorType.PASSWORD)
                ),
            }),
        )
