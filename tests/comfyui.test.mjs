import test from 'node:test';
import assert from 'node:assert/strict';
import {loadConnector, loadViewScript, manifest, sample} from './harness.mjs';

// ComfyUI replies recorded from ComfyUI 0.47.3 on Apple silicon with scripts/record-comfyui.sh,
// which drops prompts, node inputs, file names and paths. Host Helper replies are from Host
// Helper 0.1.0 on a Mac (helper-*-apple.json) and, for NVIDIA, built from a real RTX 5080's
// nvidia-smi reading the way the helper converts it (tests/comfyui/README.md).
const S = file => sample('comfyui', file + '.json');
const STUDIO = 'http://studio.local:8188/', LAB = 'http://192.168.1.12:8188/';
const HELPER = 'https://studio.local:7820/', LAB_HELPER = 'https://192.168.1.12:7820/';
const START = Date.UTC(2026, 11, 7, 19);
const worker = (address = STUDIO, name = '') => ({address, name, type: 'comfyui'});
const helperConnection = (address = HELPER, name = '') => ({address, name, type: 'helper'});

// A history entry as a queue tuple: the job ComfyUI is running now, or one waiting.
const history = S('history');
const [firstId, firstEntry] = Object.entries(history)[0];
const running = {queue_running: [firstEntry.prompt], queue_pending: Object.values(history).slice(1, 4).map(h => h.prompt)};

// ComfyUI's replies by route, with `overrides` for one route (a function is called).
const comfy = (base = STUDIO, overrides = {}) => url => {
  if (!url.startsWith(base)) return null;
  const route = url.slice(base.length).split('?')[0];
  const o = overrides[route];
  if (o !== undefined) return typeof o === 'function' ? o(url) : o;
  if (route === 'queue') return {json: S('queue')};
  if (route === 'system_stats') return {json: S('system_stats')};
  if (route === 'history') return {json: history};
  if (route === 'dashledge/device') return {json: S('device')};
  return {status: 404};
};
const helperReplies = (base = HELPER, gpu = 'helper-gpu-apple', overrides = {}) => url => {
  if (!url.startsWith(base)) return null;
  const route = url.slice(base.length);
  const o = overrides[route];
  if (o !== undefined) return typeof o === 'function' ? o(url) : o;
  if (route === 'v1/health') return {json: S('helper-health')};
  if (route === 'v1/gpu') return {json: S(gpu)};
  if (route === 'v1/system') return {json: S('helper-system-apple')};
  return {status: 404};
};
const all = (...servers) => url => {
  for (const s of servers) { const r = s(url); if (r) return r; }
  throw new Error('No route to host');
};
const start = (connections, respond, options = {}) => loadConnector('comfyui', {connections, respond, start: START, ...options});
// The first reads finish, and their snapshot goes out (it waits 200 ms to gather changes).
const ready = async c => { await c.settle(); await c.advance(500); };

function model() {
  const {comfyModel: m} = loadViewScript('comfyui', 'view/model.js');
  return Object.fromEntries(Object.entries(m).map(([k, f]) => [k, (...a) => JSON.parse(JSON.stringify(f(...a)) ?? 'null')]));
}
const M = model();

// ---- Manifest ----

