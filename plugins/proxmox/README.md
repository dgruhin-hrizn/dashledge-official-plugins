# Proxmox

Your Proxmox VE cluster at a glance on the Edge: how many VMs are running, the cluster's CPU and memory with a ten-minute trend, and every node's health. It only reads; it never starts, stops or changes anything.

This plugin replaces the Proxmox widget that used to be built into Dashledge. When Dashledge retires its built-in copy, your Proxmox sections and saved connection move to this plugin as soon as you install it from the Plugin Directory.

## What it shows

- **Running VMs:** the count, with how many VMs the cluster has (templates left out) and how many containers run.
- **Cluster load:** CPU and memory over the last ten minutes. A gap where the cluster didn't answer stays a gap.
- **Utilization:** the cluster's CPU, weighted by each online node's cores, and its memory, as ring gauges.
- **Nodes:** one card per node with its CPU, memory, running VMs and uptime, up to four a page, plus how many are online and whether the cluster has quorum.
- **Running VMs list:** each running VM's CPU and memory, by name. In a narrow section it opens from the Running VMs card.

The view changes with the section's size:
- **The full Edge and wide sections** show everything.
- **A column** stacks the dials over the node cards, and opens the VM list as a sheet.
- **A short band** keeps the VM count, the dials, nodes online and quorum.
- **The smallest sections** show only the CPU and memory dials.

The header says **Live**, **Stale** (no new reading for 20 seconds, so it shows the last one) or **Offline**. When the token, its permission or the address is wrong, the notice says which and offers **Check connection**; otherwise it offers **Retry**.

The design is the one Dashledge's built-in Proxmox widget had: Proxmox's logo in the header, warm dark cards with gradient surfaces, a cream card for the VM count, and Proxmox's orange for CPU, with a wash under the CPU trend. Dashledge's highlight colour, General's or the placement's own, replaces the orange when you set one, and tints the gradients and the wash. Dashledge's text colour is the ink. The trend panel, the node cards and the wash sit behind parts that move every frame (the trend's highlight, a busy node's beacon), so their gradients are painted once into pictures in your colours, and the moving parts never repaint a gradient.

### What the built-in widget had that this doesn't

The built-in widget could show GPU load for VMs you mapped to an SSH address. A plugin can't open SSH connections, so this one doesn't, and those mappings aren't carried over. To see a GPU's load, install [Dashledge Host Helper](https://github.com/dgruhin-hrizn/dashledge-helper) on the machine with the GPU and pair it with the System or ComfyUI plugin.

## Connecting

1. Copy the address you open Proxmox VE at, such as `https://pve.local:8006`. Any node of the cluster works.
2. In Proxmox, open **Datacenter → Permissions → API Tokens** and choose **Add**. Pick a user such as `root@pam`, enter the token ID `dashledge`, and copy the secret it shows once.
3. Under **Datacenter → Permissions**, choose **Add → API Token Permission**. Set the path to `/`, pick the token, and give it the **PVEAuditor** role.
4. Enter the token as `user@realm!tokenid=secret`, such as `root@pam!dashledge=…`.
5. Proxmox signs its own certificate unless you replaced it. Paste its CA under **CA certificate**: it's `/etc/pve/pve-root-ca.pem` on any node.

An address with a path, such as one behind a reverse proxy at `https://proxy.local/pve`, keeps that path.

## Settings

None. Every placement shows the cluster its connection points at.

## Grants

| Grant | Why |
| --- | --- |
| A connection, with an API token sent as `Authorization: PVEAPIToken=…` | To read the Proxmox VE API. Dashledge adds the token; the widget never sees it. |
| `ui` | Dashledge's kit, for its buttons and theme. |
| Connector | Joins two read-only routes into one summary and keeps a ten-minute trend that survives a restart. It reaches only the connection: no other host. |

The connector makes these requests, all `GET`:

| Route | For | How often |
| --- | --- | --- |
| `api2/json/cluster/resources` | Nodes, VMs and containers, with their CPU, memory and uptime | every 5 s; after a failure 5 s, 15 s, 30 s, then up to 2 min |
| `api2/json/cluster/status` | The cluster's name and quorum | every 30 s |

## Tests

`tests/proxmox.test.mjs` runs the connector against replies recorded from a two-node Proxmox VE 9 cluster by `scripts/record-proxmox.sh`, which replaces node, guest, storage and cluster names with placeholders.

Proxmox and Proxmox VE are trademarks of Proxmox Server Solutions GmbH. This plugin is not made by or affiliated with Proxmox Server Solutions. Its icon (`icon.svg`) and the header mark are the Proxmox logo from [Simple Icons](https://simpleicons.org), under CC0 (`view/Simple-Icons-LICENSE.md`).

## Changes

- **1.0.2:** The built-in widget's look is back: Proxmox's logo in the header and the Plugin Directory, and the gradients on the trend panel, under the CPU trend and on the node cards, now in your highlight colour. A short, tall placement hides the trend again, as the built-in widget did: a stray comment had switched that rule off.
- **1.0.1:** The trend's moving highlight no longer paints a black block in Chromium-based views (Dashledge on Windows). A Stale or error notice sits on one line with its button and no longer cuts off the top row; in the short layouts it takes the place of the nodes-online line. Its text always ends a sentence before "Showing the last reading".
- **1.0.0:** First release. It replaces the Proxmox widget built into Dashledge, with the same design, and reads the cluster through a connector. GPU load over SSH is dropped; Host Helper reports it instead.
