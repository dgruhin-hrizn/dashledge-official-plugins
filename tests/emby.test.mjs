import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {loadConnector, manifest, pluginDir, root, sample} from './harness.mjs';

// The replies in tests/emby/*.json are written from Emby's REST API documentation with
// invented titles, users and addresses, because no Emby server was at hand: see
// tests/emby/SOURCES.md. scripts/record-emby.sh records real ones into tests/emby/recorded/;
// the last test runs over them when they're there.
const ADDRESS = 'http://emby.test:8096/emby/';
const connections = [{address: ADDRESS, name: '', type: ''}];
const START = Date.UTC(2026, 10, 27, 19);
const GITHUB = 'https://api.github.com/repos/MediaBrowser/Emby.Releases/releases';
const USERS = {'0f1e2d3c4b5a69788796a5b4c3d2e1f0': 'user-items-avery.json', a1b2c3d4e5f60718293a4b5c6d7e8f90: 'user-items-jordan.json'};

const json = file => ({json: sample('emby', file)});
// Recorded replies by route. `overrides[name]` replaces one route's reply; a function is called.
const emby = (overrides = {}) => (url, init = {}) => {
  const pick = (name, reply) => {
    const o = overrides[name];
    return o === undefined ? reply : typeof o === 'function' ? o(url, init) : o;
  };
  if (url.startsWith(GITHUB)) return pick('github', json('github-latest.json'));
  const [route, search = ''] = url.slice(ADDRESS.length).split('?');
  if (route === 'Sessions') return pick('sessions', json('sessions.json'));
  if (route === 'Items' && search.startsWith('Ids=')) return pick('lookup', json('items-lookup.json'));
  if (route === 'Items') return pick('recent', json('recent.json'));
  if (route === 'System/Info') return pick('info', json('system-info.json'));
  if (route === 'System/ReleaseNotes/Versions') return pick('notes', json('release-notes.json'));
  if (route === 'ScheduledTasks') return pick('tasks', json('scheduled-tasks.json'));
  if (route === 'System/ActivityLog/Entries') return pick('event', json('activity-log.json'));
  if (route === 'Items/Counts') return pick('counts', json('counts.json'));
  if (route === 'user_usage_stats/submit_custom_query') return pick('reporting', json('reporting.json'));
  if (route === 'Users') return pick('users', json('users.json'));
  const user = route.match(/^Users\/([0-9a-f]+)\/Items$/);
  if (user) return pick('userItems', json(USERS[user[1]]));
  return {status: 404};
};
const start = (options = {}) => loadConnector('emby', {connections, start: START, respond: emby(), ...options});
const sections = c => c.last().sections;
const IMAGE = /^(Items|Users)\/[A-Za-z0-9-]{1,64}\/Images\/(Primary|Backdrop\/0)\?MaxWidth=\d{2,4}&Quality=84&Format=jpg(&Tag=[A-Za-z0-9]{1,64})?$/;
// Each pattern from the manifest, as Dashledge matches it: `*` within one path segment.
const allowedImage = path => manifest('emby').images.some(p => new RegExp('^' + p.split('*').map(s => s.replace(/[.?+^$|()[\]{}\\/]/g, '\\$&')).join('[^/]+') + '$').test(path.split('?')[0]));

test('the manifest follows the first-party spec', () => {
  const m = manifest('emby');
  assert.equal(m.id, 'plugin.dashledge.emby');
  assert.equal(m.sources.auth, 'emby-token');
  assert.equal(m.sources.address, 'path');
  assert.equal(m.displayName.serverField, 'server.name');
  assert.ok(m.description.length <= 140);
  assert.deepEqual(m.connector.hosts, ['https://api.github.com']);
  assert.equal(m.minAppVersion, '0.44.0');
  assert.ok(!m.sources.types, 'Emby only: the bundled widget never connected to Jellyfin');
  for (const k of ['addressLabel', 'addressPlaceholder', 'credentialLabel', 'usernameLabel']) assert.equal(m.sources[k], undefined);
});