test('the manifest is a first-party plugin with a ComfyUI type and a paired Host Helper type', () => {
  const m = manifest('comfyui');
  assert.equal(m.id, 'plugin.dashledge.comfyui');
  assert.equal(m.version, '1.0.2');
  assert.equal(m.minAppVersion, '0.44.0', 'the pairing code field arrived in 0.44.0');
  assert.ok(m.description.length <= 140);
  assert.deepEqual(m.sources.types.map(t => t.id), ['comfyui', 'helper'], 'a connection without a type is ComfyUI, the first');
  const [comfyui, helper] = m.sources.types;
  assert.equal(m.sources.auth, 'bearer');
  assert.equal(comfyui.setup.credential.optional, true, 'ComfyUI itself needs no token');
  assert.deepEqual(comfyui.test, ['queue', 'system_stats']);
  assert.equal(helper.setup.pairingCode, 'dashledge-helper');
  assert.deepEqual(helper.test, ['v1/gpu'], 'Test needs the token, so it checks the token too');
  assert.equal(helper.setup.credential.optional, undefined, 'the helper always needs its token');
  assert.deepEqual(m.permissions, ['images', 'links', 'settings', 'settings.choices', 'stream', 'ui']);
  assert.deepEqual(m.streams, [{id: 'live', path: 'ws'}]);
  assert.deepEqual(m.images, ['view?type=output']);
  assert.deepEqual(m.links, ['https://github.com'], 'only for the Host Helper guide');
  assert.deepEqual(m.connector.commands, ['refresh']);
  assert.equal(m.connector.hosts, undefined, 'no host besides the connections');
  assert.equal(m.collector, undefined);
  // The bundled widget's settings keep their IDs and values, so the hand-off carries them over.
  const live = m.settings.find(s => s.id === 'live'), output = m.settings.find(s => s.id === 'output');
  assert.deepEqual([live.default, output.default], ['show', 'reveal']);
  assert.deepEqual(live.options.map(o => o.value), ['show', 'reveal', 'hide']);
  for (const id of ['gpu1', 'gpu2']) assert.equal(m.settings.find(s => s.id === id).dynamic, true);
  assert.deepEqual(m.settings.find(s => s.id === 'appearance').options.map(o => o.value), ['auto', 'light', 'dark']);
});

// ---- ComfyUI ----

test('an idle Apple silicon server: history, its latest output, devices and the observer’s chip', async () => {
  const c = start([worker()], all(comfy()));
  await ready(c);
  const w = c.last().workers[0];
  assert.equal(w.status, 'Idle');
  assert.equal(w.host, 'studio.local:8188');
  assert.equal(w.name, 'studio.local:8188', 'the host until the user names the connection');
  assert.equal(w.connection, 0);
  assert.equal(w.queued, 0);
  assert.equal(w.recent.length, 5);
  assert.equal(w.recent[0].status, 'success');
  assert.equal(w.recent[0].id, 'be88cd3c-e02b-461b-826a-ed91c7ebccf4', 'newest first, by queue number');
  // The newest image output; the newer jobs saved only videos and latents.
  assert.equal(w.output.id, '39772853-c17f-44db-a6a6-dc794e3e979a');
  assert.equal(w.output.path, 'view?filename=ComfyUI_00003_.png&subfolder=&type=output&preview=jpeg%3B75');
  assert.deepEqual(w.devices, [{name: 'mps', type: 'mps', index: null, total: 549755813888, free: 366403583693}]);
  assert.equal(w.hardware.torch, '2.15.0');
  assert.equal(w.apple.chip, 'Apple M5 Ultra');
  assert.equal(w.apple.gpuCores, 80);
  assert.equal(w.gpuLoad.source, 'Dashledge observer');
  assert.deepEqual(c.last().helpers, []);
});

test('the output path passes Dashledge’s image route: one type=output, only allowed query characters', async () => {
  const odd = structuredClone(history);
  const image = Object.values(odd['39772853-c17f-44db-a6a6-dc794e3e979a'].outputs).flatMap(o => o.images || [])[0];
  Object.assign(image, {filename: "Bob's (final) ünï*.png", subfolder: 'portraits/2026'});
  const c = start([worker()], all(comfy(STUDIO, {history: {json: odd}})));
  await ready(c);
  const path = c.last().workers[0].output.path;
  const [route, query] = path.split('?');
  assert.equal(route, 'view');
  assert.match(query, /^[A-Za-z0-9\-_.~=&,:%+]+$/, 'image_query in package-core');
  assert.equal(query.split('&').filter(p => p.startsWith('type=')).length, 1);
  assert.ok(query.includes('subfolder=portraits%2F2026'));
});

