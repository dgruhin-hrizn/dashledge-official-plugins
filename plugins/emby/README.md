# Emby

Who's watching on your [Emby Server](https://emby.media/) right now and how each stream reaches its player, with posters, beside what the server is doing, the week's most watched and what was recently added. It connects to one Emby Server with an API key, which stays in Dashledge. It only reads: it never stops a stream or changes the server.

## What it shows

It keeps the design of the Emby widget that shipped built into Dashledge: Dashledge's own layout in Emby's greens, dark whatever Dashledge's theme is, with the built-in widget's green diamond and **emby** wordmark in the header and its gradients: the green glow at the top of the page, the shaded cards, playback bars, rail and ranking, and the ticker's faded edges. The gradients behind anything that moves every frame (the breathing status dot, the scrolling ticker, the gliding cards and the ranking's entrance) are painted once into pictures, so nothing that moves ever repaints a gradient.

- **Header:** the green diamond and **emby**, **Now playing**, how many streams play, the server's name, version and **Restart pending** when Emby wants one, and the status: **Live**, **Last reading** when readings stop coming, or the failing section and why, with **Retry**.
- **The poster wall:** a card per playing or paused session, over the item's backdrop: the poster (the series' for an episode), **Playing** or **Paused**, the title and episode, who is watching on which app and device, and the time over a green progress bar. Up to three cards share the full Edge; more glide past one at a time every 5 seconds, or with the arrows.
- **Playback details:** tap a card for the item's ratings, genres and overview, and how it streams: the device and app version, the container and bitrate with Emby's method (Direct play, Direct stream, Remux or Transcode), and the video and audio tracks with whether each is copied or transcoded. It returns to the wall after 15 seconds untouched, or with **All posters**.
- **The rail:** the estimated bitrate of everything playing, with a five-minute trend, and how many sessions direct play, transcode or are paused; the running scheduled task and its progress, else what is transcoding, else Emby's latest activity entry; the week's most watched, a title at a time (tap for the next); and **Update** when Emby has one, which opens its release notes. Links in the notes read as plain text, since the widget opens no pages.
- **Nobody watching:** the newest arrival fills the wall over its backdrop.
- **Footer:** who connected in the last 15 minutes without playing, a ticker of the newest movies and series, and the library's totals.
- **Layout:** the full Edge and wide placements show the wall beside the rail. A column shows one card at a time with arrows. A short band shows the title and progress only, and the smallest placements leave out the header and arrows; cards still advance on their own and swipe.
- **States:** connecting; no server chosen (with **Choose a server**); Emby refused the key (with **Check connection** and **Retry**); an address that answers but not as Emby; Emby unreachable (with **Retry**); and, once there is data, a failed read keeps the last reading on screen with the reason and **Retry** in the header.

**The week's most watched** comes from the Playback Reporting plugin when the server has it, ranked by time watched over the last 7 days. Without it, the widget asks each user's recently played movies and episodes and ranks titles by how many people watched them this week.

## Settings (per placement)

- **Show who's watching:** on by default, as the built-in widget always showed. Turn it off to keep Emby user names, their pictures and the activity log (whose entries name users) off a shared screen; each session is then named by its device.

## Connecting

The connection form walks you through it, with a link to Emby's guide. Needs **Dashledge 0.44.0 or later**.

Add a connection with your **Server URL**, the address you open Emby at with its port and Emby's `/emby/` path, such as `http://media.local:8096/emby/`, and an **API key**: in Emby's dashboard, open **Advanced → API Keys**, choose **New API Key**, name it Dashledge and copy the key. **Test** reads `Sessions`. The widget names the server with the name you gave the connection, else Emby's own server name.

## Moving from the bundled widget

The Emby widget built into Dashledge becomes this plugin. Installing it from the Plugin Directory moves your Emby placements and your saved Emby connection to it. The built-in widget had no placement settings, so there are none to carry over: the connection's address and API key are all it needs, and the new **Show who's watching** setting starts on, so moved placements look as they did. What changed:

- The data comes from a connector Dashledge runs, not a collector on this Mac. Artwork comes through Dashledge's image cache instead of files on disk.
- Links in release notes read as plain text.

## What it may do

| Grant | Why |
|---|---|
| A connection (`emby-token`: the `X-Emby-Token` header) | Reads your Emby Server. Dashledge adds the key to requests for that address only, so the plugin never sees it. |
| Connector | Reads Emby, all read-only: `Sessions` every 6 seconds; `Items?Ids=…` for the overview, genres and ratings of what plays (each kept an hour); the 8 newest movies and series (`Items?…SortBy=DateCreated`) and `Items/Counts` every 10 minutes; `System/Info` every 2 minutes, and `System/ReleaseNotes/Versions` while an update is offered; `ScheduledTasks` every 30 seconds; `System/ActivityLog/Entries?Limit=1` every minute; and every 15 minutes the week's most watched, from Playback Reporting's query route (`user_usage_stats/submit_custom_query`, a POST of a read-only query), else `Users` and each user's recently played items. It keeps client IP addresses, file paths and device IDs out of what the view gets. |
| Connector host `https://api.github.com` | Emby's public release list (`MediaBrowser/Emby.Releases`), read only when Emby offers an update and has no notes of its own for it. It never gets your key or anything about your server beyond the version numbers in the request path. |
| Command `refresh` | **Retry**: reads everything again now. |
| `images` for `Items/*/Images/Primary`, `Items/*/Images/Backdrop/0` and `Users/*/Images/Primary` | Posters, backdrops and user pictures, from your Emby Server. |
| `settings` | **Show who's watching**, per placement; **Choose a server** and **Check connection** open the placement's settings. |
| `ui` | Dashledge's kit: its scale, buttons and state styles. |

One connector serves every placement on a connection. The last reading (without release notes) is stored, up to 128 KiB, so a restart shows it at once, marked as the last reading until Emby answers.

The icon is Emby's logo from [Simple Icons](https://simpleicons.org), under CC0 (`Simple-Icons-LICENSE.md`), as the built-in widget used it; the header's diamond is drawn in CSS. This plugin is not made by or affiliated with Emby LLC. Release notes are rendered with [marked](https://github.com/markedjs/marked) (MIT, `view/marked.LICENSE.txt`).

## Changes

- **1.0.1:** The built-in widget's look is back: Emby's logo as the icon, the green diamond and **emby** wordmark in the header, the page's green glow, the gradients on the cards, playback bars, rail and ranking, and the ticker's faded edges. The ones behind anything that moves are painted once into pictures, so the view stays smooth.
- **1.0.0:** First release, replacing the Emby widget built into Dashledge, with its design: the poster wall of who's watching with stream details, the bitrate trend, running tasks, the week's most watched, update release notes, and the recently added ticker. Reads Emby through a connector instead of a collector. Adds **Show who's watching**, on by default. Needs Dashledge 0.44.0.