test('a first reading joins what plays with its overview, ratings and artwork', async () => {
  const c = start();
  await c.settle();
  const data = c.last();
  assert.equal(data.connected, true);
  assert.equal(data.server.name, 'Basement Media');
  const {sessions, info, tasks, event, counts, recent} = data.sections;
  // The server's own session and a client idle since noon are left out.
  assert.deepEqual(sessions.value.map(s => [s.user, s.title ?? null, s.paused]), [['Avery', 'The Lighthouse Keeper', false], ['Jordan', 'A Quiet Orbit', true], ['Jordan', null, false]]);
  const [episode, movie] = sessions.value;
  assert.deepEqual([episode.series, episode.season, episode.episode, episode.method, episode.bitrate, episode.container], ['Harbour Lights', 2, 4, 'Transcode', 8000000, 'ts']);
  assert.deepEqual([episode.video, episode.audio, episode.videoMode, episode.audioMode], ['4K HEVC HDR', 'English EAC3 5.1 (Default)', 'Transcode', 'Transcode']);
  assert.match(episode.overview, /storm cuts the harbour off/);
  assert.deepEqual([episode.community, episode.genres], [8.1, ['Drama', 'Mystery']]);
  assert.equal(episode.poster, 'Items/41001/Images/Primary?MaxWidth=440&Quality=84&Format=jpg&Tag=9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d', 'the series poster for an episode');
  assert.equal(episode.backdrop, 'Items/41001/Images/Backdrop/0?MaxWidth=1000&Quality=84&Format=jpg&Tag=7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f', 'the series backdrop');
  assert.equal(episode.avatar, 'Users/0f1e2d3c4b5a69788796a5b4c3d2e1f0/Images/Primary?MaxWidth=96&Quality=84&Format=jpg&Tag=c0ffee00c0ffee00c0ffee00c0ffee00');
  assert.deepEqual([movie.method, movie.bitrate, movie.video, movie.audio, movie.critic], ['DirectPlay', 4200000, '1080p H264', 'eng AAC stereo', 91]);
  assert.equal(info.value.Version, '4.8.10.0');
  assert.equal('LocalAddress' in info.value, false, 'no addresses leave the connector');
  assert.deepEqual(tasks.value, [{name: 'Scan media library', progress: 42.5}]);
  assert.equal(event.value[0].name, 'Avery is playing Harbour Lights - The Lighthouse Keeper on Firefox');
  assert.deepEqual(counts.value, {MovieCount: 1284, SeriesCount: 212, EpisodeCount: 9917, SongCount: 0});
  assert.equal(recent.value.length, 5);
  assert.ok(recent.value[0].backdrop && !recent.value[1].poster, 'only the newest arrival carries artwork, for the idle hero');
  assert.deepEqual(data.rates.map(r => [r.value, r.known]), [[8000000, true]], 'only the playing stream counts');
  const text = JSON.stringify(data);
  assert.doesNotMatch(text, /192\.0\.2|203\.0\.113|\/var\/lib/, 'no IPs or paths');
  for (const path of text.match(/"(Items|Users)\/[^"]+"/g).map(s => JSON.parse(s))) {
    assert.match(path, IMAGE);
    assert.ok(allowedImage(path), path + ' is in the manifest');
  }
});

test('artwork paths with odd IDs or tags are dropped or lose the tag', async () => {
  const sessions = sample('emby', 'sessions.json');
  sessions[0].NowPlayingItem = {...sessions[0].NowPlayingItem, SeriesId: '../System/Info', SeriesPrimaryImageTag: 'x&y'};
  sessions[0].UserPrimaryImageTag = 'bad tag';
  const c = start({respond: emby({sessions: {json: sessions}})});
  await c.settle();
  const [episode] = sections(c).sessions.value;
  assert.equal(episode.poster, undefined);
  assert.equal(episode.avatar, 'Users/0f1e2d3c4b5a69788796a5b4c3d2e1f0/Images/Primary?MaxWidth=96&Quality=84&Format=jpg');
});

