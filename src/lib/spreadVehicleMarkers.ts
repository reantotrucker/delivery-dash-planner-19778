interface PixelPoint { x: number; y: number }

/** Display-only offsets; the caller keeps the original GPS coordinates. */
export function spreadVehicleMarkers(points: PixelPoint[]): PixelPoint[] {
  const overlaps = (a: PixelPoint, b: PixelPoint) =>
    Math.abs(a.x - b.x) < 120 && Math.abs(a.y - b.y) < 64;
  const visited = new Set<number>();
  const placed: PixelPoint[] = [];
  const result = points.map((p) => ({ ...p }));
  points.forEach((_, start) => {
    if (visited.has(start)) return;
    const group = [start];
    visited.add(start);
    for (let i = 0; i < group.length; i++) {
      points.forEach((p, index) => {
        if (!visited.has(index) && overlaps(points[group[i]], p)) {
          visited.add(index);
          group.push(index);
        }
      });
    }
    const center = {
      x: group.reduce((sum, index) => sum + points[index].x, 0) / group.length,
      y: group.reduce((sum, index) => sum + points[index].y, 0) / group.length,
    };
    group.forEach((index, slot) => {
      let candidate = points[index];
      if (group.length > 1 || placed.some((p) => overlaps(p, candidate))) {
        const baseRadius = Math.max(80, group.length * 130 / (2 * Math.PI));
        let attempt = 0;
        do {
          const angle = -Math.PI / 2 + (slot / group.length) * 2 * Math.PI + attempt * Math.PI / 4;
          const radius = baseRadius + Math.floor(attempt / 8) * 80;
          candidate = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
          attempt++;
        } while (placed.some((p) => overlaps(p, candidate)));
      }
      result[index] = candidate;
      placed.push(candidate);
    });
  });
  return result;
}