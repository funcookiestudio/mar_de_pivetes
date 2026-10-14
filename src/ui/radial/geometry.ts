export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// Constantes e Geometria Low-Poly Pirata
export const NS = 'http://www.w3.org/2000/svg';
export const OL = '#231009';
export const TAU = Math.PI * 2;

export const R_DEAD = 10;
export const R_SUB_IN = 26;
export const R_SUB_OUT = 20;

export const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function getSubTabs(it: any): any[] | null {
  if (!it || it.disabled) return null;
  const subs = typeof it.subTabs === 'function' ? it.subTabs : it.subTabs;
  return subs && subs.length ? subs : null;
}

export function hasSubs(it: any): boolean {
  const subs = getSubTabs(it);
  return !!(subs && subs.length > 0);
}

export function getSubTabAngles(itemIndex: number, totalItems: number, item: any): number[] {
  const subs = getSubTabs(item);
  if (!subs || !subs.length || totalItems <= 0) return [];
  const numSubs = subs.length;
  const isFullCircle = item.subRingMode === 'fullCircle';
  const step = TAU / totalItems;
  const fanSpan = isFullCircle ? TAU : Math.min(0.27 * numSubs, step * 1.6);
  const sw = fanSpan / numSubs;

  if (isFullCircle) {
    return subs.map((_: any, j: number) => (j * sw) % TAU);
  } else {
    const centerAng = itemIndex * step;
    return subs.map((_: any, j: number) => {
      const a = centerAng + ((j + 0.5) / numSubs - 0.5) * fanSpan;
      return (a % TAU + TAU) % TAU;
    });
  }
}

export function resolveStickSelection(
  jdx: number,
  jdy: number,
  items: any[],
  prev: { index: number; sub: number; ring: boolean }
): { index: number; sub: number; ring: boolean } {
  const dist = Math.hypot(jdx, jdy);
  if (dist < R_DEAD || !items.length) {
    return { index: -1, sub: -1, ring: false };
  }

  const ang = (Math.atan2(jdy, jdx) + Math.PI / 2 + TAU) % TAU;
  const ring = prev.ring ? dist >= R_SUB_OUT : dist >= R_SUB_IN;

  // No anel externo o item principal fica travado
  const locked = ring && prev.index >= 0 && hasSubs(items[prev.index]);
  const index = locked
    ? prev.index
    : Math.round(ang / (TAU / items.length)) % items.length;

  let sub = -1;
  if (ring && hasSubs(items[index])) {
    let best = Infinity;
    getSubTabAngles(index, items.length, items[index]).forEach((c, j) => {
      const d = Math.abs(angDiff(ang, c));
      if (d < best) {
        best = d;
        sub = j;
      }
    });
  }
  return { index, sub, ring };
}