test('a rendering server follows its job’s nodes and steps over the socket', async () => {
  let queue = running;
  const c = start([worker()], all(comfy(STUDIO, {queue: () => ({json: queue})})), {ws: s => { s.onmessage = () => {}; }});
  await ready(c);
  let w = c.last().workers[0];
  assert.equal(w.status, 'Rendering');
  assert.equal(w.active.id, firstId);
  assert.equal(w.active.steps, 9);
  assert.equal(w.queued, 3);
  assert.equal(w.pending.length, 3);
  const [socket] = c.sockets;
  assert.equal(socket.url, 'ws://studio.local:8188/ws');
  assert.deepEqual(JSON.parse(socket.received[0]), {type: 'feature_flags', data: {observer: true, supports_preview_metadata: true}});
  socket.send(JSON.stringify({type: 'executing', data: {node: '7', prompt_id: firstId}}));
  socket.send(JSON.stringify({type: 'progress', data: {value: 3, max: 6, node: '7', prompt_id: firstId}}));
  // Another job's progress, and noise, change nothing.
  socket.send(JSON.stringify({type: 'progress', data: {value: 1, max: 2, node: '1', prompt_id: 'someone-else'}}));
  socket.send('not json');
  await c.advance(300);
  w = c.last().workers[0];
  assert.equal(w.active.node, 'KSampler');
  assert.deepEqual(w.active.progress, [3, 6]);
  // It polls faster while rendering, and the job's end asks history again.
  queue = S('queue');
  const before = c.requests.filter(r => r.url.includes('history')).length;
  await c.advance(3100);
  w = c.last().workers[0];
  assert.equal(w.status, 'Idle');
  assert.equal(w.active, null);
  assert.equal(c.requests.filter(r => r.url.includes('history')).length, before + 1);
});

test('Crystools’ GPU load on the socket counts for 15 seconds', async () => {
  const c = start([worker(LAB)], all(comfy(LAB, {'dashledge/device': {status: 404}, system_stats: {json: {system: {ram_total: 68719476736, ram_free: 3e10, pytorch_version: '2.9.0+cu130'}, devices: [{name: 'cuda:0 NVIDIA GeForce RTX 5080 : cudaMallocAsync', type: 'cuda', index: 0, vram_total: 17094475776, vram_free: 1e9}]}}})));
  await ready(c);
  c.sockets[0].send(JSON.stringify({type: 'crystools.monitor', data: {gpus: [{gpu_utilization: 97}, {gpu_utilization: 12}]}}));
  await c.advance(300);
  const {percent, source} = c.last().workers[0].gpuLoad;
  assert.deepEqual([percent, source], [97, 'Crystools'], 'the busiest GPU');
  assert.equal(c.last().workers[0].apple, undefined, 'no observer report off a Mac');
  await c.advance(16000);
  assert.equal(c.last().workers[0].gpuLoad, null, 'a silent Crystools stops counting');
});

test('an unreachable server goes Offline with backoff, and Retry asks again at once', async () => {
  let down = true;
  const c = start([worker()], all(url => (down ? null : comfy()(url))));
  await ready(c);
  let w = c.last().workers[0];
  assert.equal(w.status, 'Offline');
  assert.equal(w.errorKind, 'unreachable');
  assert.match(w.error, /didn’t answer/);
  const asked = () => c.requests.filter(r => r.url.endsWith('/queue')).length;
  const n = asked();
  await c.advance(4000);
  assert.equal(asked(), n, 'waits 5 s after the first failure');
  down = false;
  await c.command('refresh');
  await c.advance(300);
  w = c.last().workers[0];
  assert.equal(w.status, 'Idle');
  assert.equal(w.error, null);
});

test('a refused token says so, and a reply that isn’t ComfyUI is a format error', async () => {
  const c = start([worker(), worker(LAB)], all(comfy(STUDIO, {queue: {status: 401}}), comfy(LAB, {queue: {json: {hello: 'world'}}})));
  await ready(c);
  const [a, b] = c.last().workers;
  assert.equal(a.errorKind, 'auth');
  assert.match(a.error, /refused the token/);
  assert.equal(b.errorKind, 'format');
});

test('a restart shows the last hardware, history and output until the server answers', async () => {
  const storage = {};
  const first = start([worker()], all(comfy()), {storage});
  await ready(first);
  const second = start([worker()], () => new Promise(() => {}), {storage, start: START + 60000});
  await second.settle();
  const w = second.last().workers[0];
  assert.equal(w.status, 'Connecting');
  assert.ok(w.savedAt, 'marked as an older reading');
  assert.equal(w.output.id, '39772853-c17f-44db-a6a6-dc794e3e979a');
  assert.equal(w.devices[0].type, 'mps');
  assert.equal(w.recent.length, 5);
});

