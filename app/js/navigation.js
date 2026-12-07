// Hash links create new browser entries. Store whether each entry has an app
// screen behind it so Back and Forward both restore the correct behavior.
export function recordRoute(hasPrevious) {
  const { history } = window;
  if (history.state?.lexlingBack === undefined) {
    history.replaceState({ ...history.state, lexlingBack: hasPrevious }, '');
  }
}

export function replaceRoute(hash) {
  const state = window.history?.state;
  location.replace(hash);
  if (state != null) window.history.replaceState(state, '');
}

export function back(fallback) {
  if (window.history.state?.lexlingBack) window.history.back();
  else if (fallback) replaceRoute(fallback);
  else return false;
  return true;
}
