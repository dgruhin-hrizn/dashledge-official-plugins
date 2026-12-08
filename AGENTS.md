# Dashledge first-party plugins

Everything in this repository is a **first-party** Dashledge plugin: Dashledge's own, shown in the Marketplace as **by Dashledge** with a Dashledge badge. Every plugin the Dashledge project builds lives here, under `plugins/<name>/`, and meets the spec below. Third-party plugins live in their authors' own repositories and reach the Marketplace through the registry's review. They never come here.

The Dashledge repository's `AGENTS.md` (section *First-party and third-party plugins*) explains how the two differ in the app. Its *Widget design principles* and *Widget settings* sections apply to every plugin here in full. Build with its [author guide](https://github.com/dgruhin-hrizn/dashledge/blob/main/widgets/README.md) and [package architecture](https://github.com/dgruhin-hrizn/dashledge/blob/main/docs/widget-packages.md).

## Commands

- `DASHLEDGE_PACKAGE=<path to dashledge-package> bash scripts/check.sh`: the spec checks, packing and every test. CI runs it on every pull request and push. The README shows how to build `dashledge-package`.
- `bash scripts/check-scope.sh`: fails a branch that changes more than one plugin, or a plugin and shared files together. CI runs it on every pull request.
- `node --test tests/*.test.mjs`: the tests alone.
- To try a plugin in Dashledge, use Widget Studio's **Load unpacked package** on `plugins/<name>/`.

## The first-party spec

`scripts/check.sh` enforces the items marked **(CI)**. Reviewers check the rest before merging.

### Identity and shipping