test('the week ranks by watch time from Playback Reporting', async () => {
  const c = start();
  await c.settle();
  const {source, entries} = sections(c).weekly.value;
  assert.equal(source, 'Server history');
  assert.deepEqual(entries.map(e => [e.id, e.seconds]), [['41250', 15840], ['52007', 7140], ['60290', 3300]]);
  assert.equal(entries[1].poster, 'Items/52007/Images/Primary?MaxWidth=440&Quality=84&Format=jpg', 'untagged when the lookup carries no image tags');
  const post = c.requests.find(r => r.url.endsWith('user_usage_stats/submit_custom_query'));
  assert.equal(post.method, 'POST');
  assert.match(JSON.parse(post.body).CustomQueryString, /^SELECT ItemId/);
});

test('without Playback Reporting, the week ranks by how many people watched', async () => {
  for (const reporting of [{status: 404}, json('reporting-error.json')]) {
    const c = start({respond: emby({reporting})});
    await c.settle();
    const {source, entries} = sections(c).weekly.value;
    assert.equal(source, 'Emby viewers');
    assert.deepEqual(entries.map(e => [e.title, e.viewers]), [['A Quiet Orbit', 2], ['Harbour Lights · The Lighthouse Keeper', 1]], 'the October play is outside the week');
  }
});

test('an update brings Emby’s own release notes, or GitHub’s when it has none', async () => {
  let c = start({respond: emby({info: json('system-info-update.json')})});
  await c.settle();
  let info = sections(c).info.value;
  assert.deepEqual([info.release.version, info.release.catalog], ['4.9.0.0', true]);
  assert.match(info.release.notes, /Faster library scans/);
  assert.equal(c.requests.filter(r => r.url.startsWith(GITHUB)).length, 0);

  c = start({respond: emby({info: json('system-info-update.json'), notes: {json: []}})});
  await c.settle();
  info = sections(c).info.value;
  assert.equal(info.release.version, '4.9.0.0');
  assert.match(info.release.notes, /From GitHub/);
  const github = c.requests.find(r => r.url.startsWith(GITHUB));
  assert.equal(github.url, GITHUB + '/latest');

  c = start();
  await c.settle();
  assert.equal(sections(c).info.value.release, undefined, 'no update, no notes');
});

test('an idle server keeps the recently connected and the newest arrival', async () => {
  const c = start({respond: emby({sessions: json('sessions-idle.json'), recent: json('recent-empty.json')})});
  await c.settle();
  const {sessions, recent} = sections(c);
  assert.deepEqual(sessions.value.map(s => [s.user, s.title]), [['Jordan', undefined]]);
  assert.deepEqual(recent.value, []);
  assert.deepEqual(c.last().rates.map(r => [r.value, r.known]), [[0, true]]);
});

test('a refused key fails every section with Access denied, and Retry reads again', async () => {
  let refused = true;
  const respond = (url, init) => (refused && !url.startsWith(GITHUB) ? {status: 401} : emby()(url, init));
  const c = start({respond});
  await c.settle();
  const s = sections(c);
  assert.deepEqual([s.sessions.error, s.sessions.kind, 'value' in s.sessions], ['Access denied', 'auth', false]);
  assert.equal(s.info.kind, 'auth');
  refused = false;
  assert.deepEqual(await c.command('refresh', {}), {ok: true});
  await c.settle();
  assert.equal(sections(c).sessions.error, undefined);
  assert.equal(sections(c).sessions.value.length, 3);
});

test('an unreachable server keeps the last reading, backs off, and recovers', async () => {
  let down = false;
  const respond = (url, init) => {
    if (down) throw new TypeError('fetch failed');
    return emby()(url, init);
  };
  const c = start({respond});
  await c.settle();
  const at = sections(c).sessions.at;
  down = true;
  await c.advance(6 * 1000);
  let s = sections(c).sessions;
  assert.deepEqual([s.error, s.kind, s.at, s.value.length], ['Server unreachable', 'unreachable', at, 3], 'the last good value stays, with its time');
  const reads = () => c.requests.filter(r => r.url === ADDRESS + 'Sessions').length;
  const before = reads();
  await c.advance(5 * 1000);
  assert.equal(reads(), before, 'no read before the 6 s interval');
  await c.advance(2 * 1000);
  assert.equal(reads(), before + 1);
  down = false;
  await c.command('refresh', {});
  await c.settle();
  s = sections(c).sessions;
  assert.equal(s.error, undefined);
  assert.ok(s.at > at);
});

