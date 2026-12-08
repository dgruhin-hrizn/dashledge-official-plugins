# oMLX

What your [oMLX](https://github.com/jundot/omlx) servers are doing, live on the Edge: decode speed, the models in memory and when they unload, unified memory, session totals and a week of usage, with **Load** and **Unload** for each model. Pair [Dashledge Host Helper](https://github.com/dgruhin-hrizn/dashledge-helper) on a server's Mac and the header also names its chip, CPU and GPU cores, memory and GPU load.

oMLX is an inference server for Apple silicon. This plugin is not made by or affiliated with oMLX or its authors.

## What it shows

Three views, chosen at the top:

- **Overview:** the live decode speed in tokens per second, with two minutes of it as a chart, where each request started, and prompt-processing (prefill) speed under it. Beside it, unified memory split by resident model, the session's average decode and prefill speeds, requests and prompt-cache hit rate, and the resident models: what each is doing, its size, and a ring counting down to its idle unload (or a pin when it never unloads).
- **Models:** every model on the server, filterable by loaded and unloaded, with its type, size and context length. Tap an unloaded model to preview where it would land in memory, and whether it fits now. **Load** and **Unload** act on the server; Unload asks first, since oMLX may stop active requests.
- **Usage:** session tokens split into prompt and output, the prompt-cache hit rate, an hour-by-hour heatmap of tokens over the last 7 days in the server's own time, and each model's average decode speed over that week.

The server's name in the header opens its address, oMLX version, uptime and status, and, with several servers, the list to switch between them. The status reads **Generating**, **Prefill**, **Loading model**, **Idle**, **Stale** (the last reading, kept while the server doesn't answer or Dashledge restarts) or **Offline**, with **Retry**. When oMLX refuses the key, the notice says to check it in the connection.

The layout follows the section: the full Edge shows everything; compact, narrow, short and strip sections drop the machine line, the notices and the secondary panels before they shrink a reading, and show resident models as a row of type glyphs with their sizes. The smallest short section keeps the live decode reading and one column of models, and moves **Retry** into the panel.

The look is the bundled oMLX widget's, with oMLX's own logo and its gradient surfaces, in Dashledge's text and highlight colours (General's, or the placement's own). One hue per model type (language, vision, embedding, speech, reranker) keeps the memory bar, legend and cards in agreement. The gradients behind the live decode reading are painted once into a picture in those colours, so the moving reading never repaints a gradient.

The oMLX logo (`icon.svg`, `view/omlx-icon.svg`) comes from [oMLX](https://github.com/jundot/omlx) under the Apache License 2.0, in `view/omlx-icon.LICENSE`.

## Connecting

Add one connection per oMLX server. Every placement shows the connection it was given first, then the plugin’s other saved connections, up to 20 in all, oMLX servers and helpers together; the server’s name in the header switches between servers.

**oMLX server**
1. Enter the address oMLX serves on: usually `http://localhost:8000` when Dashledge runs on the same Mac, otherwise that Mac's address, such as `http://192.168.1.20:8000`.
2. Enter oMLX's main API key, the one set with `omlx serve --api-key` or under Security in oMLX's settings. Live activity and Load and Unload need it; leave it blank only when authentication is off. **Test** reads `api/status`.

**Dashledge Host Helper** (optional, one per Mac)
1. Install Host Helper on the Mac that runs oMLX from its [releases](https://github.com/dgruhin-hrizn/dashledge-helper/releases).
2. On that Mac, run `sudo dashledge-helper pair --name "Dashledge"`, and paste the `dlh1.` line it prints under **Pairing code**. It fills in the address, token and CA certificate. **Test** reads `v1/system`.

A helper belongs to the oMLX server on the same Mac. The plugin pairs them by the host in both addresses; else by the helper's host name (`studio.local` matches a helper on a Mac named Studio); else, for an oMLX server at `localhost`, by the one helper no other server took. With two or more helpers left over, a `localhost` server gets none rather than a guess: give its connection the Mac's address instead. With no helper, the machine line is simply left out. Host Helper 0.1.0 doesn’t report the GPU yet: with it, the line names the chip, CPU cores and memory, and adds GPU cores and load once the helper is updated.

## Settings

None of its own. With only a helper saved, a placement says to add an oMLX server connection.

## Grants

| Grant | Why |
| --- | --- |
| Connections of two types, each with a token sent as `Authorization: Bearer …` | oMLX's main API key, and Host Helper's token. Dashledge adds them, and checks the helper's certificate; the widget never sees either. |
| `ui` | Dashledge's kit, for its theme and states. |
| Connector, with commands `refresh`, `load` and `unload` | Polls each server, keeps two minutes of history in the view and the last reading across a restart (up to 1 MiB), and loads and unloads models. `load` and `unload` run only right after a tap in the widget. It reaches only the connections: no other host. |

The connector makes these requests:

| Connection | Route | For | How often |
| --- | --- | --- | --- |
| oMLX | `GET api/status` | Version, uptime, session totals, memory in use and its ceiling | every second; after a failure 1 s, 5 s, 15 s, 30 s, then every minute |
| oMLX | `GET v1/models/status` | Every model, its type, size, context and whether it's loaded | every second |
| oMLX | `GET admin/api/activity` | What each loaded model is doing: generations, prefills, queue, idle timers, memory pressure | every second |
| oMLX | `GET admin/api/usage?range=7d` | The 7-day heatmap and per-model speeds | every minute |
| oMLX | `POST admin/api/models/<id>/load`, `…/unload` | **Load** and **Unload** | only when you tap them; waits up to 10 minutes for a large model |
| Helper | `GET v1/health` | The helper's API version, which must be 1 | at start, and after a failure |
| Helper | `GET v1/system` | Host name, model, chip, CPU cores, memory | every minute |
| Helper | `GET v1/gpu` | GPU cores and load | every 2 s, only while an oMLX server uses this helper; once a minute from a helper that doesn’t serve it yet |

## Moving from the bundled widget

Dashledge's bundled oMLX widget (`omlx`) did the same with a collector on this Mac, which read the Mac's chip from `system_profiler` and so only described a server at `localhost`. This plugin runs in Dashledge's sandbox instead, and reads any server's Mac through Host Helper.

When you install it from the Plugin Directory, Dashledge moves your oMLX placements and saved oMLX connections to it, keys and all; a connection saved by the bundled widget has no type and counts as an oMLX server. To see the chip and GPU again, pair Host Helper on the Mac as above. Nothing else changes: the views, sizes and controls are the bundled widget's.

## Tests

`tests/omlx.test.mjs` runs the connector against replies recorded by `scripts/record-omlx.sh` from oMLX 0.8.5 on a Mac, once idle with one model loaded and once mid-generation, and from Host Helper on the same Mac, built from its main branch, which adds `v1/gpu` to the released 0.1.0. The script replaces request IDs, home folders and host names, and refuses to write a reply that echoes the key or token.

## Changes

- **1.0.1:** The bundled widget's look is back: oMLX's logo in the header and the Plugin Directory, and the gradients on the page, the live decode card, the panels and the model cards, now in your text and highlight colours.
- **1.0.0:** First release, ported from Dashledge's bundled oMLX widget 1.5.0. Live decode, models with Load and Unload, memory and 7-day usage for up to 20 oMLX servers, with the Mac's chip, cores and GPU load from Dashledge Host Helper.
