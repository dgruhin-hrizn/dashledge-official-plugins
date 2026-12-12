// Web page: the view's pure logic, tested by tests/webpage.test.mjs. Dashledge lays the page
// itself over this view on the Edge (the `webview` capability); the view draws what sits
// under it (a note when the page can't show) and, if the placement wants them, its controls:
// a bar along the bottom, or the same buttons in a column down the right edge.
var WebpageModel = (() => {
  const RELOADS = {'1': 1, '5': 5, '15': 15, '60': 60};
  // How often to reload the page, in milliseconds, or 0 for never.
  const reloadMs = value => (RELOADS[String(value)] || 0) * 60000;
  // The zoom Dashledge applies to the page: the setting's percent, kept to 50–200.
  const zoom = value => {
    const percent = Number(value);
    return Number.isFinite(percent) ? Math.min(200, Math.max(50, Math.round(percent))) / 100 : 1;
  };
  // Where the placement's controls go beside the page: 'bar' along the bottom, 'side' down the
  // right edge, or 'none'.
  const chrome = controls => controls === 'none' ? 'none' : controls === 'side' ? 'side' : 'bar';
  // What to leave uncovered beside the page, in the view's CSS pixels: the bar's height under
  // it, or its width to the right.
  const insets = (shows, size) => {
    const px = Math.max(0, Math.round(size));
    if (shows === 'bar') return {bottom: px, right: 0};
    if (shows === 'side') return {bottom: 0, right: px};
    return {};
  };
  // The note under the page, for each reason it isn't showing. `null` while it shows.
  function note(state) {
    const host = state.host || '';
    if (state.shown) return null;
    switch (state.reason) {
      case 'address':
        return {kind: 'empty', title: 'Choose a page to show', detail: 'Type the address of a dashboard, status page or admin page.', action: 'Choose page'};
      case 'edge':
        return {kind: 'info', title: host, detail: 'This page shows on the Edge, where you can tap and scroll it.'};
      case 'unsupported':
        return {kind: 'error', title: 'Web pages aren’t available here yet', detail: 'Dashledge shows web pages on macOS and Windows.'};
      case 'hidden':
        return {kind: 'info', title: host, detail: ''};
      default:
        return {kind: 'loading', title: host ? 'Opening ' + host + '…' : 'Opening the page…', detail: ''};
    }
  }
  // What the bar says for a moment after one of its buttons, in place of the page's host:
  // the page often looks the same afterwards (a reload, Home on the home page), and a
  // refusal (no text field focused, a reload too soon) would otherwise pass unseen.
  const DONE = {back: 'Back', forward: 'Forward', home: 'Home page', reload: 'Reloading', escape: 'Esc sent'};
  function feedback(action, error) {
    if (error) return {kind: 'error', text: String(error.message || error) || 'That didn’t work'};
    return DONE[action] ? {kind: 'done', text: DONE[action]} : null;
  }
  const FEEDBACK_MS = 2500;
  return {reloadMs, zoom, chrome, insets, note, feedback, FEEDBACK_MS};
})();