test('a reply that isn’t Emby’s JSON is a format error', async () => {
  const c = start({respond: emby({sessions: {text: '<html><body>Sign in</body></html>'}})});
  await c.settle();
  assert.deepEqual([sections(c).sessions.kind, sections(c).sessions.error], ['format', 'Not Emby’s API']);
});

test('the bitrate trend keeps five minutes', async () => {
  const c = start();
  await c.settle();
  await c.advance(7 * 60 * 1000);
  const rates = c.last().rates;
  const now = START + 7 * 60 * 1000;
  assert.ok(rates.length >= 45 && rates.length <= 52, String(rates.length));
  assert.ok(rates.every(r => r.at >= now - 5 * 60 * 1000));
});

test('a restart shows the last reading until the first read, without release notes', async () => {
  const storage = {};
  const first = start({storage, respond: emby({info: json('system-info-update.json')})});
  await first.settle();
  const saved = JSON.parse(storage.last);
  assert.equal(saved.sections.info.value.release.notes, '', 'notes are read again, not stored');
  assert.ok(Buffer.byteLength(storage.last) < manifest('emby').connector.storage);

  const second = start({storage, respond: () => { throw new TypeError('fetch failed'); }});
  const shown = second.emitted[0];
  assert.equal(shown.server.name, 'Basement Media');
  assert.equal(shown.sections.sessions.value.length, 3);
  assert.equal(shown.at, saved.at, 'stamped with the saved time, so the view says Last reading');
  await second.settle();
  assert.equal(sections(second).sessions.value.length, 3);
  assert.equal(sections(second).sessions.kind, 'unreachable');
});

test('with no connection it reads nothing and says so', async () => {
  const c = loadConnector('emby', {connections: [], start: START});
  await c.settle();
  assert.equal(c.last().connected, false);
  assert.equal(c.requests.length, 0);
  assert.deepEqual(await c.command('refresh', {}), {ok: false});
});