- **(CI)** The ID is `plugin.dashledge.<folder>`. The folder name is lowercase words joined by hyphens, and is never renamed after a release.
- **(CI)** `version` is semver. Raise it for any change to what ships. A released version's package never changes.
- **(CI)** Release with a tag `<folder>-v<version>` on a commit already merged to `main`. The release workflow reruns every check and test, then packs it with `dashledge-package pack` and creates the GitHub release. Never upload a ZIP by hand, and never Submit from Widget Studio.
- List it in [dashledge-plugins](https://github.com/dgruhin-hrizn/dashledge-plugins) with the listing from the release notes, in a maintainer's pull request.

### Manifest

- **(CI)** `description`, `category`, an SVG `icon`, `"license": "MIT"`, and `homepage` set to `https://github.com/dgruhin-hrizn/dashledge-official-plugins/tree/main/plugins/<folder>`.
- **(CI)** `description` is at most 140 characters. The release copies it into the Marketplace listing's `summary`, which the registry refuses past 140. CI checks every version not yet released, and the release workflow refuses a tag whose description is longer.
- **(CI)** `minAppVersion` is at least `0.9.0`. Raise it to the first Dashledge release with every platform piece the plugin uses.
- **(CI)** A plugin with `sources` writes its connection form in `sources.setup`, with `minAppVersion` at least `0.10.0`:
  - an `intro`: what connecting gives the user;
  - `steps` for every connection type: where to find the address and the credential, in the product's own words for its menus;
  - its field labels in `setup`, never the older `addressLabel`, `addressPlaceholder`, `credentialLabel` or `usernameLabel`.

  Reviewers also check:
  - a `link` to the product's own guide when one exists;
  - `"optional": true` only for a credential the server really works without;
  - each step against the product's current release.
- Use an existing category where one fits: Music & media, Productivity, Clocks, Finance, Servers & storage, AI & development.
- Declare only what the plugin uses. Every host, image route, stream, command and permission is a grant the user approves, and an update that adds one waits for their approval.

### The look

- **(CI)** `permissions` includes `"ui"`, and `view` sets `"theme": true` and `"viewport": "native"`.
- A plugin takes one of two looks:
  - **Brand-led**, for a plugin about a service people know by its own interface, such as Plex, UniFi, Pi-hole, Tailscale or Vercel. It reads as that service at a glance on the Edge.
  - **The Dashledge kit**, for everything else, such as a plugin with no product interface of its own or a reading that spans several services.
- Whichever look it takes, a plugin keeps Dashledge's sizing and behaviour:
  - Size with `--dl-*` tokens and `calc(… * var(--dl-scale))`, so a placement keeps its physical size at the native viewport.
  - Lay out for the full Edge (2560 × 720) and a compact placement. Stack, or leave out whole secondary pieces, before shrinking the reading. Nothing is cut by its container's edge.
  - Hit areas are at least `var(--dl-tap)`. Label icon buttons, and show pressed and focus states.
  - Use tabular digits, or a fixed box per value, and reserve space for live values. Distinguish loading, empty, unavailable and stale.
  - No CSS gradient on or behind anything that changes every frame, and no canvas gradients or `shadowBlur` in a frame loop. A static gradient behind static content is fine. Where a gradient has to sit behind something that moves, paint it once into a picture with a canvas, lay it in as a CSS variable (`url(data:…)`), and paint it again only when its size or colours change. The oMLX view's backdrops (`plugins/omlx/view/view.js`) show how.
- **Use the product's own logo, credited.** Kit or brand-led, the plugin's `icon.svg` and its header mark may be the product's logo or wordmark. So may a maker's mark the view shows for what it reports, such as NVIDIA's on an NVIDIA GPU or Apple's on Apple silicon.
  - Take an openly licensed copy where one exists, such as [Simple Icons](https://simpleicons.org) (CC0), with its licence file beside it. Otherwise use the product's own published logo file.
  - The README credits each logo, names its owner as the trademark holder, and says the plugin is not made by or affiliated with them.
  - Give a mark a fallback where it might not draw: the maker's name for a character only one platform's fonts have, or for a picture that fails to load.
  - Keep it legible in light and dark mode. A white wordmark needs a dark copy for light mode.
  - Only logos. Don't copy the product's illustrations, screenshots, icons or other artwork: draw your own.

#### The Dashledge kit

- Build the view from the kit: `body.dl-surface`, `dl-panel`, `dl-caption`, `dl-reading` with `dl-unit`, `dl-list` with `dl-row`, `dl-button`, and `dl-loading`, `dl-empty` and `dl-error` for states.
- Take colour and size from the `--dl-*` tokens, never your own palette. Brand colours that identify a service or its data, such as a status or a product's mark, are the exception.

#### Brand-led

- **Take the product's real tokens.** Read colours, radii and type from the product's own source, CSS or published design system, never by eye. List each value and where it came from in a comment at the top of `view/style.css`.
- **Keep its identity, not its age.** Use what makes the product recognisable: its palette, status words and signature components, such as UniFi's device table or Plex's Now Playing card. Where the product's own interface is modern, follow it closely. Where it is dated, as Pi-hole's AdminLTE pages are, keep the identity and redesign the rest in a current design language: clear hierarchy, generous spacing, restrained surfaces and one strong reading.
- **Show only real data.** Show only what the plugin's data supplies. Leave a panel out rather than fill it with made-up numbers.
- **Draw your own artwork.** Apart from the product's logo (see The look), take no icons or illustrations from the product. Draw your own. An openly licensed icon set the product also uses, such as Font Awesome Free, is fine with its credit in the README.
- **Fonts:**
  - Bundle the product's typeface in `view/fonts/` only under the OFL or Apache 2.0, with its licence file beside it. Views have no network.
  - Subset it to what the view uses.
  - Otherwise use the closest open typeface.
- **Light and dark:**
  - Give it both modes when the product has both, each with its own tokens, so Dashledge's theme colours never leak in.
  - Add an **Appearance** placement setting, a `choice` with `auto` (Automatic, the default), `light` and `dark`. Automatic follows `state.theme.mode`.
  - A product with one mode only, such as Plex, stays in that mode, and the README says so.
- **Keep its own names.** Prefix the view's own custom properties, as in `--ph-text`, so they can't collide with what Dashledge sets on the root.
- **Credit the source.** The README credits the brand's colours, fonts and logo, and says the plugin is not made by or affiliated with the product's maker.

### Behaviour

- Get data declaratively (`data` and `actions`), or with a connector when it needs joins, sockets, state or long operations. Never a collector.
- Name servers with `Dashledge.displayName()`. Never hardcode a server, host or place.
- When one plugin serves several products, give each its own entry in `sources.types`, with its own auth and Test.
- A placement that needs a choice before it can work shows it: an empty state whose button calls `Dashledge.settings.open()`. Failures offer **Retry**, or the connection's fix.
- Credentials stay in Dashledge. Never ask for one in a setting, and never log a reply that could echo one.
- A connector that serves several placements keys its work by what they asked for, not by placement, and forgets what nobody has asked about for a while.

### Documentation and tests

- **(CI)** `plugins/<folder>/README.md` covers what it shows, its settings, and a table of every grant with why it's needed. It names each connector host. Keep a **Changes** list with an entry per version, `- **1.2.0:** what changed`. An entry may wrap onto indented lines. The release notes and the listing's `notes` take the whole entry, joined into one line, up to 1000 characters.
- **(CI)** `tests/<folder>.test.mjs` runs with `node --test`, with recorded server replies in `tests/<folder>/`. `tests/harness.mjs` runs a connector the way Dashledge does: only its declared hosts and connections, a clock the test moves, and storage that survives a restart.
  - Cover the main reply, every state the view distinguishes, a failure and its retry, and a restart.
  - Record replies from a real server, and strip anything personal from them first.
- Keep tests and samples out of `plugins/<folder>/`: `pack` ships every allowed file in the folder.
- Put a view's pure logic in its own script, such as `view/model.js`, so `loadViewScript` can test it.

### Before a release

- Load the folder unpacked in Dashledge and exercise it at the full Edge and in a compact placement. Try a long real name, an empty or missing choice, a failure, and a live refresh. A brand-led plugin is checked in both light and dark, and with each Appearance choice.
- The release workflow writes the notes: the Changes entry, plus the grants this version adds over the previous release, which existing users approve before it installs. Read them on the release before you list it.

## One plugin per branch

- **(CI)** A pull request changes one plugin and nothing else. A plugin's files are `plugins/<folder>/`, `tests/<folder>.test.mjs` (and `tests/<folder>-*.test.mjs`), `tests/<folder>/`, `scripts/<folder>/` and `scripts/record-<folder>.sh`.
- Everything else is shared: the harness, `scripts/check.sh`, the workflows, this file. Change shared files in their own pull request, merge it, then rebase the plugin branch on `main`.
- Cut every plugin branch, and its worktree, from the latest `origin/main`: `git fetch origin && git worktree add -b feat/<folder> ../dashledge-official-plugins-<folder> origin/main`. Never branch from another plugin's branch.
- Keep a plugin's helper scripts in `scripts/<folder>/`, not in `plugins/<folder>/`, which ships whole.
- After a plugin's pull request merges, remove its worktree and delete its branch.

## Adding a plugin

1. Create `plugins/<folder>/` with `widget.json`, `icon.svg`, `README.md` and the view, plus a connector if it needs one.
2. Record replies into `tests/<folder>/` and write `tests/<folder>.test.mjs` with the harness.
3. Run `scripts/check.sh`, open a pull request, and merge once CI and a review pass.
4. Tag and list it as above.

A plugin that replaces a bundled Dashledge widget also needs a Dashledge pull request. It retires the bundled package and carries over existing placements and saved connections.

The plugin keeps the bundled widget's look: its logos and marks, gradients, glows and layout. It changes only what this spec requires, such as taking colour from the `--dl-*` tokens, painting a gradient once where something moves over it, and meeting the tap and size rules. Compare the two side by side in the plugin gallery before the pull request, and list in it anything that changed on purpose.
