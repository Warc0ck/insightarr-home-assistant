# Insightarr for Home Assistant

Monitor an Insightarr installation from Home Assistant. This community integration reads the Insightarr API over HTTPS every 30 seconds. It never signs in to your media services, changes schedules, acknowledges an alert or sends a command.

**Requirements** · Insightarr 0.8.2 with a trusted HTTPS endpoint, Home Assistant 2026.12.3 or later and a dedicated API key. Tested with Home Assistant 2026.12.3. You need an existing Insightarr installation. This repository contains the client only.

GitHub mirrors the integration from Gitea. Use the GitHub repository below for Marketplace installation. You do not need a Gitea account.

## Install

1. In Home Assistant, open **Settings → Marketplace → Add from link**. Connect GitHub if prompted. Enter `Warc0ck/insightarr-home-assistant`, choose the integration, install it and follow any restart prompt. This is a custom repository, not a catalog listing.
2. Alternatively, copy the [insightarr](custom_components/insightarr) directory into the Home Assistant configuration directory under `custom_components/`. Check that `custom_components/insightarr/manifest.json` exists and restart Home Assistant. Choose one installation method.
3. In Insightarr, go to **Settings → API Access → Add API Key**. Select **Home Assistant** for status, services and alerts. Choose **Home Assistant Extended** to add live transfer speeds, active playback counts, worker health and scheduling. Select specific services or allow future services. Save and copy the key once.
4. In Home Assistant, choose **Settings → Devices & services → Add integration → Insightarr**. Enter the final HTTPS base URL (including a base path if needed) and the key without the Bearer prefix. Check the discovered devices. Duplicate installations are rejected.

## Updating the integration

Home Assistant integration **0.9.0** adds searchable dashboard cards and includes the sensor icons from **0.8.3**. It works with Insightarr server **0.8.2**. The integration has its own version numbers. A new feature increments the minor version and a fix increments the patch version. Marketplace may display a short commit ID for installations from the main branch.

Open **Settings → Marketplace → Installed → Insightarr**, choose **Update**, restart Home Assistant and reload the dashboard. Keep your existing entry and API key. Entity IDs, units and state values stay the same.

Icons follow the reported state. For example, an alert bell changes when the count rises above zero, and a checked database changes to a clock when readings become stale. The state text remains visible. If an entity still shows a manually selected icon, clear its icon override to use the integration default.

## What appears

The server device shows service counts, queue size and completeness, active alerts, open incidents, data freshness and RSS health. With the optional permissions it also shows the worker heartbeat, unacknowledged count and latest open alert. Service devices are identified by type and numeric ID. **Configured service names** is an additional opt-in permission and exposes a separate name sensor. You can rename devices locally.

- Radarr, Sonarr and Whisparr have separate connection, health and queue readings. RSS sensors distinguish planned and simulated starts, the last execution result, duration in seconds and the verified backup deadline. An accepted command does not establish completion.
- qBittorrent reports download and upload in bytes per second. Jellyfin reports active, unpaused playback sessions. Totals can be withheld when a media manager is outside the grant.
- A zero means a measured zero. A missing measurement is unknown. Unreachable or unauthorized readings become unavailable. A failed check can be fresh. A partial queue shows only known counts.
- New authorized instances appear automatically. An excluded or disabled device can remain in the registry with unavailable entities. Renaming a service or replacing the key keeps its identity. A replacement service gets a different ID.

## Dashboard cards

1. Open an editable dashboard, choose **Edit dashboard → Add card** and select **By card**.
2. Type `Insightarr` in **Search cards**. Select a preview from the results. The **By entity** tab also suggests relevant cards when you select an Insightarr sensor.
3. Check **Insightarr device**, choose the server or service instance you want and select **Save**. Repeat for other instances. Choose **Done** when finished.

The integration loads the cards locally. No separate download, resource registration or YAML is needed. It never edits your dashboards automatically. If the cards are missing after a restart, reload the page or reopen the app and check that the integration is configured.

