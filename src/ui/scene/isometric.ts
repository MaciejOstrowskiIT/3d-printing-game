const TW = 32, TH = 16, OX = 160, OY = 70;
type P = [number, number];
export const iso = (gx: number, gy: number, z = 0): P => [OX + ((gx - gy) * TW) / 2, OY + ((gx + gy) * TH) / 2 - z];
export const pts = (a: P[]) => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');

export function cub(gx: number, gy: number, w: number, d: number, h: number, z: number, top: string, lf: string, rt: string) {
  const A = iso(gx, gy, z + h), B = iso(gx + w, gy, z + h), C = iso(gx + w, gy + d, z + h), D = iso(gx, gy + d, z + h);
  const B0 = iso(gx + w, gy, z), C0 = iso(gx + w, gy + d, z), D0 = iso(gx, gy + d, z);
  return `<polygon points="${pts([D, C, C0, D0])}" fill="${lf}"/><polygon points="${pts([B, C, C0, B0])}" fill="${rt}"/><polygon points="${pts([A, B, C, D])}" fill="${top}"/>`;
}
