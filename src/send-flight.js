import {reducedMotion} from './motion-system.js';

const rise = {duration: 330, easing: 'cubic-bezier(.48,.05,.34,1)'};
const shrink = {duration: 195, easing: 'cubic-bezier(.55,.25,.46,1)', fill: 'forwards'};
let active;

export function captureSendOrigin(form) {
  if (reducedMotion() || !form.animate) return;
  return form.getBoundingClientRect();
}

export function clearSendFlight() {
  active?.clear();
}

export function checkSendFlight() {
  if (!active) return;
  const {target, end, clear} = active;
  if (!target.isConnected) return clear();
  const rect = target.getBoundingClientRect();
  if (['x', 'y', 'width', 'height'].some(key => Math.abs(rect[key] - end[key]) > 1)) clear();
}

function backdropPart(parent, left, width, color, radius = '0') {
  const part = document.createElement('span');
  Object.assign(part.style, {
    position: 'absolute', insetBlock: '0', left: left + 'px', width: width + 'px',
    backgroundColor: color, borderRadius: radius, transformOrigin: 'left center',
  });
  parent.append(part);
  return part;
}

function copyStyles(from, to, properties) {
  const style = getComputedStyle(from);
  for (const property of properties) to.style[property] = style[property];
}

export function playSendFlight(target, origin, log) {
  clearSendFlight();
  if (!target || !origin?.width || reducedMotion()) return;

  const end = target.getBoundingClientRect();
  const bounds = log.getBoundingClientRect();
  if (end.y < bounds.top || end.bottom > bounds.bottom || end.width < 4 || !end.height) return;
  const style = getComputedStyle(target);
  const startHeight = Math.min(end.height, Math.max(1, origin.height - 12));
  const startY = origin.y + (origin.height - startHeight) / 2;
  const left = origin.left - end.left;
  const right = origin.right - end.right;

  const overlay = document.createElement('div');
  overlay.className = 'send-flight';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.inert = true;
  Object.assign(overlay.style, {
    left: end.x + 'px', top: end.y + 'px', width: end.width + 'px', height: end.height + 'px',
  });
  const visual = overlay.attachShadow({mode: 'closed'});

  // Move both rounded ends independently so a shrinking background keeps its corners.
  const cap = Math.min(22, (end.width - 2) / 2);
  const middleWidth = end.width - 2 * cap + 2;
  const leftCap = backdropPart(visual, 0, cap + 1, style.backgroundColor,
    `${style.borderTopLeftRadius} 0 0 ${style.borderBottomLeftRadius}`);
  const middle = backdropPart(visual, cap - 1, middleWidth, style.backgroundColor);
  const rightCap = backdropPart(visual, end.width - cap - 1, cap + 1, style.backgroundColor,
    `0 ${style.borderTopRightRadius} ${style.borderBottomRightRadius} 0`);

  // The fixed-width text travels with the left edge and keeps its line breaks.
  const text = target.cloneNode(true);
  Object.assign(text.style, {
    boxSizing: 'border-box', position: 'absolute', inset: '0',
    font: style.font, color: style.color, padding: style.padding,
    letterSpacing: style.letterSpacing, whiteSpace: style.whiteSpace,
    overflowWrap: style.overflowWrap, textAlign: style.textAlign, direction: style.direction,
  });
  for (const link of text.querySelectorAll('a')) {
    link.removeAttribute('href');
    Object.assign(link.style, {color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px'});
  }
  // Reserve the inline receipt's space so wrapped text lands on the same lines.
  const metadata = target.querySelector('.message-meta');
  const spacer = document.createElement('span');
  Object.assign(spacer.style, {
    float: 'right', margin: getComputedStyle(metadata).margin,
    width: metadata.offsetWidth + 'px', height: metadata.offsetHeight + 'px',
  });
  text.querySelector('.message-meta').replaceWith(spacer);
  text.querySelector('.bubble-content').style.display = 'flow-root';
  const quote = target.querySelector('.quote');
  if (quote) {
    const copy = text.querySelector('.quote');
    copyStyles(quote, copy, ['margin', 'padding', 'borderLeft', 'borderRadius', 'backgroundColor', 'font', 'overflow']);
    for (const child of copy.children) {
      const original = quote.querySelector(child.localName);
      copyStyles(original, child, ['display', 'font', 'color', 'margin', 'width', 'height',
        'borderRadius', 'objectFit', 'webkitLineClamp', 'webkitBoxOrient', 'overflow']);
    }
  }
  visual.append(text);
  document.body.append(overlay);

  const slide = (element, x, scale = 1) => element.animate([
    {transform: `translateX(${x}px) scaleX(${scale})`}, {transform: 'none'},
  ], shrink);
  const path = overlay.animate([
    {transform: `translateY(${startY - end.y}px) scaleY(${startHeight / end.height})`},
    {transform: 'none'},
  ], rise);
  const animations = [
    path, slide(leftCap, left), slide(rightCap, right), slide(text, left),
    slide(middle, left, Math.max(1, middleWidth + right - left) / middleWidth),
    target.animate([{opacity: 0}, {opacity: 0}], {...rise, fill: 'both'}),
  ];
  for (const detail of target.closest('.message').querySelectorAll('.message-meta,.message-actions')) {
    const opacity = getComputedStyle(detail).opacity;
    animations.push(detail.animate([{opacity: 0}, {opacity}], {
      delay: 220, duration: 110, easing: 'ease-out', fill: 'both',
    }));
  }
  const cleanup = new AbortController();
  const resize = new ResizeObserver(checkSendFlight);
  function clear() {
    active = undefined;
    cleanup.abort();
    resize.disconnect();
    overlay.remove();
    for (const animation of animations) animation.cancel();
  }
  active = {target, end, clear};
  resize.observe(log);
  log.addEventListener('scroll', checkSendFlight, {passive: true, signal: cleanup.signal});
  window.addEventListener('resize', clear, {signal: cleanup.signal});
  window.visualViewport?.addEventListener('resize', clear, {signal: cleanup.signal});
  window.visualViewport?.addEventListener('scroll', clear, {signal: cleanup.signal});
  const stopIfReduced = () => { if (reducedMotion()) clear(); };
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', stopIfReduced, {signal: cleanup.signal});
  document.addEventListener('visibilitychange', stopIfReduced, {signal: cleanup.signal});
  path.finished.then(() => { if (active?.clear === clear) clear(); }, () => {});
}