| Search result | Readings |
| --- | --- |
| Insightarr Overview | Online and enabled services, queue completeness and freshness |
| Insightarr Alerts | Alert counts, open incidents and the latest open alert |
| Insightarr System | RSS health, worker status and last observation |
| Insightarr Service | One service's connection, optional name, health and queue |
| Insightarr RSS schedule | Mode, timer, planned and simulated starts, last result, duration and fallback |
| Insightarr Transfers | qBittorrent download and upload speeds |
| Insightarr Transfer history | Eight hours of speed history from Home Assistant Recorder |
| Insightarr Playback | Active Jellyfin sessions and connection |

Cards only use visible Insightarr sensors available to the signed-in user. Missing optional sensors are omitted. RSS schedule, transfers, transfer history and playback require the corresponding extended readings. If a selected device is removed, edit the card to choose a replacement. A card never silently switches to another instance.

## Optional YAML dashboard and automation

Start with the [Sections dashboard](examples/dashboard.yaml) for two Sonarr instances (1 and 2), qBittorrent (3) and Jellyfin (4). In an empty dashboard open the raw configuration editor and paste the file. JSON syntax is valid YAML. Adjust the entity IDs or omit cards that need missing permissions.

To generate files for a different selection on a workstation, run the following in a new empty directory. Use your own numeric IDs and case-sensitive service types. Add `--basic` for the basic profile.

```sh
python3 /path/to/examples/generate.py 1:Sonarr 2:Sonarr 3:qBittorrent 4:Jellyfin
```

With the integration, use only the generated `dashboard.yaml`. The additional `insightarr.yaml` is an alternative REST package. To use REST alone, replace the example origin, set `insightarr_authorization` in your protected `secrets.yaml` to the complete Bearer header value, and load the package under `homeassistant.packages`. Check the configuration before restarting. To migrate to the integration, record references, remove the REST package, restart and remove orphaned YAML entities **before the first integration setup**. Go to **Settings → Devices & services → Entities**, filter by **Not provided** and REST, and select only the retired Insightarr IDs from your list. Delete those registry entries. The old IDs can remain reserved even if the states are gone. If new IDs already have an `_2` suffix, update references or rename them after clearing the retired IDs. Reinstalling alone may retain the suffix.

The [optional notifications package](examples/notifications.yaml) reports a sustained API read failure, stale readings or a specific offline service through local persistent notifications. Replace the sample service ID and label. Merge the following into the existing Home Assistant configuration, copy the package alongside it, check the configuration and restart.

```yaml
homeassistant:
  packages:
    insightarr_notifications: !include notifications.yaml
```

It waits five minutes before reporting a problem and one minute before reporting recovery. Restored toggles suppress repeat alerts. The timing window restarts after Home Assistant restarts.

## Privacy and maintenance

- Choose a grant suitable for everyone with access to Home Assistant. Insightarr browser permissions and personal dismissals do not apply. Protect your configuration and backups. Never share keys, addresses or private logs.
- Review [Recorder](https://www.home-assistant.io/integrations/recorder/) before connecting. To exclude these sensors from new recordings, add `sensor.insightarr_*` to `recorder.exclude.entity_globs`. Revocation cannot erase past history or backups. Excluded entities have no new history graph data.
- **Reconfigure** lets you change the address or rotate the key for the same server. Confirm readings before revoking the old key. An authentication failure prompts you to reauthenticate. For certificate errors, fix the hostname and trust chain. Do not disable verification.
- Back up before upgrading. Use Marketplace updates or replace only the integration directory and restart. To remove, delete the configuration entry, uninstall the package, remove unused cards and automations and revoke the key. Restore the previous package and corresponding backup to roll back.
- For support, report versions, a safe reproduction and the error category. Do not attach configuration files. This integration is independent of the Home Assistant project.
