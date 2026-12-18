export type LabelBand = { top: number; bottom: number };

// Keep labels within the pane and preserve a minimum separation.
export function spreadLabels(anchors: number[], top: number, bottom: number, gap: number) {
  const centers: number[] = [];
  for (const anchor of anchors) {
    centers.push(Math.max(top, Math.min(bottom, anchor), (centers.at(-1) ?? top - gap) + gap));
  }
  let ceiling = bottom;
  for (let i = centers.length - 1; i >= 0; i--) {
    centers[i] = Math.min(centers[i], ceiling);
    ceiling = centers[i] - gap;
  }
  return centers;
}

// Position captions have priority. Each drawing claims the nearest free slot.
export function placeDrawingLabels(anchors: readonly { id: string; y: number }[], height: number, reserved: readonly LabelBand[]) {
  const margin = 11;
  const inset = Math.min(52, Math.max(0, height - anchors.length * margin * 2));
  let free: LabelBand[] = [{ top: inset + margin, bottom: height - margin }];
  function reserve(top: number, bottom: number) {
    free = free.flatMap(slot => {
      if (top >= slot.bottom || bottom <= slot.top) return [slot];
      const remaining: LabelBand[] = [];
      if (slot.top <= top) remaining.push({ top: slot.top, bottom: top });
      if (slot.bottom >= bottom) remaining.push({ top: bottom, bottom: slot.bottom });
      return remaining;
    });
  }
  for (const band of reserved) reserve(band.top - margin, band.bottom + margin);

  const result = new Map<string, number>();
  for (const { id, y } of anchors) {
    if (!Number.isFinite(y) || y < 0 || y > height) continue;
    let center: number | undefined;
    for (const { top, bottom } of free) {
      if (top > bottom) continue;
      const candidate = Math.max(top, Math.min(bottom, y));
      if (center === undefined || Math.abs(candidate - y) < Math.abs(center - y)) center = candidate;
    }
    if (center === undefined) break;
    result.set(id, center);
    reserve(center - margin * 2, center + margin * 2);
  }
  // Keep the captions in price order even when they had to compete for the same slot.
  const ordered = anchors.filter(({ id }) => result.has(id)).sort((a, b) => a.y - b.y);
  const centers = [...result.values()].sort((a, b) => a - b);
  return new Map(ordered.map(({ id }, index) => [id, centers[index]]));
}
