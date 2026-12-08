// ComfyUI render monitor. Data comes from the connector ({at, workers, helpers}); sampler
// previews from a `live` stream per rendering worker, opened only while the view is on screen;
// finished images through the `images` route. Pure logic lives in model.js.
(() => {
  const M = globalThis.comfyModel, host = window.Dashledge, root = document.documentElement;
  const HELPER_GUIDE = 'https://github.com/dgruhin-hrizn/dashledge-helper#readme';
  const wall = document.querySelector('#workers'), detail = document.querySelector('#detail'), jobs = document.querySelector('#jobs');
  const notice = document.querySelector('#notice');
  const el = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), {className: cls, textContent: text});
  const gib = n => (n / 2 ** 30).toFixed(1);
  let data = null, failure = null, open = null, focus = null, hideTimer, layout = 'wide';
  let values = {}, settings = M.imageSettings(), theme = null, offered = '';

  function conceal() {
    clearTimeout(hideTimer);
    for (const c of cards) c.revealUntil = 0;
    draw();
  }
  function go(index) { conceal(); open = index; wall.hidden = index !== null; detail.hidden = index === null; draw(); }
  function focusOn(index) { conceal(); focus = index; draw(); }
  document.querySelector('#back').onclick = () => go(null);
  const refresh = () => host?.command('refresh').catch(() => {});

  // ---- One card per ComfyUI server ----
  function card(i) {
    const item = el('article'), head = el('div', 'heading'), name = el('h2'), badge = el('span', 'badge');
    const address = el('small', 'address'), expand = el('span', 'expand'), back = el('button', 'unfocus', '‹ Both servers');
    expand.setAttribute('aria-hidden', 'true'); back.type = 'button';
    head.append(name, address, badge, expand, back); head.setAttribute('role', 'button'); head.tabIndex = 0;
    const body = el('div', 'body'), preview = el('button', 'preview');
    preview.type = 'button'; preview.setAttribute('aria-pressed', 'false');
    const label = el('span', 'photo-label', 'LATEST OUTPUT'), hint = el('b', '', 'No preview');
    preview.append(el('i', 'shutter'), label, hint);
    const readings = el('div', 'readings'), node = el('strong'), step = el('small'), track = el('div', 'track');
    track.append(el('i'));
    const gpu = el('div', 'gpu'), queue = el('button', 'queue');
    queue.type = 'button';
    const load = el('span', 'gpu-load'), percent = el('b');
    load.hidden = true; load.append(percent);
    load.setAttribute('role', 'meter'); load.setAttribute('aria-valuemin', '0'); load.setAttribute('aria-valuemax', '100');
    const note = el('div', 'gpu-note'), noteText = el('span'), noteButton = el('button', 'note-action');
    noteButton.type = 'button'; note.append(noteText, noteButton); note.hidden = true;
    const problem = el('div', 'problem'), problemText = el('p'), problemButton = el('button', 'dl-button', 'Retry');
    problemButton.type = 'button'; problem.append(problemText, problemButton); problem.hidden = true;
    problemButton.onclick = e => { e.stopPropagation(); refresh(); };
    readings.append(node, step, track, problem, gpu, queue, note);
    const more = el('section', 'more'), moreList = el('div', 'more-list');
    more.append(el('h3', 'more-title', 'Queue'), moreList);
    body.append(preview, readings, more); item.append(head, body);
    queue.onclick = () => go(i);
    back.onclick = e => { e.stopPropagation(); focusOn(null); };
    // The heading and readings expand the card; tapping them again, or the button, goes back.
    item.onclick = e => {
      if (e.target.closest('button,.more')) return;
      if (focus === null && wall.dataset.count !== '2') return;
      focusOn(focus === i ? null : i);
    };
    head.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.onclick(e); } };
    preview.onclick = () => {
      const c = cards[i], pick = c.pick;
      if (!pick?.key) return;
      if (pick.policy === 'show') c.tapHidden = !c.tapHidden;
      else if (c.revealUntil > Date.now()) c.revealUntil = 0;
      else {
        if (document.hidden || open !== null) return;
        for (const other of cards) other.revealUntil = 0;
        c.revealUntil = Date.now() + 15000; clearTimeout(hideTimer); hideTimer = setTimeout(draw, 15000);
      }
      draw();
    };
    noteButton.onclick = e => {
      e.stopPropagation();
      const action = noteButton.dataset.action;
      if (action === 'pair') host?.openLink(HELPER_GUIDE).catch(() => {});
      else if (action === 'choose') host?.settings.open().catch(() => {});
      else if (action === 'retry') refresh();
    };
    return {item, more, moreList, name, address, badge, node, step, track, gpu, queue, preview, label, hint, head, load, percent,
      note, noteText, noteButton, problem, problemText, problemButton, pick: null, revealUntil: 0, tapHidden: false, img: null, want: null};
  }
  const cards = [card(0), card(1)];
  wall.append(...cards.map(c => c.item));

  // ---- Images ----
  // Swap in a new image only once it has loaded, so a live preview never blanks between frames.
  function show(c, key, kind, connection) {
    if (!key) { c.want = null; c.img?.remove(); c.img = null; return; }
    if (c.want === key) return;
    c.want = key;
    const url = kind === 'live' ? Promise.resolve(key) : host ? host.image(key, {connection}) : Promise.reject(new Error('No host'));
    url.then(src => {
      if (c.want !== key) return;
      const img = new Image();
      img.alt = kind === 'live' ? 'Image being generated' : 'Latest output';
      img.onload = () => { if (c.want !== key) return; c.img?.remove(); c.img = img; c.preview.append(img); };
      img.onerror = () => { if (c.want === key) c.want = null; };
      img.src = src;
    }, () => { if (c.want === key) c.want = null; });
  }

  // Live sampler previews: one stream per rendering server, only while the image could show.
  // At most two frames a second reach the page; older blob URLs are released.
  const live = [null, null];
  function wantsLive(w, i) {
    return !!w && w.status === 'Rendering' && settings.live !== 'hide' && M.previews(layout) && !document.hidden && open === null
      && (focus === null || focus === i);
  }
  function syncStreams() {
    const workers = data?.workers || [];
    for (let i = 0; i < 2; i++) {
      const w = workers[i], want = wantsLive(w, i), s = live[i];
      if (want && (!s || s.connection !== w.connection)) { if (s) closeLive(i); openLive(i, w); }
      else if (!want && s) closeLive(i);
      if (s?.frame && w?.active?.id && s.frame.id && s.frame.id !== w.active.id) { URL.revokeObjectURL(s.frame.url); s.frame = null; }
    }
  }
  function openLive(i, w) {
    const s = {connection: w.connection, handle: null, frame: null, pending: null, timer: 0, closed: false};
    live[i] = s;
    host?.stream.open('live', {}, {connection: w.connection}).then(handle => {
      if (s.closed) { handle.close(); return; }
      s.handle = handle;
      handle.onopen = () => handle.send(JSON.stringify({type: 'feature_flags', data: {observer: true, supports_preview_metadata: true}})).catch(() => {});
      handle.onmessage = e => {
        if (typeof e.data === 'string') return;
        const frame = M.decodeFrame(e.data);
        if (!frame) return;
        s.pending = frame;
        if (!s.timer) s.timer = setTimeout(() => paintLive(i, s), 500);
      };
      handle.onclose = () => { if (live[i] === s) { closeLive(i); } };
    }, () => { /* No stream (a limit, or an older Dashledge): the card shows the latest output. */ s.failed = true; });
  }
  function paintLive(i, s) {
    s.timer = 0;
    const frame = s.pending; s.pending = null;
    if (!frame || s.closed) return;
    const active = data?.workers?.[i]?.active?.id;
    if (frame.promptId && active && frame.promptId !== active) return;
    const old = s.frame;
    s.frame = {id: frame.promptId || active || null, url: URL.createObjectURL(new Blob([frame.bytes], {type: 'image/' + frame.type}))};
    // Keep the previous frame until the new one has loaded.
    if (old) setTimeout(() => URL.revokeObjectURL(old.url), 3000);
    draw();
  }
  function closeLive(i) {
    const s = live[i];
    if (!s) return;
    live[i] = null; s.closed = true; clearTimeout(s.timer);
    s.handle?.close();
    if (s.frame) setTimeout(() => URL.revokeObjectURL(s.frame.url), 3000);
  }

  function paintImage(c, i, w, stale) {
    const pick = M.pickImage(w, live[i]?.frame, settings, stale);
    // A new kind of image (live frame to finished output) asks again before it shows.
    if (c.pick?.kind !== pick.kind) { c.revealUntil = 0; c.tapHidden = false; }
    c.pick = pick;
    const visible = !!pick.key && M.previews(layout) && (pick.policy === 'show' ? !c.tapHidden : c.revealUntil > Date.now() && !document.hidden && open === null);
    c.item.dataset.images = settings.live === 'hide' && settings.output === 'hide' ? 'off' : M.imageHeld(w, settings, stale) ? 'held' : 'on';
    c.preview.disabled = !pick.key;
    c.preview.dataset.kind = pick.kind || '';
    c.label.textContent = pick.kind === 'live' ? 'GENERATING' : 'LATEST OUTPUT';
    c.hint.textContent = !pick.key ? 'No preview' : visible ? (pick.kind === 'live' ? 'Generating · tap to hide' : 'Tap to hide') : pick.policy === 'show' ? 'Tap to show' : 'Tap to reveal';
    c.preview.setAttribute('aria-pressed', String(visible));
    c.preview.setAttribute('aria-label', (pick.kind === 'live' ? 'Image being generated' : 'Latest output') + ', ' + c.hint.textContent);
    show(c, visible ? pick.key : null, pick.kind, w?.connection);
  }

  // ---- Hardware ----
  function memoryRow(label, total, free, kind) {
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(free)) return null;
    const used = Math.max(0, Math.min(total, total - free)), row = el('div', 'hw-meter');
    if (kind) row.dataset.kind = kind;
    const meter = el('meter'); meter.max = total; meter.value = used; meter.setAttribute('aria-label', label + ' used');
    row.append(el('span', '', label), meter, el('span', 'amount', gib(used) + ' / ' + gib(total) + ' GiB'));
    return row;
  }
  const extras = g => [Number.isFinite(g?.celsius) ? Math.round(g.celsius) + ' °C' : null, Number.isFinite(g?.watts) ? Math.round(g.watts) + ' W' : null].filter(Boolean);
  // Apple silicon: the chip as Apple names it with its tier, Metal, and one pool of unified memory.
  function applePanel(w, d, load, gpu) {
    const a = M.appleSilicon(w.apple, w.hardware, d, gpu), panel = el('section', 'accelerator'), head = el('div', 'accelerator-head');
    panel.dataset.vendor = 'Apple';
    // The Apple mark is a character only Apple's fonts draw: elsewhere the panel names Apple.
    if (/Mac/.test(navigator.platform)) { const mark = el('span', 'apple-mark', '\uf8ff'); mark.setAttribute('role', 'img'); mark.setAttribute('aria-label', 'Apple'); head.append(mark); }
    else head.append(el('b', 'gpu-vendor', 'Apple'));
    if (a.os) head.append(el('span', 'apple-os', a.os));
    head.append(el('span', 'metal-badge', a.metal));
    if (load) head.append(load);
    const title = el('h3', 'chip');
    if (a.family) { title.append(el('span', 'chip-family', a.family)); if (a.tier) title.append(' ', el('span', 'chip-tier', a.tier)); }
    else title.textContent = a.chip;
    panel.append(head, title);
    const details = [...a.details, ...extras(gpu)];
    if (details.length) panel.append(el('small', 'runtime', details.join(' · ')));
    for (const row of [a.memory && memoryRow('Unified memory', a.memory.total, a.memory.total - a.memory.used, 'unified'),
      a.gpuMemory && memoryRow('GPU memory', a.gpuMemory.total, a.gpuMemory.total - a.gpuMemory.used, 'gpu')]) if (row) panel.append(row);
    return panel;
  }
  function devicePanel(w, d, load, gpu) {
    if (String(d.type).toLowerCase() === 'mps' || /^mps$/i.test(String(d.name || '').trim())) return applePanel(w, d, load, gpu);
    const a = M.accelerator(d, w.hardware), panel = el('section', 'accelerator'), head = el('div', 'accelerator-head');
    panel.dataset.vendor = a.vendor;
    // NVIDIA and CUDA show their own marks, as the bundled widget did; the others their names.
    if (a.vendor === 'NVIDIA') { const logo = el('span', 'nvidia'); logo.setAttribute('role', 'img'); logo.setAttribute('aria-label', 'NVIDIA'); head.append(logo); }
    else if (a.vendor) head.append(el('b', 'gpu-vendor', a.vendor));
    if (a.backend === 'CUDA') {
      const badge = el('span', 'cuda-badge'), logo = el('img');
      logo.alt = 'CUDA'; logo.src = 'cuda.jpg'; logo.onerror = () => logo.remove();
      badge.append(el('span', '', 'CUDA'), logo); head.append(badge);
    }
    else if (a.backend) head.append(el('span', 'backend-badge', a.backend));
    if (load) head.append(load);
    panel.append(head, el('h3', '', a.model));
    const metadata = [a.index != null ? 'Device ' + a.index : null, a.allocator, w.hardware?.torch ? 'Torch ' + w.hardware.torch : null, ...extras(gpu)].filter(Boolean);
    if (metadata.length) panel.append(el('small', 'runtime', metadata.join(' · ')));
    const vram = a.vendor === 'AMD' || a.vendor === 'Intel' ? 'GPU RAM' : 'VRAM';
    for (const row of [memoryRow(vram, d.total, d.free), memoryRow('Host RAM', w.hardware?.ram, w.hardware?.ramFree)]) if (row) panel.append(row);
    return panel;
  }

  // ---- Drawing ----
  const statusOf = (w, stale, load) => (stale ? 'Last reading' : w.status === 'Idle' && !w.active && load?.percent > 5 ? 'Rendering' : w.status || 'Connecting');
  function draw() {
    const workers = data?.workers || [], helpers = data?.helpers || [], now = Date.now();
    const stale = !!data && now - data.at > 45000;
    const shown = Math.max(1, Math.min(cards.length, workers.length));
    const matches = workers.map((w, i) => M.helperFor(w, helpers, values['gpu' + (i + 1)] || ''));
    const loads = workers.map((w, i) => (stale ? null : M.gpuLoad(w, matches[i].helper, now)));
    const rendering = workers.filter((w, i) => statusOf(w, stale, loads[i]) === 'Rendering').length;
    document.querySelector('#summary').textContent = !data ? 'Connecting' : stale ? 'Last reading'
      : rendering + ' rendering · ' + workers.reduce((n, w) => n + (w.queued || 0), 0) + ' queued';
    syncNotice(workers);
    if (focus !== null && (shown < 2 || focus >= shown)) focus = null;
    wall.dataset.count = String(focus === null ? shown : 1);
    if (focus === null) delete wall.dataset.focus; else wall.dataset.focus = 'on';
    cards.forEach((c, i) => {
      const focused = focus === i, w = workers[i] || {status: 'Connecting'}, j = w.active, match = matches[i] || {helper: null, how: 'none'};
      const old = !stale && w.status === 'Connecting' && !!w.savedAt;
      c.item.hidden = i >= shown || (focus !== null && !focused) || (!!data && !workers.length);
      c.item.classList.toggle('focused', focused);
      c.head.setAttribute('aria-expanded', String(focused));
      const load = loads[i] || null, status = old ? 'Last reading' : statusOf(w, stale, load), busy = status === 'Rendering' && !j;
      c.load.hidden = !load;
      if (load) {
        c.load.style.setProperty('--load', load.percent + '%'); c.percent.textContent = Math.round(load.percent) + '%';
        c.load.setAttribute('aria-valuenow', String(Math.round(load.percent)));
        c.load.title = 'GPU load via ' + load.source;
        c.load.setAttribute('aria-label', 'GPU load ' + Math.round(load.percent) + '% via ' + load.source);
      }
      c.name.textContent = w.name || 'Server ' + (i + 1);
      c.item.dataset.state = stale || old ? 'Stale' : status;
      c.address.textContent = w.host || '';
      c.badge.textContent = status;
      c.node.textContent = j?.node || (j ? 'Workflow running' : busy ? 'Rendering' : w.status === 'Idle' ? 'Ready to render'
        : w.status === 'Offline' ? (w.errorKind === 'auth' ? 'Token refused' : 'Server unreachable') : old ? 'Reconnecting' : 'Awaiting queue');
      const p = j?.progress;
      c.step.textContent = p ? 'Node step ' + p[0] + ' of ' + p[1] : j ? j.steps + ' workflow nodes' : busy ? 'GPU activity outside the queue' : '';
      c.track.firstChild.style.width = p ? Math.min(100, 100 * p[0] / p[1]) + '%' : '0%';
      c.track.hidden = !j && !busy;
      c.track.classList.toggle('indeterminate', busy);
      // A server that failed says why, and offers Retry.
      const offline = w.status === 'Offline' && !stale;
      c.problem.hidden = !offline;
      if (offline) c.problemText.textContent = w.errorKind === 'auth' ? w.error + ' Check its token in Settings › Connections.' : w.error || 'ComfyUI didn’t answer.';
      const roomy = M.roomy(layout), devices = w.devices || [], gpu = match.helper?.gpus?.[0] || null;
      const signature = JSON.stringify([devices, w.hardware, w.apple, gpu && {...gpu, load: 0}, roomy]);
      if (c.gpu.dataset.devices !== signature) {
        c.gpu.dataset.devices = signature;
        c.gpu.replaceChildren(...devices.map((d, index) => devicePanel(w, d, roomy && index === 0 ? c.load : null, index === 0 ? gpu : null)));
      }
      // Without the hardware bay, the GPU-load ring sits in the server's heading.
      if ((!devices.length || !roomy) && c.load.parentElement !== c.head) c.head.append(c.load);
      // Say why there is no GPU load, and what fixes it.
      const hint = stale ? null : M.gpuHint(w, match, load);
      c.note.hidden = !hint;
      if (hint) {
        c.noteText.textContent = hint.text;
        c.noteButton.hidden = !hint.action;
        c.noteButton.dataset.action = hint.action || '';
        c.noteButton.textContent = hint.action === 'pair' ? 'Pair Host Helper' : hint.action === 'choose' ? 'Choose' : 'Retry';
      }
      c.queue.textContent = 'View queue';
      c.queue.dataset.count = w.queued ?? '—';
      c.queue.setAttribute('aria-label', 'View ' + c.name.textContent + ' queue, ' + (w.queued ?? 'unknown') + ' pending');
      c.head.setAttribute('aria-label', focused ? 'Back to both servers from ' + c.name.textContent : 'Show ' + c.name.textContent + ' across the whole widget');
      if (shown < 2) { c.head.removeAttribute('role'); c.head.tabIndex = -1; } else { c.head.setAttribute('role', 'button'); c.head.tabIndex = 0; }
      paintImage(c, i, w, stale || old);
      if (focused) { const top = c.moreList.scrollTop; c.moreList.replaceChildren(...queueRows(w)); c.moreList.scrollTop = top; }
    });
    if (open !== null) {
      const w = workers[open] || {}, top = jobs.scrollTop;
      detail.querySelector('h2').textContent = (w.name || 'Server') + ' · Queue';
      jobs.replaceChildren(...queueRows(w)); jobs.scrollTop = top;
    }
    syncStreams();
  }
  // The whole view's state when there's no server to show: connecting, the connector failed, or
  // the placement holds only Host Helper connections.
  function syncNotice(workers) {
    let kind = null, text = '';
    if (failure && !data) { kind = 'dl-error'; text = failure; }
    else if (!data) { kind = 'dl-loading'; text = 'Connecting to ComfyUI'; }
    else if (!workers.length) { kind = 'dl-empty'; text = 'Add a ComfyUI server connection to this placement. Host Helper connections only add GPU load.'; }
    notice.hidden = !kind;
    notice.className = kind || '';
    notice.querySelector('p').textContent = text;
    const b = notice.querySelector('button');
    b.hidden = kind === 'dl-loading' || !kind;
    b.textContent = kind === 'dl-empty' ? 'Open settings' : 'Retry';
  }
  notice.querySelector('button').onclick = () => notice.className === 'dl-empty' ? host.settings.open() : refresh();
  // A server's running, queued and recent jobs, for the queue view and an expanded card.
  function queueRows(w) {
    const entries = [];
    function line(label, id, info) {
      const r = el('div', 'row');
      r.append(el('b', '', label), el('code', '', String(id).slice(0, 8)), el('small', '', info));
      entries.push(r);
    }
    if (w.active) line('Running', w.active.id, w.active.node || 'Workflow');
    for (const [i, j] of (w.pending || []).entries()) line('Queued ' + (i + 1), j.id, j.steps + ' nodes');
    if (w.queued > (w.pending?.length || 0)) entries.push(el('small', '', w.queued - w.pending.length + ' more queued'));
    for (const j of w.recent || []) line('Recent', j.id, j.status);
    return entries.length ? entries : [el('p', '', w.error || 'No jobs recorded')];
  }

  // Lay out for the section's size in reference px.
  const scale = () => Number(getComputedStyle(root).getPropertyValue('--px-scale')) || 1;
  function relayout() {
    const next = M.layoutFor(innerWidth / scale(), innerHeight / scale());
    if (next === layout && root.dataset.layout) return;
    layout = next; root.dataset.layout = next; root.classList.toggle('compact', !M.roomy(next));
    draw();
  }
  new ResizeObserver(relayout).observe(root);
  relayout();

  // Offer the paired helpers for the gpu1 and gpu2 settings, when the list changes.
  function offerHelpers() {
    const options = M.helperOptions(data?.helpers);
    const signature = JSON.stringify(options);
    if (!host || signature === offered) return;
    offered = signature;
    host.settings.offer('gpu1', options).catch(() => {});
    host.settings.offer('gpu2', options).catch(() => {});
  }
  function applyTheme() { root.dataset.mode = M.themeMode(values, theme); }

  if (host) {
    host.subscribe(state => {
      theme = state.theme;
      if (state.settings) { values = state.settings; settings = M.imageSettings(values); }
      applyTheme(); relayout(); draw();
    });
    host.onData(({data: d, error}) => {
      failure = error || null;
      if (d && Array.isArray(d.workers)) { data = d; offerHelpers(); }
      draw();
    });
    host.settings.onRefresh(refresh);
  }
  applyTheme();
  window.addEventListener('blur', conceal);
  window.addEventListener('pagehide', conceal);
  document.addEventListener('visibilitychange', () => { if (document.hidden) conceal(); else draw(); });
  // Fresh and stale readings age on their own; a slow tick keeps them honest.
  setInterval(draw, 5000);
})();
