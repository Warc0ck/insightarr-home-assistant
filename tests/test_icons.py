"""Sensor icon coverage and identity stability on Home Assistant."""
import json
from pathlib import Path
import unittest
from unittest.mock import Mock

from custom_components.insightarr.sensor import Reading, SERVICE, SUMMARY


class IconTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.icons = json.loads(
            Path("custom_components/insightarr/icons.json").read_text()
        )["entity"]["sensor"]

    def test_icon_coverage_and_identity(self):
        self.assertEqual(set(self.icons), {row[0] for row in SUMMARY + SERVICE})
        coordinator = Mock(last_update_success=True)
        for sid, specs in ((0, SUMMARY), (5, SERVICE)):
            for spec in specs:
                slug, label, field, _ = spec
                with self.subTest(sid=sid, slug=slug):
                    values = {sid: {"kind": "Sonarr", field: None}}
                    entity = Reading(coordinator, "installation", sid, spec, values)
                    prefix = f"{sid}_" if sid else ""
                    self.assertEqual(entity.entity_id, f"sensor.insightarr_{prefix}{slug}")
                    self.assertEqual(entity.unique_id, f"installation:{sid}:{slug}")
                    self.assertEqual(entity.name, label)
                    self.assertEqual(entity.translation_key, slug)
                    self.assertIsNone(entity.native_value)
                    self.assertIsNone(entity.icon)  # Let the frontend handle overrides.

    def test_icon_fallbacks_and_ranges(self):
        for slug, spec in self.icons.items():
            with self.subTest(slug=slug):
                self.assertRegex(spec["default"], r"^mdi:[a-z0-9-]+$")
                self.assertFalse("range" in spec and "state" in spec)
                thresholds = [int(value) for value in spec.get("range", {})]
                self.assertEqual(thresholds, sorted(thresholds))
                for kind in ("state", "range"):
                    for icon in spec.get(kind, {}).values():
                        self.assertRegex(icon, r"^mdi:[a-z0-9-]+$")
                        self.assertNotEqual(icon, spec["default"])

    def test_state_keys_match_reported_values(self):
        for slug, states in {
            "connection": ["Online", "Partial", "Offline", "Missing", "Stale"],
            "freshness": ["Fresh", "Partial", "Stale", "Missing"],
            "result": ["Running", "Accepted", "Completed", "Unconfirmed", "Failed"],
            "healthy": ["True", "False"],
            "queue_partial": ["True", "False"],
            "acknowledged": ["True", "False"],
        }.items():
            icons = self.icons[slug]["state"]
            self.assertEqual(len({icons[state] for state in states}), len(states))
        for slug in ("alerts", "unacknowledged", "incidents", "queue", "playing"):
            icons = self.icons[slug]["range"]
            self.assertNotEqual(icons["0"], icons["1"])
