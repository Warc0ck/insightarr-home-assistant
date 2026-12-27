# Insightarr for Home Assistant

Monitor your Insightarr installation from Home Assistant. This community integration reads the Insightarr API over HTTPS every 30 seconds. It never signs in to your media services, changes schedules, acknowledges an alert or sends a command.

**Requirements** · Insightarr with the 0.8.2 API or later, a trusted HTTPS endpoint, a dedicated read-only key and Home Assistant 2026.12.3 or later. The compatibility baseline is Insightarr 0.8.2 and Home Assistant 2026.12.3. The server and this client have independent versions. This repository contains the client only.

[Install](#install) · [Update](#updating-the-integration) · [Dashboard cards](#dashboard-cards) · [Restore](#restore-a-backup) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

## Before you connect

- **Already using REST?** [Back up first](#back-up-before-changes). Record the entity IDs used by dashboards and automations. Remove the REST package include and restart. **Before adding the integration**, open **Settings → Devices & services → Entities**. Filter by **Not provided** and REST. Delete only the retired Insightarr registrations that match your list. Inactive registrations can still reserve IDs. Keep unrelated entries. If you already see suffixes such as `_2`, clear the retired IDs first, then rename the new entities or update references. Reinstalling alone may retain suffixes. Use only one method per installation.
- **Review recording and access.** Anyone with access to the relevant Home Assistant entities can see the shared readings. Insightarr browser permissions and personal dismissals do not apply. To exclude new recordings, add `sensor.insightarr_*` to `recorder.exclude.entity_globs` in your existing [Recorder configuration](https://www.home-assistant.io/integrations/recorder/) before connecting. Check renamed IDs too. Exclusion prevents new history samples. Revocation does not erase existing history or backups.
- **Prepare HTTPS.** Use the final URL that Home Assistant can reach, including any base path. Avoid redirects and browser sign-in pages. For certificate errors, fix the hostname and trust chain. Keep verification enabled.

## Choose a key

In Insightarr, open **Settings → API Access → Add API Key**. Select the smallest set of permissions and service instances suitable for everyone who can see the dashboard.

| Choice | What it provides |
| --- | --- |
| **Home Assistant** | Status summary, Service status and Alerts. Includes open incident and alert counts, unacknowledged count and latest open alert details. |
| **Home Assistant Extended** | Adds Health check for worker health, Scheduler status for RSS details and Transfer speeds and playback count for qBittorrent and Jellyfin. |
| **Configured service names** | Separate opt-in that switches the profile to **Custom**. Neither preset includes names. You can rename devices locally instead. |

A custom key needs at least **Status summary** and **Service status**. Choose specific service IDs or allow all current and future services. A fixed list excludes replacement instances until you explicitly include them. Check the effective permissions and expiry, save and copy the key once.

## Install

1. Choose one installation method.
   - **Marketplace** · Open **Settings → Marketplace → Add from link**. Connect GitHub if prompted. Enter `Warc0ck/insightarr-home-assistant`, install the integration and follow any restart prompt. This is a custom repository. GitHub mirrors it from Gitea. No Gitea account is required.
   - **Manual** · Copy the [insightarr directory](custom_components/insightarr) under `custom_components/` in the Home Assistant configuration directory. Check that the copied directory contains `manifest.json` and restart Home Assistant.
2. Open **Settings → Devices & services → Add integration → Insightarr**. Enter the HTTPS URL and the dedicated key without a Bearer prefix. Duplicate installations are rejected.
3. Wait for the entry to load. Check the devices, entity IDs and latest observation before adding cards or enabling automations. The Marketplace icon can appear later. Its absence alone does not establish a connection fault.

## Back up before changes

Before migrating, updating, rotating a key or removing the integration, make a protected Home Assistant backup that includes configuration, the entity and device registries, dashboards and the Recorder database. Include any external database in your backup plan. Keep the matching integration files and record the version, entity IDs and selected devices. The entry and its backups contain the API key. Restrict access.

## Updating the integration

Client **0.9.3** adds automatic speed units to the two Insightarr transfer cards. No server update is required for this change. The detailed alert and scheduling readings introduced in client 0.9.2 still require server 0.9.3. The client keeps the existing sensor IDs, units, state meanings and device selections. Existing cards update when the new frontend module loads. See the [changelog](CHANGELOG.md).

1. [Back up before changes](#back-up-before-changes). Keep your existing entry and key.
2. For Marketplace, open **Settings → Marketplace → Installed → Insightarr** and choose **Update**. For a manual installation, stop Home Assistant and replace only the integration directory with the matching version.
3. Restart Home Assistant and reload the dashboard. Marketplace may show a short commit ID for a branch installation. **Update available** confirms discovery only. Check the installed manifest version, fresh readings, entity IDs and saved card selections. If necessary, [restore the matching backup](#restore-a-backup).

## Restore a backup

1. Pause affected automations. Restore the matching Home Assistant backup and client version together. For a manual restore, stop Home Assistant before replacing files. Restart and wait for the entry to load.
2. If the restored key is still valid, keep it and check the readings. If the key has expired or was revoked, leave it disabled. Use a current dedicated key with the same intended scope for the **same Insightarr installation**. Create a replacement if needed. Complete the reauthentication prompt on the existing entry with the trusted URL and key. Do not delete the entry or reconnect it to a different server.
3. Confirm that the entry loads, timestamps advance, expected devices and entity IDs match, and each card still shows its intended instance. Resume automations only after these checks.

## What appears

The server shows service counts, queue size and completeness, alerts, open incidents, freshness and RSS health. A failed check can be fresh. A partial queue shows only known counts. Totals can be withheld when a media manager falls outside the key's scope.

- Radarr, Sonarr and Whisparr have separate connection, health and queue readings. RSS sensors distinguish planned and simulated starts, the last execution result, duration in seconds and the verified fallback deadline. An accepted command does not establish completion.
- qBittorrent reports speeds in bytes per second. Jellyfin reports active, unpaused sessions. **0** is a measured zero. **Unknown** means a reading has no measured value. **Unavailable** can indicate a connection failure, a missing service or reduced access.
- New authorized instances appear automatically. An optional sensor that was never discovered can be absent. Previously registered sensors may remain unavailable after access narrows. Renaming a device or replacing the key keeps its identity. A replacement service gets a different ID.
- Icons follow the reported state. For example, an alert bell changes when the count rises above zero. Clear a manual entity icon override to use the integration default.

### Reading the alerts and RSS cards

- **Needs attention** uses the existing `sensor.insightarr_unacknowledged` count. **Open incidents** includes acknowledged issues. **Acknowledged** counts shared acknowledgements. **Snoozed** counts paused deliveries and can overlap either group. A dismissal in Insightarr belongs to one user and does not change these sensors. The latest open alert can already be acknowledged. If detailed readings are missing, the card can show the original **Active alerts** count.
- **Source health** is the service's own check. An online service can report **Warning** even with zero alerts needing attention. In Insightarr, go to **Monitoring → the service → Health → Details** to see the affected check and recommended action.
- **RSS scheduler now** uses `sensor.insightarr_scheduler`. With **Home Assistant Extended**, the System card separates current scheduling from the last 24 hours. **Confirmed** is the percentage of due starts with confirmed completion. Blackouts are excluded. Pending starts can still complete. An unconfirmed result lacks sufficient evidence. With no due starts the percentage is unknown. Use **RSS schedule** for each manager's native timer and last result.
- **RSS combined** uses the unchanged `sensor.insightarr_rss` when the detailed reading is unavailable, including with a basic key or an older server. A single unconfirmed run can keep this combined reading **Degraded** for 24 hours while current scheduling is **Healthy**. Existing automations keep the combined signal until you explicitly switch them.
- New optional sensors are discovered only when data is available. If permission is removed or an endpoint fails, previously discovered sensors can become unavailable. Review Recorder exclusions before upgrading. No new sensor contains raw alert messages, names or download titles.

## Dashboard cards

1. Open an editable dashboard. On a narrow screen, open **Open dashboard menu** (⋮) first. Choose **Edit dashboard → Add card → By card**.
2. Type `Insightarr` in **Search cards**. Choose a result. **By entity** also suggests cards for a selected Insightarr sensor and keeps that device.
3. Check **Insightarr device**. A single compatible device is preselected. With several, choose explicitly. For example, select **Sonarr 2** for one Service card and **Sonarr 1** for another. Select **Save**, then **Done**.

| Search result | Device and readings |
| --- | --- |
| Insightarr Overview | Server · online and enabled services, queue completeness and freshness |
| Insightarr Alerts | Server · shared attention, acknowledgements, open incidents, notification pauses and latest alert with Alerts |
| Insightarr System | Server · current scheduler and 24-hour results with Scheduler status, combined RSS fallback and worker health with Health check |
| Insightarr Service | One service · connection, optional name, health and queue where available |
| Insightarr RSS schedule | Radarr, Sonarr or Whisparr · Scheduler status for mode, timer, starts, result, duration and fallback |
| Insightarr Transfers | qBittorrent · live download and upload speeds |
| Insightarr Transfer history | qBittorrent · live speed sensors and eight hours of Home Assistant Recorder history |
| Insightarr Playback | Jellyfin · live playback count and connection |

**No compatible device visible?** Choose **Cancel**. Check the service instance, [key permissions](#choose-a-key) and visibility of the required sensor for the signed-in user. For example, a basic key can show a qBittorrent Service card but lacks the live readings needed for Transfers. Home Assistant can leave **Save** enabled with no device. An empty card has no readings until you edit it and make a selection.

**Device unavailable?** A visible but unavailable sensor allows you to prepare a card during an outage. The editor warns that readings may stay unavailable. Hidden or inaccessible primary sensors are excluded from new choices. Optional sensors can be omitted. An existing card keeps its device ID until you explicitly select a replacement. Restoring access can bring readings back without editing the card.

**Transfers** chooses B/s, KiB/s, MiB/s or GiB/s separately for download and upload. Each step is 1,024 times the previous unit. **Transfer history** uses one scale for both lines, based on the fastest recorded speed in the last eight hours. A solid line shows download and a dashed line shows upload. Tap the plot or move the time slider to inspect both values. The chart refreshes once a minute. A dash means no reading at that time.

These display units apply only to the two Insightarr cards. The sensors, automation thresholds, Recorder data, native **History** page and optional native YAML cards still use B/s.

**Transfer history** uses the signed-in user's visible speed sensors. Allow time for Recorder to collect the first samples. A current speed in Transfers does not prove that history exists. **No samples** means no numeric readings were returned for the indicated series in the eight-hour window. Check Recorder exclusions. A recorded zero is valid data. **History unavailable** means the history request failed. Check History and Recorder, then retry. The card checks again automatically.

**Only Manual appears?** The cards load locally, without resource registration or YAML. Check that the integration is configured, reload the page or reopen the app. In Safari, open the dashboard in a new tab and repeat **By card → Search cards**. This helped on an iPad. The cause of the delay is unknown.

## Optional YAML dashboard and automation

The [Sections dashboard](examples/dashboard.yaml) assumes **Home Assistant Extended**, two Sonarr instances (1 and 2), qBittorrent (3) and Jellyfin (4). In an empty dashboard, open the raw configuration editor and paste the file. JSON syntax is valid YAML. Adjust entity IDs to match local renames. The example uses native cards and keeps the original combined readings for older servers. Choose the searchable Insightarr cards above for the separate current and historical rows. Its native history graph can show current speeds in the legend even when Recorder has no samples.

For different services, copy [generate.py](examples/generate.py) into a new empty directory on a workstation. Run this command there with Python 3. Replace the numeric IDs and case-sensitive service types with your own. For the basic **Home Assistant** profile, add `--basic` after `generate.py`.

```sh
python3 generate.py \
  1:Sonarr 2:Sonarr \
  3:qBittorrent \
  4:Jellyfin
```

With the integration, use only the generated `dashboard.yaml`. The additional `insightarr.yaml` is an alternative REST package. For REST alone, replace the example origin, set `insightarr_authorization` in protected `secrets.yaml` to the complete Bearer header value and load the package under `homeassistant.packages`. Check the configuration before restarting. Read [Before you connect](#before-you-connect) before switching methods.

The [optional notifications package](examples/notifications.yaml) reports a sustained API read failure, stale readings or a specific offline service through local persistent notifications. Replace the sample service ID and label. Copy the file as `alerts.yaml` beside your Home Assistant configuration. Merge the following into the existing configuration, keeping a single `homeassistant` section. Check the configuration and restart.

```yaml
homeassistant:
  packages:
    ia_alerts:
      !include alerts.yaml
```

It waits five minutes before reporting a problem and one minute before reporting recovery. Restored toggles suppress repeat alerts. The timing window restarts after Home Assistant restarts.

## Privacy and maintenance

- **Reconfigure** lets you change the address or rotate the key for the same installation. Confirm fresh readings before revoking the old key. For a revoked key, follow [Restore a backup](#restore-a-backup) from step 2.
- To remove the integration, delete its entry, uninstall it through Marketplace or remove its directory while stopped, then restart. Remove unused cards and automations and revoke the dedicated key.
- For support, report versions, a safe reproduction and the error category. Never share keys, addresses, configuration files or private logs. This integration is independent of the Home Assistant project.
