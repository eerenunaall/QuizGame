/**
 * Hashed uniform grid for broad-phase queries on an unbounded plane.
 * Rebuilt every tick with a counting sort — O(n), zero allocation after construction.
 */
export class SpatialHash {
  readonly cell: number;
  private readonly buckets: number;
  private readonly mask: number;
  private readonly start: Int32Array;
  private readonly count: Int32Array;
  private items: Int32Array;
  private keys: Int32Array;
  private n = 0;

  constructor(cellSize: number, capacity: number, bucketsPow2 = 4096) {
    this.cell = cellSize;
    this.buckets = bucketsPow2;
    this.mask = bucketsPow2 - 1;
    this.start = new Int32Array(bucketsPow2 + 1);
    this.count = new Int32Array(bucketsPow2);
    this.items = new Int32Array(capacity);
    this.keys = new Int32Array(capacity);
  }

  private key(cx: number, cy: number): number {
    return (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & this.mask;
  }

  rebuild(xs: Float32Array, ys: Float32Array, n: number): void {
    if (n > this.items.length) {
      this.items = new Int32Array(n * 2);
      this.keys = new Int32Array(n * 2);
    }
    this.n = n;
    this.count.fill(0);
    const inv = 1 / this.cell;
    for (let i = 0; i < n; i++) {
      const k = this.key(Math.floor(xs[i] * inv), Math.floor(ys[i] * inv));
      this.keys[i] = k;
      this.count[k]++;
    }
    let acc = 0;
    for (let b = 0; b < this.buckets; b++) {
      this.start[b] = acc;
      acc += this.count[b];
    }
    this.start[this.buckets] = acc;
    this.count.fill(0);
    for (let i = 0; i < n; i++) {
      const k = this.keys[i];
      this.items[this.start[k] + this.count[k]++] = i;
    }
  }

  /**
   * Calls fn for every item whose cell overlaps the query circle. Caller must do the exact distance test.
   * Return true from fn to stop early. Items can be reported more than once only on hash collision of distinct
   * cells mapping to the same bucket, so callers that must not double-count should dedupe by tick stamp.
   */
  query(x: number, y: number, r: number, fn: (i: number) => boolean | void): void {
    const inv = 1 / this.cell;
    const x0 = Math.floor((x - r) * inv), x1 = Math.floor((x + r) * inv);
    const y0 = Math.floor((y - r) * inv), y1 = Math.floor((y + r) * inv);
    // a large query would revisit buckets many times; clamp the scan window
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > this.buckets) {
      for (let i = 0; i < this.n; i++) if (fn(i)) return;
      return;
    }
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = this.key(cx, cy);
        const s = this.start[k], e = this.start[k + 1];
        for (let j = s; j < e; j++) if (fn(this.items[j])) return;
      }
    }
  }
}
