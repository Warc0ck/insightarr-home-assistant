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

    def test_scoped_alerts_and_legacy_status(self):
        services = {1: dict(kind="Sonarr", health="Warning", state="Online"),
                    2: dict(kind="Sonarr", health=None, state="Stale")}
        summary = dict(rss="Degraded", alerts=3, openIncidents=3)
        alerts = dict(needsAttention=0, acknowledged=3, snoozed=1, total=3,
                      items=[dict(type="Service health", acknowledged=True)])
        snapshot = readings((services, summary, {"alerts": alerts}))
        root = snapshot[0]
        self.assertEqual((root["unacknowledged"], root["acknowledgedCount"], root["snoozed"]), (0, 3, 1))
        self.assertIs(root["acknowledged"], True)
        self.assertEqual(root["alerts"], 3)
        self.assertEqual(snapshot[1]["health"], "Warning")
        self.assertIsNone(snapshot[2]["health"])
        alerts.update(needsAttention=1, acknowledged=2)
        self.assertEqual(readings((services, summary, {"alerts":alerts}))[0]["unacknowledged"], 1)
        old = readings((services, summary, {"alerts":{"unacknowledged":0}}))[0]
        self.assertEqual(old["unacknowledged"], 0)
        self.assertNotIn("snoozed", old)
        self.assertNotIn("acknowledgedCount", old)
        self.assertNotIn("schedulerHealth", old)
        restricted = readings((services, dict(summary, schedulerHealth="Healthy", snoozed=1), {}))[0]
        self.assertNotIn("schedulerHealth", restricted)
        self.assertNotIn("snoozed", restricted)
        self.assertNotIn("unacknowledged", restricted)

    def test_reliability_is_independent_and_scoped(self):
        day = dict(due=10, completed=9, skipped=0, pending=0, failed=0, unconfirmed=1,
                   confirmedPercent=90.0, privateText="ignored")
        data = dict(schedulerHealth="Healthy", reliability24h=day,
                    items=[dict(service=1, timer="Verified", lastResult="Completed"),
                           dict(service=2, timer="Mismatch", lastResult="Failed")])
        services = {1:dict(kind="Sonarr"), 2:dict(kind="Sonarr")}
        def sample():
            return readings((services, dict(rss="Degraded"), {"scheduling":data}))
        rows = sample()
        self.assertEqual((rows[1]["timer"], rows[2]["timer"]), ("Verified", "Mismatch"))
        self.assertEqual((rows[1]["lastResult"],rows[2]["lastResult"]), ("Completed","Failed"))
        self.assertEqual((rows[0]["rss"],rows[0]["schedulerHealth"]), ("Degraded","Healthy"))
        for field in ("due","completed","skipped","pending","failed","unconfirmed","confirmedPercent"):
            self.assertEqual(rows[0][field], day[field])
        self.assertNotIn("privateText", rows[0])
        day.update(due=0, completed=0, unconfirmed=0, confirmedPercent=None)
        self.assertIsNone(sample()[0]["confirmedPercent"])
        day.update(due=1, pending=1, confirmedPercent=0)
        self.assertEqual(sample()[0]["confirmedPercent"], 0)
        day.update(confirmedPercent=101, failed=True, skipped=-1)
        self.assertTrue({"failed","confirmedPercent","skipped"}.isdisjoint(sample()[0]))
        data.update(reliability24h=None, schedulerHealth="Off")
        self.assertEqual(sample()[0]["schedulerHealth"],"Off")
        self.assertNotIn("due", sample()[0])

    def test_loss_of_grant_clears_discovered_readings(self):
        from unittest.mock import Mock
        from custom_components.insightarr.sensor import Reading, SUMMARY
        coordinator = Mock(last_update_success=True)
        spec = next(row for row in SUMMARY if row[0] == "scheduler")
        values = readings(({}, {}, {"scheduling":{"schedulerHealth":"Healthy"}}))
        entity = Reading(coordinator, self.identity, 0, spec, values)
        self.assertTrue(entity.available)
        self.assertEqual(entity.native_value, "Healthy")
        values.update(readings(({}, {"rss":"Degraded"}, {})))
        self.assertFalse(entity.available)
        self.assertIsNone(entity.native_value)
        values.update(readings(({}, {}, {"scheduling":{"schedulerHealth":"Degraded"}})))
        self.assertTrue(entity.available)
        self.assertEqual(entity.native_value, "Degraded")
        coordinator.last_update_success = False
        self.assertFalse(entity.available)

    def test_unknown_states_and_offline_sources(self):
        rows = readings(({1:dict(kind="Sonarr",state="Offline",health=None)}, {},
                         {"scheduling":{"schedulerHealth":"unexpected text",
                                        "reliability24h":{"failed":"unexpected text"}}}))
        self.assertIsNone(rows[1]["health"])
        self.assertEqual(rows[1]["state"],"Offline")
        self.assertNotIn("schedulerHealth", rows[0])
        self.assertNotIn("failed", rows[0])
