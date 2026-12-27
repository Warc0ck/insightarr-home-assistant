# Home Assistant integration 0.9.0

This feature release adds eight searchable cards to the existing integration. The server compatibility baseline remains Insightarr 0.8.2. The integration uses its own minor versions for new features and patch versions for fixes.

## Acceptance checks

Tested with an isolated Home Assistant 2026.12.3 instance, a synthetic HTTPS service and a disposable dashboard.

- Upgraded the integration from 0.8.3 and restarted Home Assistant. All 50 entity IDs from seven synthetic services and one server were preserved.
- In Chromium and WebKit, **Add card → By card** returned eight results for `Insightarr`. Selected a Sonarr device in **Insightarr Service**, saved the card and checked the selected device after reload. Repeated the picker flow at 390 × 844. In Chromium, selecting the online services sensor in **By entity** suggested **Insightarr Overview**.
- Rendered all eight cards in a Sections dashboard. No card exceeded the viewport in either browser at 320 × 640, 390 × 844, 844 × 390, 768 × 1024, 1024 × 768 and 1440 × 900. These are emulated viewports.
- Simulated service loss and recovery during normal polling. The online count changed from seven to zero and back to seven. Freshness indicators changed from Fresh to Stale and back without reloading either browser.
- Checked the local static route. The JavaScript module returned HTTP 200. Neither the Python client nor the manifest was served from that route.
- All 11 Python tests and three JavaScript tests passed. These include renamed devices, hidden or inaccessible sensors, repeated services, removal of a selected device and operation without the frontend.

To repeat the unit tests from the repository root in an environment with Home Assistant and Node.js installed, run the following commands.

```sh
python -m unittest discover -s tests -v
node --test tests/cards.test.mjs
```

This validation covers the integration files. It does not certify a Marketplace update on a physical device or eight hours of history collection.
