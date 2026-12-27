"""Check the frontend boundary without running an HTTP server."""
import json
from pathlib import Path
import unittest
from unittest.mock import AsyncMock, Mock, patch

from custom_components import insightarr


class CardTests(unittest.IsolatedAsyncioTestCase):
    async def test_only_card_module_is_served(self):
        hass = Mock()
        hass.config.components = {"frontend"}
        register = hass.http.async_register_static_paths = AsyncMock()
        folder = Path(insightarr.__file__).parent
        version = json.loads((folder / "manifest.json").read_text())["version"]
        with (
            patch.object(insightarr, "async_get_integration", return_value=Mock(version=version)),
            patch.object(insightarr.frontend, "add_extra_js_url") as add,
        ):
            self.assertTrue(await insightarr.async_setup(hass, {}))
            register.assert_awaited_once()
            (asset,) = register.await_args.args[0]
            self.assertEqual(Path(asset.path), folder / "insightarr-cards.js")
            self.assertTrue(Path(asset.path).is_file())
            self.assertFalse(asset.cache_headers)
            add.assert_called_once_with(hass, f"{asset.url_path}?v={version}")

    async def test_without_frontend(self):
        hass = Mock()
        hass.config.components = set()
        self.assertTrue(await insightarr.async_setup(hass, {}))
        hass.http.async_register_static_paths.assert_not_called()
