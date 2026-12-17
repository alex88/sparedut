/** Tessellate long spans between tailoring rings before displacing the fabric.
 * Keep the original seams, radii and UV boundaries, including turned hems. */
export function subdivide<T extends (number | undefined)[]>(rings: T[], axis: number, spacing: number): T[] {
  const out: T[] = []
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1]
    const b = rings[i]
    out.push(a)
    const n = Math.ceil(Math.abs(b[axis]! - a[axis]!) / spacing)
    for (let j = 1; j < n; j++) {
      const row = []
      const t = j / n
      for (let k = 0; k < Math.max(a.length, b.length); k++) {
        const x = a[k] ?? 0
        const y = b[k] ?? 0
        row.push(x + (y - x) * t)
      }
      out.push(row as T)
    }
  }
  out.push(rings[rings.length - 1])
  return out
}
