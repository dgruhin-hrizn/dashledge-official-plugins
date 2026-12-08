import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {loadConnector, loadViewScript, manifest, pluginDir, sample} from './harness.mjs';

// Recorded from an Unraid 7.4 server's Management Agent with scripts/record-unraid.sh, which
// renames the server Tower, moves its addresses to TEST-NET and drops serials, MACs, ports and
// volume paths. disks.json and disks-later.json are two of the agent's disk samples, five
// minutes apart.
const S = name => sample('unraid', 'recorded/' + name + '.json');
const ADDRESS = 'http://192.0.2.8:8043/api/v1/';
const connections = [{address: ADDRESS, name: '', type: ''}];
const START = Date.UTC(2026, 11, 7, 17, 45);
const ROUTES = ['system', 'array', 'network', 'disks', 'docker'];

// Recorded replies by route. `overrides` replaces one route's reply; a function is called.
const agent = (overrides = {}, address = ADDRESS) => url => {
  const route = url.slice(address.length);
  if (!ROUTES.includes(route)) return {status: 404};
  const o = overrides[route];
  if (o !== undefined) return typeof o === 'function' ? o(url) : o;
  return {json: S(route)};
};
const start = (options = {}) => loadConnector('unraid', {connections, start: START, ...options});
const count = (c, route) => c.requests.filter(r => r.url === ADDRESS + route).length;

