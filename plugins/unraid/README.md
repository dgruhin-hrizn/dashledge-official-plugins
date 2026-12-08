# Unraid

Your Unraid server on the Edge: the array's free space and every slot's health, disk alerts, the running containers by CPU, and CPU, memory, disk I/O and network trends. It reads through the Unraid Management Agent and never changes anything.

## Moving from the bundled widget

This plugin replaces the Unraid widget that used to be built into Dashledge. It reads the same agent, at the same address, with the same optional token. When Dashledge retires its built-in copy, your Unraid sections and saved connection move to this plugin as soon as you install it from the Plugin Directory. There's nothing to set up again. The built-in widget had no placement settings, so none move.

Two things differ:

- **Container icons.** The built-in widget fetched each container's own icon from Unraid's web interface, or from its Community Applications template on GitHub. A plugin reaches only the connection, which is the agent on port 8043, so it can't load those. Containers show a bundled icon from Simple Icons when their name or image matches one (Audiobookshelf, Emby, MQTT, Nextcloud, nginx, Nginx Proxy Manager, PostgreSQL, Proxmox, Radarr, Redis, Sonarr), else a Docker mark.
- **After a restart** the last readings and the short trends come back, marked **Last reading** until the agent answers. The 30-minute disk I/O trend keeps its totals but only the newest per-disk rates.

## What it shows

- **Storage array:** free space, how full the array is, its state, and a bay per array slot: parity, data, asleep, missing and faulted slots each look different. **Inspect** lists every disk by group (array data, array parity, pools, other devices) with its device, model, SMART result, free space, temperature and read and write rates.
- **Performance:** CPU (with its temperature), memory and network over the last 5 minutes, and array and pool I/O over the last 30. Tap a chart to make it the large one.
- **Disk health:** the first disk with a SMART failure, SMART errors or a bad status, or **No alerts**. Tap it for every disk that needs attention.
- **Docker:** the running containers, busiest first, with CPU and memory, as many as fit whole above the footer. Tap **Docker** for each container's CPU and memory trend; unhealthy containers come first.

The view changes with the section's size:

- **The full Edge and wide sections** show the storage shelf, every chart, disk health and the container list.
- **A column** stacks capacity and parity, disk health and the container count, and the selected chart.
- **A short band** shows capacity beside disk health.
- **The smallest sections** show only capacity and disk health.

The header says **Live**, **Partial** (some reads are failing), **Last reading** (no new reading for 30 seconds) or **Offline**. When a read fails, the line at the bottom says which and why. It offers **Check connection** when the agent refused the token, otherwise **Retry**.

The design is the one Dashledge's built-in Unraid widget had: graphite panels, a copper capacity readout and mint and orange traces. It is dark only. Dashledge's highlight colour, General's or the placement's own, replaces the orange, and a dark theme's text colour the ink.

## Connecting

1. In Unraid, open **Apps**, search for **Unraid Management Agent** and install it.
2. Enter its API address: your server on port 8043, ending in `/api/v1/`, such as `http://tower.local:8043/api/v1/`.
3. If you generated an API token under **Settings → Utilities → Unraid Management Agent**, paste it as the API token. Without one, leave it empty: the agent answers without a token unless you set one.

**Test** reads `system` and `array`.

### Why not Unraid's own API

Unraid 7 has its own GraphQL API, but this plugin keeps the Management Agent:

- Only the agent reports network rates, per-disk read and write counters and each container's CPU and memory, which the charts and the container list need.
- Existing Unraid connections point at the agent. Moving to Unraid's API would need a new address and an API key, and every moved section would stop until you entered them.
- Unraid's API answers at the server's web address, which on many servers redirects to an `myunraid.net` https address. Plugins don't follow redirects, so you'd have to find and enter that address.

## Settings

None. Every placement shows the server its connection points at.

## Grants

| Grant | Why |
| --- | --- |
| A connection to the agent's API, with its optional token sent as `Authorization: Bearer …` | To read the server. Dashledge adds the token; the plugin never sees it. |
| `ui` | Dashledge's kit, for its buttons and theme. |
| Connector | Keeps the trends (CPU, memory and network for 5 minutes, disk I/O for 30, each container for 5), works out disk I/O from the agent's counters, and keeps the last readings for a restart, in up to 256 KiB of storage. It reaches only the connection: no other host. |

The connector makes these requests, all `GET`, relative to the agent's API address:

| Route | For | How often |
| --- | --- | --- |
| `system` | Hostname, Unraid version, CPU, memory, CPU temperature, uptime | every 10 s |
| `array` | State, capacity, parity and parity check | every 15 s |
| `network` | Receive and send rates of the interface with the server's address, else `br0` | every 6 s |
| `disks` | Each disk's role, status, SMART result, temperature, spin state, space and I/O counters | every 12 s |
| `docker` | Running containers with their CPU and memory | every 20 s |

After a failure a read tries again at its own interval (at most 30 s) three times, then every minute, then every two minutes. **Retry** reads everything at once.

## Tests

`tests/unraid.test.mjs` runs the connector against replies recorded from an Unraid 7.4 server's Management Agent by `scripts/record-unraid.sh`. It renames the server, replaces addresses with TEST-NET ones and drops serial numbers, MACs, network IDs, ports and volume paths.

## Credits

Container icons and the Unraid logo (`icon.svg`, `view/unraid.svg`) are from [Simple Icons](https://simpleicons.org), under CC0 (`view/icons/Simple-Icons-LICENSE.md`).

Unraid is a trademark of Lime Technology, Inc. This plugin is not made by or affiliated with Lime Technology or the Unraid Management Agent's authors.

## Changes

- **1.0.2:** Unraid's own logo is back in the header and the Plugin Directory, as in the bundled widget.
- **1.0.1:** The Docker list shows only the rows that fit whole. At the full Edge its last row no longer runs under the **Highest CPU usage** line; tap **Docker** for every container.
- **1.0.0:** First release. It replaces the Unraid widget built into Dashledge, with the same design, and reads the Unraid Management Agent through a connector instead of a collector. Container icons come from a bundled set, not the server.
