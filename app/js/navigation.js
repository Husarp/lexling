// Hash links create new browser entries. Store whether each entry has an app
// screen behind it so Back and Forward both restore the correct behavior.
export function recordRoute(hasPrevious, previousHash) {
  const { history } = window;
  if (history.state?.lexlingBack === undefined) {
    history.replaceState({ ...history.state, lexlingBack: hasPrevious, previousHash }, '');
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

export function exitGame(hash) {
  const { history } = window;
  const useMenuFallback = () => history.replaceState({ ...history.state, lexlingBack: false, previousHash: undefined }, '');
  if (history.state?.lexlingBack && history.state.previousHash === hash) {
    window.addEventListener('hashchange', () => {
      if (location.hash === hash && !['', '#/'].includes(history.state?.previousHash)) useMenuFallback();
    }, { once: true });
    history.back();
  } else {
    // A game opened outside its list still exits to that list, whose Back goes to the menu.
    useMenuFallback();
    replaceRoute(hash);
  }
}