test('the manifest keeps the bundled widget’s connection: the agent’s API path, an optional bearer token', () => {
  const m = manifest('unraid');
  assert.equal(m.id, 'plugin.dashledge.unraid');
  assert.equal(m.minAppVersion, '0.44.0');
  // The hand-off finds a moved connection's token only at the same base, with the same auth.
  assert.equal(m.sources.auth, 'bearer');
  assert.equal(m.sources.address, 'path');
  assert.deepEqual(m.sources.test, ['system', 'array']);
  assert.equal(m.sources.setup.credential.optional, true, 'the agent answers without a token unless one is set');
  assert.match(m.sources.setup.steps.join(' '), /Unraid Management Agent/);
  assert.match(m.sources.setup.steps.join(' '), /Settings → Utilities → Unraid Management Agent/);
  assert.match(m.sources.setup.steps.join(' '), /8043.*\/api\/v1\//);
  assert.equal(m.displayName.serverField, 'sections.system.value.hostname');
  assert.deepEqual(m.connector.commands, ['refresh'], 'no command changes the server');
  assert.equal(m.connector.hosts, undefined, 'no host besides the connection');
  assert.equal(m.actions, undefined);
  assert.equal(m.data, undefined);
  assert.deepEqual(m.permissions, ['ui']);
  assert.equal(m.settings, undefined, 'the bundled widget had no settings, so the hand-off carries none');
});

test('every section arrives in one object, from five read-only requests', async () => {
  const c = start({respond: agent()});
  await c.settle();
  assert.ok(c.requests.every(r => r.method === 'GET'));
  assert.deepEqual([...new Set(c.requests.map(r => r.url))].sort(), ROUTES.map(r => ADDRESS + r).sort());
  const d = c.last();
  assert.equal(d.kind, 'unraid');
  assert.equal(d.connected, true);
  const v = name => d.sections[name].value;
  for (const name of ROUTES) {
    assert.equal(d.sections[name].error, undefined, name);
    assert.equal(d.sections[name].at, START);
  }
  // displayName.serverField reads this.
  assert.equal(v('system').hostname, 'Tower');
  assert.equal(v('system').version, '7.4.1');
  assert.ok(v('system').cpu_usage_percent >= 0 && v('system').ram_usage_percent > 0);
  assert.equal(v('system').cpu_model, undefined, 'only what the view draws');
  assert.equal(v('array').state, 'STARTED');
  assert.equal(v('array').parity_valid, true);
  assert.deepEqual([v('array').num_data_disks, v('array').num_parity_disks], [27, 2]);
  // The interface that carries the agent's address.
  assert.equal(v('network').name, 'br0');
  assert.ok(Number.isFinite(v('network').rx_bytes_per_sec));
  assert.equal(v('network').mac_address, undefined);
  // Every disk, with what the bays, the health card and the inspector need.
  const disks = v('disks');
  assert.equal(disks.length, S('disks').length);
  const parity = disks.find(d => d.name === 'parity');
  assert.deepEqual(Object.keys(parity).sort(), ['device', 'free_bytes', 'model', 'name', 'role', 'smart_errors', 'smart_status', 'spin_state', 'status', 'temperature_celsius', 'used_bytes']);
  assert.equal(disks.find(d => d.name === 'disk28').status, 'DISK_NP', 'an empty slot');
  // Running containers only.
  const running = S('docker').filter(c => c.state === 'running');
  assert.ok(running.length < S('docker').length, 'the recording has stopped containers too');
  assert.deepEqual(v('docker').map(c => c.name), running.map(c => c.name));
  assert.deepEqual(Object.keys(v('docker')[0]).sort(), ['cpu_percent', 'image', 'memory_usage_bytes', 'name', 'state', 'status']);
  // The first readings start the trends.
  assert.equal(d.trends.system.length, 1);
  assert.equal(d.history.length, 1);
  assert.equal(Object.keys(d.trends.docker).length, running.length);
});

test('without the server’s address on an interface, br0 carries the network reading', async () => {
  const other = 'http://tower.test:8043/api/v1/';
  const c = start({connections: [{address: other, name: '', type: ''}], respond: agent({}, other)});
  await c.settle();
  assert.equal(c.last().sections.network.value.name, 'br0');
  const nics = S('network').filter(n => n.name !== 'br0');
  const d = start({connections: [{address: other, name: '', type: ''}], respond: agent({network: {json: nics}}, other)});
  await d.settle();
  assert.deepEqual([d.last().sections.network.error, d.last().sections.network.kind], ['LAN interface unavailable', 'format']);
});

test('each section keeps its own interval, and the trends cover their windows', async () => {
  const c = start({respond: agent()});
  await c.settle();
  await c.advance(60_000);
  assert.deepEqual(ROUTES.map(r => count(c, r)), [7, 5, 11, 6, 4]);
  const d = c.last();
  assert.equal(d.trends.system.length, 7);
  assert.equal(d.history.length, 11);
  await c.advance(10 * 60_000);
  const later = c.last();
  assert.ok(later.trends.system.every(p => p.at >= c.clock.now - 5 * 60_000), 'five minutes of CPU and memory');
  assert.ok(later.history.every(p => p.at >= c.clock.now - 5 * 60_000), 'five minutes of network');
  const series = Object.values(later.trends.docker)[0];
  assert.ok(series.length > 10 && series.every(p => p.at >= c.clock.now - 5 * 60_000), 'five minutes per container');
});

test('disk I/O comes from two of the agent’s disk samples, with its nanosecond timestamps', async () => {
  let disks = 'disks';
  const c = start({respond: agent({disks: () => ({json: S(disks)})})});
  await c.settle();
  // One sample only: no rate yet.
  const first = c.last().trends.disk;
  assert.equal(first.length, 1);
  assert.equal(first[0].read, null);
  assert.ok(Number.isFinite(first[0].at), 'Date.parse read the timestamp');
  disks = 'disks-later';
  await c.advance(12_000);
  const point = c.last().trends.disk.at(-1);
  assert.equal(c.last().trends.disk.length, 2);
  const dt = (point.at - point.start) / 1000;
  assert.equal(dt, 300, 'five minutes between the agent’s samples');
  // The array's rate is the sum of its data and parity disks' counters over that time.
  const before = new Map(S('disks').map(d => [d.device, d])), after = S('disks-later');
  const sum = (group, key) => after.filter(d => group.test(d.name) && d.device && before.get(d.device))
    .reduce((s, d) => s + (d[key] - before.get(d.device)[key]) / dt, 0);
  // Each device's own samples are a few milliseconds off the newest, so allow for that.
  const near = (a, b) => Math.abs(a - b) <= 1e-4 * Math.abs(b) + 1e-9;
  assert.ok(near(point.read, sum(/^(disk\d+|parity\d*)$/, 'read_bytes')), point.read);
  assert.ok(near(point.write, sum(/^(disk\d+|parity\d*)$/, 'write_bytes')), point.write);
  assert.ok(point.poolRead !== null, 'the cache pool counts as a pool');
  assert.ok(Number.isFinite(point.devices.disk1.read));
  assert.equal(point.devices['Docker vDisk'], undefined, 'other devices are left out');
  // The same sample again adds nothing.
  await c.advance(12_000);
  assert.equal(c.last().trends.disk.length, 2);
});

test('a refused token keeps the last readings and says so, and Retry reads again', async () => {
  let refuse = false;
  const c = start({respond: agent({system: () => (refuse ? {status: 401} : {json: S('system')})})});
  await c.settle();
  refuse = true;
  await c.advance(10_000);
  const s = c.last().sections.system;
  assert.deepEqual([s.error, s.kind], ['Access denied', 'auth']);
  assert.equal(s.value.hostname, 'Tower', 'the last good reading stays');
  assert.equal(s.at, START);
  refuse = false;
  const before = count(c, 'system');
  assert.deepEqual(await c.command('refresh', {}), {ok: true});
  await c.settle();
  assert.equal(count(c, 'system'), before + 1);
  assert.equal(c.last().sections.system.error, undefined);
});

test('an unreachable server, and a page that isn’t the agent, each give their reason and back off', async () => {
  const c = start({respond: () => { throw new Error('connect ECONNREFUSED'); }});
  await c.settle();
  const d = c.last();
  for (const name of ROUTES) {
    assert.deepEqual([d.sections[name].error, d.sections[name].kind, d.sections[name].value], ['Server unreachable', 'unreachable', undefined]);
  }
  // Three quick retries at the section's own interval, then every minute.
  await c.advance(5 * 60_000);
  assert.ok(count(c, 'network') <= 1 + 3 + 5, 'no longer every 6 seconds');

  const html = start({respond: () => ({text: '<html>Unraid</html>'})});
  await html.settle();
  assert.deepEqual([html.last().sections.array.error, html.last().sections.array.kind], ['Not the agent’s API address', 'format']);
  const missing = start({respond: () => ({status: 404})});
  await missing.settle();
  assert.equal(missing.last().sections.system.kind, 'missing');
});

test('after a restart the last readings and trends come back, until the agent answers', async () => {
  const storage = {};
  let disks = 'disks';
  const c = start({respond: agent({disks: () => ({json: S(disks)})}), storage});
  await c.settle();
  disks = 'disks-later';
  await c.advance(60_000);
  const saved = c.last();
  // Restarted while the server is off.
  const r = start({respond: () => new Promise(() => {}), storage, start: START + 2 * 60_000});
  await r.settle();
  const d = r.emitted[0];
  assert.equal(d.sections.system.value.hostname, 'Tower');
  assert.ok(d.sections.system.at <= START + 60_000, 'stamped when it was read, so the view marks it stale');
  assert.ok(d.trends.system.length > 1);
  assert.ok(d.history.length > 1);
  assert.equal(d.trends.disk.length, saved.trends.disk.length);
  assert.ok(Number.isFinite(d.trends.disk.at(-1).read));
  assert.deepEqual(d.trends.disk[0].devices, {}, 'only the newest disk point keeps per-device rates');
  assert.ok(Object.keys(d.trends.docker).length > 0);
  assert.ok(JSON.stringify(storage).length < manifest('unraid').connector.storage);
});

test('hundreds of containers outgrow the storage without stopping the view’s updates', async () => {
  const many = Array.from({length: 300}, (_, i) => ({name: 'app-' + i + '-with-a-fairly-long-container-name', image: 'example/app:latest', state: 'running', status: 'Up 2 days (healthy)', cpu_percent: i / 10, memory_usage_bytes: 1e8 + i}));
  const storage = {};
  const c = start({respond: agent({docker: {json: many}}), storage});
  await c.settle();
  await c.advance(30 * 60_000);
  assert.equal(c.last().sections.docker.value.length, 300);
  assert.equal(c.last().sections.docker.at, c.clock.now - (c.clock.now - START) % 20_000, 'still emitting every read');
  const kept = JSON.stringify(storage);
  assert.ok(kept.length < manifest('unraid').connector.storage);
  assert.match(kept, /Tower/, 'the readings are still kept for a restart');
  const last = typeof storage.last === 'string' ? JSON.parse(storage.last) : storage.last;
  assert.deepEqual(last.trends.docker, {}, 'without the container trends, which didn’t fit');
});

test('the view and the connector group disks the same way', () => {
  const {unraidAssignment: view} = loadViewScript('unraid', 'view/assignments.js');
  const source = readFileSync(pluginDir('unraid') + '/connector.js', 'utf8');
  const fn = source.slice(source.indexOf('function assignment(d)'), source.indexOf('\n}\n', source.indexOf('function assignment(d)')) + 2);
  const connector = vm.runInNewContext('(' + fn + ')');
  const disks = [...S('disks'), {name: 'nvme', role: 'pool', device: 'nvme0n1'}, {name: 'usb', device: 'sdz', mount_point: '/mnt/disks/usb'},
    {name: 'fast', device: 'sdy', mount_point: '/mnt/fast'}, {name: 'disk3', role: 'data'}, {name: 'parity2'}];
  for (const d of disks) assert.equal(connector(d), view(d), d.name);
  const groups = new Set(S('disks').map(view));
  assert.deepEqual([...groups].sort(), ['Array data', 'Array parity', 'Other devices', 'Pool devices']);
});

test('each section size gets its composition', () => {
  const {unraidModel: M} = loadViewScript('unraid', 'view/model.js');
  assert.equal(M.layoutFor(1920, 540), 'full', 'the whole Edge, in reference px');
  assert.equal(M.layoutFor(1280, 540), 'wide');
  assert.equal(M.layoutFor(640, 540), 'tall');
  assert.equal(M.layoutFor(1280, 260), 'strip');
  assert.equal(M.layoutFor(280, 200), 'tiny');
  assert.equal(M.layoutFor(NaN, 540), 'tiny');
  // The Docker list keeps only whole rows: at the full Edge it measured 321 px with 43 px rows.
  const bottoms = Array.from({length: 36}, (_, i) => 43 * (i + 1));
  assert.equal(M.rowsThatFit(bottoms, 321), 7, 'the eighth row would end at 344, under the footer');
  assert.equal(M.rowsThatFit(bottoms, 344), 8);
  assert.equal(M.rowsThatFit(bottoms, 30), 0);
  assert.equal(M.rowsThatFit([], 321), 0);
});

test('the package ships only the view, the connector, its icons and Unraid’s logo', () => {
  const view = readFileSync(pluginDir('unraid') + '/view/index.html', 'utf8');
  assert.match(view, /<body class="dl-surface">/);
  assert.match(view, /<img class="brand-logo" src="unraid\.svg"/, 'the header shows Unraid’s logo, as the bundled widget did');
  assert.doesNotMatch(view, /snapshot\.js|catalog-icons/);
  const css = readFileSync(pluginDir('unraid') + '/view/style.css', 'utf8');
  assert.match(css, /body\.dl-surface\{font:inherit;/, 'the kit’s body font would otherwise win over the root’s');
  assert.doesNotMatch(css, /px-scale|animation:|@keyframes/);
});
