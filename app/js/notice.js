const noticeAnimations = new WeakMap();
export function animateNotice(element, visible, done = () => {}) {
  const previous = noticeAnimations.get(element);
  if (previous) { noticeAnimations.delete(element); previous.cancel(); }
  if (!element.animate) { done(); return; }
  element.style.pointerEvents = visible ? '' : 'none';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
  const offscreen = { transform: `translateY(${-element.getBoundingClientRect().bottom - 1}px)`, opacity: 0 };
  const onscreen = { transform: 'translateY(0)', opacity: 1 };
  const animation = element.animate(visible ? [offscreen, onscreen] : [onscreen, offscreen],
    { duration: 220, easing: 'ease-in-out', fill: 'both' });
  noticeAnimations.set(element, animation);
  animation.onfinish = () => {
    if (noticeAnimations.get(element) !== animation) return;
    noticeAnimations.delete(element);
    animation.cancel();
    done();
  };
}