test('connections sort by type: untyped ones are servers, at most two servers and six helpers', async () => {
  const conns = [helperConnection(), {address: STUDIO, name: 'Studio', type: null}, worker(LAB, 'Lab'), worker('http://third.local:8188/')];
  const c = start(conns, all(comfy(), comfy(LAB), helperReplies()));
  await ready(c);
  const d = c.last();
  assert.deepEqual(d.workers.map(w => [w.name, w.connection]), [['Studio', 1], ['Lab', 2]]);
  assert.deepEqual(d.helpers.map(h => h.connection), [0]);
  assert.ok(!c.requests.some(r => r.url.startsWith('http://third.local')), 'a third server is left out');
});

// ---- Host Helper ----

test('a paired helper reports its GPUs, its machine name, and checks the API version first', async () => {
  const c = start([worker(), helperConnection()], all(comfy(), helperReplies()));
  await ready(c);
  const [h] = c.last().helpers;
  assert.equal(h.key, 'studio.local:7820');
  assert.equal(h.connection, 1);
  assert.equal(h.hostName, 'Studio');
  assert.deepEqual(h.gpus, [{vendor: 'apple', model: 'Apple M5 Max', cores: 40, load: 0, memoryUsed: 61934747648, memoryTotal: 137438953472, shared: true, celsius: null, watts: null}]);
  assert.equal(h.error, null);
  const routes = c.requests.filter(r => r.url.startsWith(HELPER)).map(r => r.url.slice(HELPER.length));
  assert.equal(routes[0], 'v1/health');
  // GPU every 3 s, the machine's name every 5 minutes.
  await c.advance(9100);
  const count = route => c.requests.filter(r => r.url === HELPER + route).length;
  assert.equal(count('v1/gpu'), 4);
  assert.equal(count('v1/system'), 1);
  assert.equal(count('v1/health'), 1);
});

test('an NVIDIA helper reports load, VRAM, temperature and power', async () => {
  const c = start([worker(LAB), helperConnection(LAB_HELPER)], all(comfy(LAB), helperReplies(LAB_HELPER, 'helper-gpu-nvidia')));
  await ready(c);
  const g = c.last().helpers[0].gpus[0];
  assert.equal(g.vendor, 'nvidia');
  assert.equal(g.load, 100);
  assert.equal(g.celsius, 64);
  assert.equal(g.watts, 295.27);
  assert.equal(g.shared, false);
});

test('a helper that refuses the token, speaks another API or isn’t there says why', async () => {
  const conns = [worker(), helperConnection(), helperConnection('https://b.local:7820/'), helperConnection('https://c.local:7820/')];
  const c = start(conns, all(comfy(),
    helperReplies(HELPER, 'helper-gpu-apple', {'v1/gpu': {status: 401, json: {code: 'unauthorized'}}}),
    helperReplies('https://b.local:7820/', 'helper-gpu-apple', {'v1/health': {json: {apiVersion: 2}}}),
    () => null));
  await ready(c);
  const [a, b, x] = c.last().helpers;
  assert.equal(a.errorKind, 'auth');
  assert.equal(a.gpus, null);
  assert.equal(b.errorKind, 'version');
  assert.match(b.error, /API version 2/);
  assert.equal(x.errorKind, 'unreachable');
});

test('a helper that comes back after failing is read again', async () => {
  let fail = true;
  const c = start([worker(), helperConnection()], all(comfy(), url => (fail && url.startsWith(HELPER) ? null : helperReplies()(url))));
  await ready(c);
  assert.equal(c.last().helpers[0].errorKind, 'unreachable');
  fail = false;
  await c.advance(5100);
  assert.equal(c.last().helpers[0].error, null);
  assert.equal(c.last().helpers[0].gpus.length, 1);
});

// ---- View model ----

