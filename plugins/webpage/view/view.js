// Web page view. Dashledge shows the page over this view on the Edge; the view asks for it,
// keeps the zoom, reload and controls in step with the placement's settings, and runs them.
(() => {
  const M = WebpageModel, $ = id => document.getElementById(id);
  const D = window.Dashledge;
  let settings = {}, page = D.webview.state, reloadTimer = 0, shownKey = '', said = null, sayTimer = 0;

  function place() {
    const shows = M.chrome(settings.controls);
    $('bar').hidden = shows === 'none';
    $('page').dataset.chrome = shows;
    const box = $('bar').getBoundingClientRect();
    const size = shows === 'bar' ? box.height : shows === 'side' ? box.width : 0;
    const key = JSON.stringify([shows, size, settings.zoom]);
    if (key === shownKey) return;
    shownKey = key;
    D.webview.show({insets: M.insets(shows, size), zoom: M.zoom(settings.zoom)}).catch(error => console.warn('Web page:', error.message));
  }

  function draw() {
    const note = M.note(page);
    const under = $('under');
    under.hidden = !note;
    const where = $('where');
    where.textContent = said ? said.text : page.host || '';
    if (said) where.dataset.status = said.kind; else delete where.dataset.status;
    $('direct').hidden = !page.direct;
    if (!note) return;
    under.dataset.kind = note.kind;
    $('noteTitle').textContent = note.title;
    $('noteDetail').textContent = note.detail;
    $('noteDetail').hidden = !note.detail;
    $('noteAction').hidden = !note.action;
    $('noteAction').textContent = note.action || '';
  }

  function schedule() {
    clearInterval(reloadTimer);
    const every = M.reloadMs(settings.reload);
    if (every) reloadTimer = setInterval(() => { if (page.shown) D.webview.reload().catch(() => {}); }, every);
  }

  // Say in the bar what a button did, or why Dashledge turned it down, for a moment.
  // Down the right edge there's no room for the words, so the button itself turns red when
  // Dashledge turned it down.
  let saidBy = null;
  function say(next, id) {
    clearTimeout(sayTimer);
    if (saidBy) delete saidBy.dataset.status;
    said = next;
    saidBy = next && id ? $(id) : null;
    if (saidBy) saidBy.dataset.status = next.kind;
    draw();
    if (next) sayTimer = setTimeout(() => { said = null; if (saidBy) delete saidBy.dataset.status; saidBy = null; draw(); }, M.FEEDBACK_MS);
  }
  const act = (id, run) => $(id).addEventListener('click', () => run().then(
    () => say(M.feedback(id), id),
    error => say(M.feedback(id, error), id)));
  act('back', () => D.webview.back());
  act('forward', () => D.webview.forward());
  act('home', () => D.webview.home());
  act('reload', () => D.webview.reload());
  act('escape', () => D.webview.escape());
  act('keyboard', () => D.webview.keyboard());
  $('noteAction').addEventListener('click', () => D.settings.open().catch(error => console.warn('Web page:', error.message)));

  D.subscribe(state => {
    const next = state.settings || {};
    const changed = JSON.stringify(next) !== JSON.stringify(settings);
    settings = next;
    document.documentElement.dataset.mode = state.theme?.mode || 'dark';
    if (!changed) return;
    place(); schedule();
  });
  D.webview.onChange(state => { page = state; draw(); });
  const resized = new ResizeObserver(() => { shownKey = ''; place(); });
  resized.observe($('bar'));
  draw();
})();
