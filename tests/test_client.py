"""Run inside the supported Home Assistant image. All data is synthetic."""
import json
from pathlib import Path
import unittest
from unittest.mock import AsyncMock

from custom_components.insightarr.api import Client, Problem, endpoint
from custom_components.insightarr.sensor import readings


class ClientTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.client = Client(None, "https://example.invalid/", "ia_"+"x"*43)
        self.identity = "a"*32

    def page(self, offset, count, total=101):
        return dict(installation=self.identity, scopes=["services","status"], total=total,
                    offset=offset, items=[dict(id=i+1,kind="Sonarr") for i in range(offset,offset+count)])

    def test_strict_origin(self):
        for url in ("http://example.invalid", "https://name@example.invalid", "https://example.invalid/?a=b",
                    "https://example.invalid/#key", "https://"):
            with self.assertRaises(Problem):
                endpoint(url)
        self.assertEqual(endpoint("https://example.invalid/base/"),"https://example.invalid/base")

    async def test_pages(self):
        self.client.get = AsyncMock(side_effect=[self.page(0,100),self.page(100,1)])
        identity, _, rows = await self.client.inventory()
        self.assertEqual((identity,len(rows)),(self.identity,101))

    async def test_incomplete_or_mixed_page(self):
        for page in [self.page(100,0),self.page(100,1,102),self.page(100,1) | {"installation":"b"*32}]:
            self.client.get = AsyncMock(side_effect=[self.page(0,100),page])
            with self.assertRaises(Problem):
                await self.client.inventory()

    async def test_wrong_installation_or_permission(self):
        for page in [self.page(0,1,1), self.page(0,1,1) | {"scopes":["services"]}]:
            self.client.get = AsyncMock(return_value=page)
            with self.assertRaises(Problem):
                await self.client.snapshot("b"*32)

    async def test_optional_timeout_and_revocation(self):
        page = self.page(0,1,1) | {"scopes":["services","status","alerts"]}
        self.client.get = AsyncMock(side_effect=[page,{"queue":0},Problem("cannot_connect")])
        values = readings(await self.client.snapshot(self.identity))
        self.assertEqual(values[0]["queue"],0)
        self.assertNotIn("acknowledged",values[0])
        self.client.get = AsyncMock(side_effect=[page,{},Problem("invalid_auth")])
        with self.assertRaises(Problem):
            await self.client.snapshot(self.identity)

    def test_metadata(self):
        folder = Path("custom_components/insightarr")
        manifest=json.loads((folder/"manifest.json").read_text())
        self.assertTrue(all(manifest[k] for k in ("domain","version","name","documentation","issue_tracker","codeowners","config_flow")))
        self.assertTrue((folder/"brand/icon.png").is_file())
        self.assertEqual((folder/"strings.json").read_bytes(),(folder/"translations/en.json").read_bytes())
        self.assertEqual(json.loads(Path("hacs.json").read_text())["name"],manifest["name"])