test('layouts follow the section’s size in reference pixels', () => {
  assert.equal(M.layoutFor(1920, 540), 'full');
  assert.equal(M.layoutFor(1280, 540), 'wide');
  assert.equal(M.layoutFor(640, 540), 'tall');
  assert.equal(M.layoutFor(960, 270), 'strip');
  assert.equal(M.layoutFor(280, 200), 'tiny');
  assert.equal(M.layoutFor(0, 0), 'wide');
});

test('images follow the placement’s settings: live frames while rendering, else the latest output', () => {
  const s = M.imageSettings({});
  assert.deepEqual(s, {live: 'show', output: 'reveal'});
  const idle = {status: 'Idle', output: {path: 'view?filename=a.png&subfolder=&type=output&preview=jpeg%3B75'}};
  assert.deepEqual(M.pickImage(idle, null, s, false), {kind: 'output', key: idle.output.path, policy: 'reveal'});
  const rendering = {...idle, status: 'Rendering', active: {id: 'job'}};
  assert.equal(M.pickImage(rendering, {id: 'job', url: 'blob:x'}, s, false).kind, 'live');
  assert.equal(M.pickImage(rendering, {id: 'other', url: 'blob:x'}, s, false).kind, 'output', 'another job’s frame never shows');
  assert.equal(M.pickImage(rendering, {id: 'job', url: 'blob:x'}, {live: 'hide', output: 'show'}, false).kind, 'output');
  assert.equal(M.pickImage(rendering, null, s, true).kind, null, 'a stale reading shows no image');
  assert.equal(M.pickImage({...idle, status: 'Offline'}, null, s, false).kind, null);
  assert.equal(M.imageHeld(idle, {live: 'show', output: 'hide'}, false), true);
  assert.equal(M.imageHeld(rendering, {live: 'show', output: 'hide'}, false), false);
});

test('ComfyUI’s binary preview frames decode, with and without metadata', () => {
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
  const plain = new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, ...jpeg]);
  const a = M.decodeFrame(plain.buffer);
  assert.equal(a.type, 'jpeg');
  assert.equal(a.promptId, null);
  const meta = new TextEncoder().encode(JSON.stringify({prompt_id: 'job-1', node_id: '7', image_type: 'image/png'}));
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9];
  const framed = new Uint8Array([0, 0, 0, 4, 0, 0, 0, meta.length, ...meta, ...png]);
  const b = M.decodeFrame(framed);
  assert.equal(b.type, 'png');
  assert.equal(b.promptId, 'job-1');
  // A JPEG labelled PNG, another event, a short frame and text are refused.
  assert.equal(M.decodeFrame(new Uint8Array([0, 0, 0, 1, 0, 0, 0, 2, ...jpeg])), null);
  assert.equal(M.decodeFrame(new Uint8Array([0, 0, 0, 3, 0, 0, 0, 1, ...jpeg])), null);
  assert.equal(M.decodeFrame(new Uint8Array([0, 0, 0, 1])), null);
  assert.equal(M.decodeFrame('text'), null);
});

test('a helper matches a server by address, by machine name, or by the placement’s choice', () => {
  const studio = {host: '192.168.1.14:8188'}, named = {host: 'davids-mac-studio.local:8188'}, local = {host: 'localhost:8188'};
  const byIp = {key: '192.168.1.14:7820', host: '192.168.1.14:7820', hostName: 'Davids-Mac-Studio'};
  const byName = {key: 'studio.lan:7820', host: 'studio.lan:7820', hostName: 'Davids-Mac-Studio'};
  const loop = {key: '127.0.0.1:7820', host: '127.0.0.1:7820', hostName: 'Laptop'};
  assert.equal(M.helperFor(studio, [loop, byIp], '').how, 'auto');
  assert.equal(M.helperFor(studio, [loop, byIp], '').helper.key, '192.168.1.14:7820');
  assert.equal(M.helperFor(named, [loop, byName], 'auto').helper.key, 'studio.lan:7820', 'the helper’s reported name');
  assert.equal(M.helperFor(local, [byIp, loop], '').helper.key, '127.0.0.1:7820', 'loopback names are one machine');
  assert.equal(M.helperFor(studio, [loop], '').how, 'choose', 'an IP never matches by name');
  assert.equal(M.helperFor(studio, [loop], '127.0.0.1:7820').how, 'chosen');
  assert.equal(M.helperFor(studio, [loop], 'gone:7820').how, 'missing');
  assert.equal(M.helperFor(studio, [byIp], 'none').how, 'none');
  assert.equal(M.helperFor(studio, [], '').how, 'unpaired');
  assert.deepEqual(M.helperOptions([byIp]).map(o => o.value), ['auto', 'none', '192.168.1.14:7820']);
});

