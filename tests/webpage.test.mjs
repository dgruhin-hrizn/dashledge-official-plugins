import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadViewScript, manifest, pluginDir} from './harness.mjs';

// Web page has no connection and no connector: Dashledge shows the page itself. These tests
// cover the manifest the host relies on and the view's pure logic in view/model.js.
const {WebpageModel: m} = loadViewScript('webpage', 'view/model.js');
// The view's objects come from its own realm: compare plain copies.
const plain = value => JSON.parse(JSON.stringify(value));

test('the manifest names a text setting for the address and runs where web pages do', () => {
  const w = manifest('webpage');
  assert.deepEqual(w.permissions.sort(), ['settings', 'ui', 'webview']);
  const address = w.settings.find(s => s.id === w.webview.address);
  assert.equal(address.type, 'text');
  assert.equal(address.default, undefined, 'no page is chosen for the user');
  assert.deepEqual(w.platforms, ['macos', 'windows']);
  assert.equal(w.minAppVersion, '0.43.0');
  assert.equal(w.sources, undefined);
  assert.equal(w.connector, undefined);
});

test('reload and zoom follow the settings, within their ranges', () => {
  assert.equal(m.reloadMs('off'), 0);
  assert.equal(m.reloadMs('5'), 300000);
  assert.equal(m.reloadMs('60'), 3600000);
  assert.equal(m.reloadMs('7'), 0);
  assert.equal(m.reloadMs(undefined), 0);
  assert.equal(m.zoom(100), 1);
  assert.equal(m.zoom(150), 1.5);
  assert.equal(m.zoom(400), 2);
  assert.equal(m.zoom(10), 0.5);
  assert.equal(m.zoom('x'), 1);
});

test('the bar leaves room under the page only when it shows', () => {
  assert.equal(m.chrome('bar'), 'bar');
  assert.equal(m.chrome(undefined), 'bar');
  assert.equal(m.chrome('none'), 'none');
  assert.deepEqual(plain(m.insets('bar', 63.6)), {bottom: 64, right: 0});
  assert.deepEqual(plain(m.insets('none', 64)), {});
});

test('Page controls offers the right edge as a third choice and keeps the bar as the default', () => {
  const controls = manifest('webpage').settings.find(s => s.id === 'controls');
  assert.equal(controls.default, 'bar');
  assert.deepEqual(controls.options.map(o => o.value), ['bar', 'side', 'none']);
});

test('down the right edge, the page leaves the column’s width beside it', () => {
  assert.equal(m.chrome('side'), 'side');
  assert.equal(m.chrome('gear'), 'bar', 'an unknown choice falls back to the bar');
  assert.deepEqual(plain(m.insets('side', 56.4)), {bottom: 0, right: 56});
});

// The view itself, in a VM: a stub DOM of the elements it uses by id, Dashledge's bridge with
// webview.show recorded, and timers the test fires.
function loadView() {
  const element = id => {
    const listeners = {};
    return {
      id, hidden: false, textContent: '', dataset: {},
      addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
      fire: type => (listeners[type] || []).forEach(fn => fn({type})),
      // The bar is 64 CSS px tall along the bottom, 56 wide down the right edge. Hidden
      // elements measure nothing.
      getBoundingClientRect() {
        if (this.hidden || id !== 'bar') return {width: 0, height: 0};
        return elements.page?.dataset.chrome === 'side' ? {width: 56, height: 720} : {width: 1000, height: 64};
      },
    };
  };
  const elements = {};
  const document = {documentElement: {dataset: {}}, getElementById: id => (elements[id] ||= element(id))};
  const shows = [];
  let settle, change;
  const timers = new Map();
  let next = 1;
  const D = {
    subscribe: fn => { settle = fn; },
    settings: {open: async () => {}},
    webview: {
      state: {shown: false, reason: '', direct: false, host: ''},
      show: async options => { shows.push(JSON.parse(JSON.stringify(options))); return {}; },
      onChange: fn => { change = fn; },
      reload: async () => {}, back: async () => {}, forward: async () => {}, home: async () => {}, escape: async () => {}, keyboard: async () => {},
    },
  };
  const context = vm.createContext({
    window: {Dashledge: D}, document, console,
    setTimeout: (fn, ms) => { timers.set(next, {fn, ms}); return next++; },
    clearTimeout: id => { timers.delete(id); },
    setInterval: () => 0, clearInterval: () => {},
    ResizeObserver: class { observe() {} },
  });
  for (const file of ['view/model.js', 'view/view.js'])
    vm.runInContext(readFileSync(join(pluginDir('webpage'), file), 'utf8'), context, {filename: file});
  const $ = id => document.getElementById(id);
  return {
    $, shows, timers, bridge: D,
    last: () => shows.at(-1),
    settings: values => settle({settings: values, theme: {mode: 'dark'}}),
    page: state => change({shown: false, reason: '', direct: false, host: 'grafana.lan', ...state}),
    tap: id => $(id).fire('click'),
    // Run the pending timers due within `ms`, as if that much time passed with no tap.
    wait(ms) { for (const [id, t] of [...timers]) if (t.ms <= ms) { timers.delete(id); t.fn(); } },
  };
}

