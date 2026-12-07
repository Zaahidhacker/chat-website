import {reducedMotion} from './motion-system.js';

const rise = {duration: 330, easing: 'cubic-bezier(.48,.05,.34,1)'};
const shrink = {duration: 195, easing: 'cubic-bezier(.55,.25,.46,1)', fill: 'forwards'};
let active;

export function captureSendOrigin(form) {
  if (reducedMotion() || !form.animate) return;
  return {form, rect: form.getBoundingClientRect()};
}

export function clearSendFlight() {
  active?.clear();
}

export function checkSendFlight() {
  active?.align();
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

export function playSendFlight(target, source, log) {
  clearSendFlight();
  if (!target || !source?.rect.width || reducedMotion()) return;

  const origin = source.rect;
  const composer = source.form.getBoundingClientRect();
  const end = target.getBoundingClientRect();
  if (end.width < 4 || !end.height || end.height > log.clientHeight) return;
  const style = getComputedStyle(target);
  const startHeight = Math.min(end.height, Math.max(1, origin.height - 12));
  const startY = composer.bottom - (origin.height + startHeight) / 2;
  const left = composer.left - end.left;
  const right = composer.right - end.right;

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
  const options = {passive: true, signal: cleanup.signal};
  let frame = 0, previousX = 0, previousY = 0;
  function align() {
    if (!target.isConnected) return clear();
    // The keyboard and browser chrome can move the conversation during a send.
    // Update the flight's position independently of its running keyframes.
    const rect = target.getBoundingClientRect();
    const x = rect.right - end.right, y = rect.bottom - end.bottom;
    if (x === previousX && y === previousY) return;
    previousX = x;
    previousY = y;
    overlay.style.translate = `${x}px ${y}px`;
  }
  function scheduleAlign() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      align();
    });
  }
  const resize = new ResizeObserver(align);
  function clear() {
    active = undefined;
    cleanup.abort();
    resize.disconnect();
    cancelAnimationFrame(frame);
    overlay.remove();
    for (const animation of animations) animation.cancel();
  }
  active = {align, clear};
  resize.observe(log);
  resize.observe(target);
  log.addEventListener('scroll', scheduleAlign, options);
  window.addEventListener('resize', scheduleAlign, options);
  window.visualViewport?.addEventListener('resize', scheduleAlign, options);
  window.visualViewport?.addEventListener('scroll', scheduleAlign, options);
  const stopIfReduced = () => { if (reducedMotion()) clear(); };
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', stopIfReduced, {signal: cleanup.signal});
  document.addEventListener('visibilitychange', stopIfReduced, {signal: cleanup.signal});
  path.finished.then(() => { if (active?.clear === clear) clear(); }, () => {});
}