test('the view loads its scripts in order and checks artwork paths itself', () => {
  const html = readFileSync(join(pluginDir('emby'), 'view/index.html'), 'utf8');
  assert.match(html, /<body class="dl-surface">/);
  assert.ok(html.indexOf('marked.umd.js') < html.indexOf('model.js') && html.indexOf('model.js') < html.indexOf('view.js'));
  const view = readFileSync(join(pluginDir('emby'), 'view/view.js'), 'utf8');
  assert.match(view, /D\.image\(path,\{keepUntil:/);
  assert.ok(view.includes('const ART=' + String(IMAGE)), 'the view checks paths with the connector’s pattern');
  assert.doesNotMatch(view, /snapshot\.js|serverSnapshot/, 'no collector left');
  assert.doesNotMatch(view, /\.href=|target='_blank'/, 'release-note links read as text');
});

test('the stylesheet sizes with the kit and keeps gradients off moving parts', () => {
  const css = readFileSync(join(pluginDir('emby'), 'view/style.css'), 'utf8');
  assert.doesNotMatch(css, /--px-scale/);
  const fixed = css.replace(/@media[^{]*\{/g, '').match(/(?<![\w.#-])(\d*\.?\d+)px\b/g) || [];
  assert.deepEqual(fixed.filter(v => !['0px', '1px'].includes(v) && !css.includes('calc(' + v + '*var(--dl-scale))')), []);
  assert.match(css, /body,body\.dl-surface\{[^}]*font:inherit;color:inherit;background:#0c1113/, 'the kit’s surface can’t override the view’s type or colours');
  // Every rule whose selector list is just this selector.
  const rule = selector => [...css.matchAll(new RegExp('(?:^|[}\\s])' + selector.replace(/[.:#]/g, '\\$&') + '\\{([^}]*)', 'g'))].map(m => m[1]).join(';');
  for (const selector of ['.card:after', '.playback', '#rail', '#weekly', '.avatar', '.ticker-window', '.ticker-frame:before', '.ticker-frame:after'])
    assert.doesNotMatch(rule(selector), /gradient|mask/, selector);
  // Their gradients are pictures view.js paints once, over the page's solid colour.
  assert.match(css, /body,body\.dl-surface\{[^}]*background:#0c1113;background-image:var\(--emby-art-page,none\)/);
  for (const [selector, name] of [['.card:after', 'scrim'], ['.playback', 'playback'], ['#rail', 'rail'], ['#weekly', 'weekly'], ['.avatar', 'avatar'], ['.ticker-frame:before', 'fade-start'], ['.ticker-frame:after', 'fade-end']])
    assert.match(rule(selector), new RegExp('var\\(--emby-art-' + name + '\\b'), selector);
  const own = [...css.matchAll(/--([a-z][\w-]*):/g)].map(m => m[1]).filter(n => !n.startsWith('emby-'));
  assert.deepEqual(own, [], 'the view’s own properties start with --emby-');
});

test('every custom property the stylesheet reads is declared or set by the view, and all are --emby-', () => {
  const css = readFileSync(join(pluginDir('emby'), 'view/style.css'), 'utf8');
  const view = readFileSync(join(pluginDir('emby'), 'view/view.js'), 'utf8');
  const kit = name => name.startsWith('dl-') || name === 'px-scale';
  const declared = new Set([...css.matchAll(/(?<![\w-])--([\w-]+):/g)].map(m => m[1]));
  const set = new Set([...view.matchAll(/setProperty\('--([\w-]+)'/g)].map(m => m[1]));
  const read = new Set([...css.matchAll(/var\(--([\w-]+)/g)].map(m => m[1]));
  assert.deepEqual([...read].filter(n => !kit(n) && !declared.has(n) && !set.has(n)), [], 'read but never declared or set');
  assert.deepEqual([...set].filter(n => !read.has(n)), [], 'set but never read');
  assert.deepEqual([...set, ...declared].filter(n => !n.startsWith('emby-')), []);
  assert.ok(set.has('emby-still'), 'backdrops reach .card:before and .hero:before');
});

test('Emby’s seven-digit fractions parse after trimming', async () => {
  const sessions = sample('emby', 'sessions-idle.json');
  sessions[0].LastActivityDate = '2026-11-27T18:55:00.1234567Z';
  const c = start({respond: emby({sessions: {json: sessions}})});
  await c.settle();
  assert.equal(sections(c).sessions.value.length, 1);
});

test('the shipped folder holds only allowed files, and no tests or samples', () => {
  const walk = dir => readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
  const files = walk(pluginDir('emby')).map(f => f.slice(pluginDir('emby').length + 1));
  const ok = /\.(html|js|css|json|svg|md|txt)$/;
  assert.deepEqual(files.filter(f => !ok.test(f)), []);
  assert.ok(files.includes('view/marked.LICENSE.txt'));
});

test('recorded replies from a real server read cleanly', {skip: !existsSync(join(root, 'tests/emby/recorded/sessions.json'))}, async () => {
  const dir = join(root, 'tests/emby/recorded');
  const file = name => existsSync(join(dir, name)) ? {json: JSON.parse(readFileSync(join(dir, name), 'utf8'))} : undefined;
  const c = start({respond: emby({sessions: file('sessions.json'), info: file('system-info.json'), recent: file('recent.json'),
    tasks: file('scheduled-tasks.json'), event: file('activity-log.json'), counts: file('counts.json'), lookup: file('items-lookup.json')})});
  await c.settle();
  for (const [name, s] of Object.entries(sections(c))) if (name !== 'weekly') assert.equal(s.error, undefined, name);
  for (const path of (JSON.stringify(c.last()).match(/"(Items|Users)\/[^"]+"/g) || []).map(s => JSON.parse(s))) assert.match(path, IMAGE);
});
