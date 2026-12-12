# Web page

A live web page in a tile on the Edge: a Grafana kiosk, Home Assistant, a router's or NAS's admin page, a status board. You tap, scroll, type and sign in by touch, as on a tablet. It needs Dashledge 0.43.0 or later, the first with the `webview` capability, on macOS or Windows. Proposed by [CelticWebSolutions](https://github.com/CelticWebSolutions) in [dashledge#271](https://github.com/dgruhin-hrizn/dashledge/issues/271).

## What it shows

- **The page**, drawn by Dashledge in a browser view of its own over the tile: macOS's WebKit or Windows's WebView2. It keeps its own cookies, so a sign-in stays signed in across restarts, and it shares nothing with your browser or with other widgets.
- **The bar** along the bottom, or down the right edge, unless you hide it: **Back**, **Forward**, **Home** (the address you set), **Reload**, the page's host, **Esc** for a kiosk or full-screen page, and **Keyboard** for the text field you last tapped. A **Swipes go to the page** chip shows while a double tap has handed swipes to the page.
- **Down the right edge**, if you choose it, the same buttons stand in a column beside the page, so a wide page keeps its full height. The host isn't shown there, and a button Dashledge turns down goes red for a moment.
- **Touch:** a tap clicks, and tapping a text field opens Dashledge's touch keyboard, labelled with the page's host. A vertical swipe scrolls the page. A horizontal swipe still turns Dashledge's page. Double-tap to hand swipes to the page itself, to pan a map or drag a chart, until your next single tap or 4 idle seconds.
- **States:** with no address yet, the tile asks you to choose one. In the preview and in Settings, which can't show the page, it shows the address's host. While a sheet or the page picker is open, the page steps aside and comes back when it closes.

## Settings (per placement)

- **Address:** the page to show. `http://` or `https://`; a bare host such as `grafana.lan:3000` gets `https://`. A user name or password in the address is refused; sign in on the page instead. The widget's own code never sees the address, only its host.
- **Zoom (%):** 50–200, 100 by default. Larger makes a dense dashboard readable at desk distance.
- **Reload:** never, or every 1, 5, 15 or 60 minutes, for a page that doesn't refresh itself. Never by default.
- **Page controls:** the bar along the bottom, the same buttons down the right edge, or hidden so the page fills the tile. The bar by default.

## Where it works

| System | Web pages |
|---|---|
| macOS | Yes, with WebKit. |
| Windows | Yes, with WebView2. Taps go to the page directly, so a horizontal swipe over the page scrolls it rather than turning Dashledge's page. |
| Linux | No. Dashledge can't lay a web view over the Edge there yet, so the plugin isn't offered. |

Passkeys, file uploads and the native menu of a drop-down list don't open. A site that refuses to be shown in an app may also refuse here.

## What it may do

| Grant | Why |
|---|---|
| `webview` | Shows the page you set in **Address**, in Dashledge's own browser view over the tile. The page can't reach Dashledge or this widget, and the widget can't read or script the page. Dashledge refuses downloads and pages on its own addresses. |
| `settings` | Each placement keeps its address, zoom, reload and bar. The widget reads the last three; the address stays with Dashledge. |
| `ui` | Dashledge's type and button styles for the bar and the notes. |

It has no connection and no connector, and reaches no host itself.

## Changes

- **1.1.0:** a third choice for **Page controls**: the bar's buttons in a column down the right edge, so a wide page keeps its full height.
- **1.0.1:** the bar says what each button did, and why when one can't: the keyboard needs a text field tapped in the page first, and a reload waits a moment after the last one.
- **1.0.0:** first release. A web page you choose, by touch on the Edge, with zoom, timed reload and a bar for Back, Forward, Home, Reload, Esc and the keyboard.