test('the view puts the bar down the right edge, and the page beside it, for that setting', () => {
  const v = loadView();
  v.page({shown: true});
  v.settings({controls: 'side', zoom: 120});
  assert.equal(v.$('bar').hidden, false);
  assert.equal(v.$('page').dataset.chrome, 'side');
  assert.deepEqual(v.last(), {insets: {bottom: 0, right: 56}, zoom: 1.2});
  v.settings({controls: 'bar', zoom: 120});
  assert.deepEqual(v.last(), {insets: {bottom: 64, right: 0}, zoom: 1.2});
});

test('existing placements keep the bar, and hidden stays hidden', () => {
  const bar = loadView();
  bar.settings({address: 'x', zoom: 100});
  assert.equal(bar.$('bar').hidden, false);
  assert.equal(bar.$('page').dataset.chrome, 'bar');
  assert.deepEqual(bar.last(), {insets: {bottom: 64, right: 0}, zoom: 1});
  const none = loadView();
  none.settings({controls: 'none'});
  assert.equal(none.$('bar').hidden, true);
  assert.deepEqual(none.last(), {insets: {}, zoom: 1});
});

test('a button Dashledge turned down goes red for a moment, where the words have no room', async () => {
  const v = loadView();
  v.page({shown: true});
  v.settings({controls: 'side'});
  const D = v.bridge;
  D.webview.keyboard = async () => { throw new Error('Tap a text field in the page first'); };
  v.tap('keyboard');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(v.$('keyboard').dataset.status, 'error');
  assert.equal(v.$('where').textContent, 'Tap a text field in the page first');
  v.wait(m.FEEDBACK_MS);
  assert.equal(v.$('keyboard').dataset.status, undefined);
});

test('the note under the page says why it isn’t showing', () => {
  assert.equal(m.note({shown: true, host: 'grafana.lan'}), null);
  const empty = m.note({shown: false, reason: 'address', host: ''});
  assert.equal(empty.kind, 'empty');
  assert.equal(empty.action, 'Choose page');
  assert.deepEqual(plain(m.note({shown: false, reason: 'edge', host: 'grafana.lan:3000'})),
    {kind: 'info', title: 'grafana.lan:3000', detail: 'This page shows on the Edge, where you can tap and scroll it.'});
  assert.equal(m.note({shown: false, reason: 'unsupported', host: 'x'}).kind, 'error');
  assert.equal(m.note({shown: false, reason: 'hidden', host: 'nas.lan'}).title, 'nas.lan');
  assert.equal(m.note({shown: false, reason: '', host: 'nas.lan'}).title, 'Opening nas.lan…');
  assert.equal(m.note({shown: false, reason: '', host: ''}).title, 'Opening the page…');
});

test('the bar says what a button did, and why one was turned down', () => {
  assert.deepEqual(plain(m.feedback('reload')), {kind: 'done', text: 'Reloading'});
  assert.deepEqual(plain(m.feedback('home')), {kind: 'done', text: 'Home page'});
  assert.deepEqual(plain(m.feedback('keyboard', new Error('Tap a text field in the page first'))),
    {kind: 'error', text: 'Tap a text field in the page first'});
  assert.equal(m.feedback('keyboard'), null, 'the keyboard opening speaks for itself');
  assert.equal(m.feedback('unknown'), null);
  assert.ok(m.FEEDBACK_MS >= 2000);
});
