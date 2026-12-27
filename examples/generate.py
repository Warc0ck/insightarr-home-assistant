"""Generate standard Home Assistant YAML and a dashboard. No network or credential access."""
import argparse
import json
from pathlib import Path

MANAGERS = {"Sonarr","Radarr","Whisparr"}
KINDS = MANAGERS | {"Jellyfin","qBittorrent","Prowlarr","Byparr"}


def generate(devices, extended=True):
    rows = ["rest:"]
    cards = []
    def source(path):
        rows.extend([f'  - resource: "https://insightarr.example.org/api/v1/{path}"',
                     "    headers:", "      Authorization: !secret insightarr_authorization",
                     "    scan_interval: 30", "    timeout: 10", "    verify_ssl: true", "    sensor:"])
    def section(title):
        cards.append({"type":"entities","title":title,"show_header_toggle":False,"entities":[]})
    icons = {"online":"lan-connect","enabled":"server-network","queue":"tray-full","queue_partial":"tray-alert",
             "alerts":"bell-outline","incidents":"alert-circle-outline","rss":"rss","freshness":"clock-check-outline",
             "unacknowledged":"bell-alert-outline","healthy":"heart-pulse","health":"heart-pulse",
             "connection":"lan-connect","playing":"play-circle","download":"download","upload":"upload",
             "alert_type":"alert-outline","acknowledged":"check-circle-outline","result":"list-status","duration":"timer-outline"}
    def add(label, key, field, sid=None, match="id", unit=None, timestamp=False):
        slug = f"insightarr_{sid}_{key}" if sid else "insightarr_"+key
        prefix = ""
        if key in ("alert_type","acknowledged"):
            prefix = "{% set obj = value_json.get('items', []) | first | default({}) %} "
        elif sid:
            prefix = ("{% set obj = (value_json.get('items', []) | selectattr('"+match+
                      "', 'eq', "+str(sid)+") | list | first | default({})) %} ")
        obj = "obj" if prefix else "value_json"
        avail = prefix+"{{ '"+field+"' in "+obj+" }}"
        if key in ("alert_type","acknowledged"):
            avail = "{{ 'items' in value_json }}"
        value = obj+".get('"+field+"')"
        if timestamp:
            value = "as_datetime("+value+").isoformat() if "+value+" is number else none"
        template = prefix+"{{ "+value+" }}"
        rows.extend(["      - name: "+json.dumps(slug.replace("_"," ").title()),
                     "        unique_id: yaml_"+slug,
                     "        availability: >-", "          "+avail,
                     "        value_template: >-", "          "+template])
        if unit:
            rows.append("        unit_of_measurement: "+json.dumps(unit))
        if timestamp:
            rows.append("        device_class: timestamp")
        item = {"entity":"sensor."+slug,"name":label}
        if key in icons:
            item["icon"]="mdi:"+icons[key]
        cards[-1]["entities"].append(item)

    section("Insightarr")
    source("status")
    for title,key,field in [
        ("Online","online","online"),("Enabled","enabled","enabled"),("Queue","queue","queue"),
        ("Incomplete queue","queue_partial","queuePartial"),("Active alerts","alerts","alerts"),
        ("Open incidents","incidents","openIncidents"),("RSS","rss","rss"),
        ("Data","freshness","freshness"),("Last observation","observed","updatedAt")]:
        add(title,key,field,timestamp=key=="observed")
    source("alerts?limit=1")
    add("Unacknowledged","unacknowledged","unacknowledged")
    section("Latest open alert")
    add("Type","alert_type","type")
    add("Acknowledged","acknowledged","acknowledged")
    if extended:
        section("System")
        source("health")
        add("Workers healthy","healthy","healthy")
    for sid,kind in devices:
        section(f"{kind} {sid}")
        source(f"services?service={sid}")
        add("Connection","connection","state",sid)
        if kind in MANAGERS:
            add("Health","health","health",sid)
            add("Queue","queue","queue",sid)
        if extended and kind=="qBittorrent":
            add("Download","download","downloadBps",sid,unit="B/s")
            add("Upload","upload","uploadBps",sid,unit="B/s")
        if extended and kind=="Jellyfin":
            add("Playing","playing","playing",sid)
    if extended and any(kind in MANAGERS for _,kind in devices):
        source("scheduling/status")
        for sid,kind in devices:
            if kind not in MANAGERS:
                continue
            section(f"{kind} {sid} · RSS")
            for title,key,field in [
                ("Mode","rss_mode","mode"),("Timer","timer","timer"),("Next start","next","nextPlanned"),
                ("Simulation","simulation","nextSimulated"),("Last result","result","lastResult"),
                ("Duration","duration","lastDurationSeconds"),("Fallback due","fallback","nativeFallbackDue")]:
                add(title,key,field,sid,"service",unit="s" if key=="duration" else None,
                    timestamp=key in ("next","simulation","fallback"))
    view = {"title":"Insightarr","path":"insightarr","type":"sections","max_columns":3,
            "sections":[{"type":"grid","cards":[card]} for card in cards]}
    for sid,kind in devices:
        if extended and kind=="qBittorrent":
            view["sections"].append({"type":"grid","cards":[{
                "type":"history-graph","title":f"Transfer history · {sid} (8 h)","hours_to_show":8,
                "entities":[{"entity":f"sensor.insightarr_{sid}_{key}","name":key.title()}
                            for key in ("download","upload")]}]})
    return "\n".join(rows)+"\n", json.dumps({"views":[view]},indent=2)+"\n"


if __name__=="__main__":
    parser=argparse.ArgumentParser(
        description="Generate dashboard.yaml and the alternative REST package insightarr.yaml in an empty directory.",
        epilog="Use only dashboard.yaml with the integration. History graphs need Recorder samples. "
               "The current speed alone does not establish a recorded value.",
    )
    parser.add_argument("devices",nargs="+",help="ID:Kind, for example 1:Sonarr 2:Sonarr")
    parser.add_argument("--basic",action="store_true",help="Use the Home Assistant preset. Omit live, worker health and scheduling readings.")
    args=parser.parse_args()
    devices=[]
    for raw in args.devices:
        sid,_,kind=raw.partition(":")
        if not sid.isdecimal() or int(sid)<=0 or kind not in KINDS or any(int(sid)==n for n,_ in devices):
            parser.error("Use a unique positive ID and supported service type for each device.")
        devices.append((int(sid),kind))
    config,dashboard=generate(devices, not args.basic)
    for name,body in [("insightarr.yaml",config),("dashboard.yaml",dashboard)]:
        with Path(name).open("x",encoding="utf-8") as file:
            file.write(body)
