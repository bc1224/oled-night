import {paintedSample} from './painted-contrast.mjs';

export function promoFrameProbe() {
  const r = document.getElementById('promo').getBoundingClientRect();
  return { x: r.right - 3, y: r.top + 3, outside: r.right + 12, dpr: devicePixelRatio };
}

export function promoFramePaint(bytes, probe, label) {
  const inside = paintedSample(bytes, probe.x * probe.dpr, probe.y * probe.dpr), outside = paintedSample(bytes, probe.outside * probe.dpr, probe.y * probe.dpr);
  return [{ name: label + ' / Short payment message frame shows the page behind it, not a gray box', ok: !!inside && !!outside && inside.every((v, i) => Math.abs(v - outside[i]) <= 1), detail: JSON.stringify({ inside, outside }) }];
}
