# Changelog

The Home Assistant integration follows its own version numbers. See the [installation and update guide](README.md) for compatibility and upgrade steps.

## 0.9.3

- Scale each qBittorrent speed independently on Transfers using B/s, KiB/s, MiB/s or GiB/s.
- Plot both directions on one scale in Transfer history. Inspect a time by tapping the graph or moving the slider. Keep gaps distinct from zero.
- Keep existing card selections, B/s sensor states, recorded history and automation thresholds.

## 0.9.2

- Show shared attention first on Alerts. Distinguish acknowledged incidents, notification pauses and the acknowledgement of the latest open alert.
- Separate current RSS scheduling from 24-hour results on System. Keep the original combined sensor for automations and older servers. Label service checks as source health.
- Add ten optional sensors with Insightarr 0.9.3. Keep existing entities, dashboard bindings, key profiles and the Home Assistant 2026.12.3 minimum.

## 0.9.1

- Preselect only a single compatible device. Explain missing readings and permissions before saving. Keep existing selections and allow visible unavailable devices with a warning.
- Distinguish missing transfer samples, a failed history request and a measured zero. Show only recorded series in the native graph.
- Document REST migration, key permissions, backups, recovery with a revoked key, narrow screens and Safari search. Include shorter, copyable examples.
- Keep the Insightarr 0.8.2 API baseline, Home Assistant 2026.12.3 minimum and existing sensor identities.

## 0.9.0

- Add eight searchable dashboard cards with device selection and support for renamed entities.
- Keep existing sensor identities, state icons and compatibility with Insightarr 0.8.2.

## 0.8.3

- Select sensor icons by state and keep the existing entity identifiers.