test('GPU load prefers a fresh helper reading, then ComfyUI’s own, and says what’s missing', () => {
  const now = START;
  const w = {status: 'Idle', gpuLoad: {percent: 40, at: now - 1000, source: 'Crystools'}};
  const helper = {gpus: [{load: 12}, {load: 88}], at: now - 2000, hostName: 'lab', error: null};
  assert.deepEqual(M.gpuLoad(w, helper, now), {percent: 88, source: 'Host Helper on lab'});
  assert.deepEqual(M.gpuLoad(w, {...helper, at: now - 20000}, now), {percent: 40, source: 'Crystools'});
  assert.equal(M.gpuLoad({status: 'Idle'}, null, now), null);
  assert.equal(M.gpuLoad({...w, status: 'Offline'}, helper, now), null);
  assert.equal(M.gpuHint({status: 'Idle'}, {how: 'unpaired'}, null).action, 'pair');
  assert.equal(M.gpuHint({status: 'Idle'}, {how: 'choose'}, null).action, 'choose');
  assert.equal(M.gpuHint({status: 'Idle'}, {how: 'auto', helper: {error: 'Host Helper refused the token (HTTP 401).'}}, null).action, 'retry');
  assert.equal(M.gpuHint({status: 'Idle'}, {how: 'none'}, null), null, 'turned off is not a problem');
  assert.equal(M.gpuHint({status: 'Idle'}, {how: 'unpaired'}, {percent: 5}), null);
});

test('Apple silicon is named by the observer, else by the helper; other accelerators by ComfyUI', () => {
  const hw = {ram: 137438953472, ramFree: 37438953472, torch: '2.15.0'};
  const fromHelper = M.appleSilicon(null, hw, {type: 'mps'}, S('helper-gpu-apple').gpus.map(g => ({vendor: g.vendor, model: g.model, cores: g.cores, memoryUsed: g.memoryUsedBytes}))[0]);
  assert.equal(fromHelper.family, 'M5');
  assert.equal(fromHelper.tier, 'Max');
  assert.equal(fromHelper.details[0], '40-core GPU');
  assert.equal(fromHelper.gpuMemory.used, 61934747648);
  const observed = M.appleSilicon(S('device'), hw, {type: 'mps'}, null);
  assert.equal(observed.tier, 'Ultra');
  assert.equal(observed.os, 'macOS 27.2');
  assert.equal(observed.metal, 'Metal 4');
  assert.equal(M.appleSilicon(null, null, null, null).chip, 'Apple silicon');
  assert.deepEqual(M.accelerator({name: 'cuda:0 NVIDIA GeForce RTX 5080 : cudaMallocAsync', type: 'cuda'}, {torch: '2.9.0+cu130'}),
    {vendor: 'NVIDIA', backend: 'CUDA', model: 'GeForce RTX 5080', index: 0, allocator: 'cudaMallocAsync'});
  assert.equal(M.accelerator({name: 'cuda:0 AMD Radeon PRO W7900 : native', type: 'cuda'}, {torch: '2.5.0+rocm6.2'}).backend, 'ROCm');
});

test('Appearance picks ComfyUI’s light or dark theme, Automatic following Dashledge', () => {
  assert.equal(M.themeMode({appearance: 'light'}, {mode: 'dark'}), 'light');
  assert.equal(M.themeMode({appearance: 'dark'}, {mode: 'light'}), 'dark');
  assert.equal(M.themeMode({appearance: 'auto'}, {mode: 'light'}), 'light');
  assert.equal(M.themeMode({}, null), 'dark');
});
