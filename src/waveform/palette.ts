// Canvas colours come from the page's CSS custom properties. Those use light-dark(), which only resolves on a real
// element, so each colour is read from a hidden probe element's computed `color`.
export const PAL_KEYS = ['ink', 'mu', 'ln', 'pn', 'tint', 'one', 'scl', 'ok', 'red', 'sel', 'grp'] as const;
export type Palette = Record<(typeof PAL_KEYS)[number], string>;

let probe: HTMLElement | null = null;

export function readPalette(): Palette {
  if (!probe || !probe.isConnected) {
    probe = document.createElement('div');
    probe.hidden = true;
    probe.setAttribute('aria-hidden', 'true');
    for (const k of PAL_KEYS) {
      const i = document.createElement('i');
      i.dataset.k = k;
      i.style.color = `var(--${k})`;
      probe.append(i);
    }
    document.body.append(probe);
  }
  const o = {} as Palette;
  for (const s of probe.children) o[(s as HTMLElement).dataset.k as keyof Palette] = getComputedStyle(s).color;
  return o;
}
