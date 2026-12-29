type Data = Record<string, any>;
const clone = <T>(value: T): T => structuredClone(value);
export class MockDb {
  records = new Map<string, Data>();
  writes: Array<{ path: string; data: Data }> = [];
  transactionCalls = 0;
  private queue = Promise.resolve();
  seed(path: string, data: Data) { this.records.set(path, clone(data)); }
  data(path: string) { return this.records.get(path); }
  collection(path: string): any {
    const query = (filters: Array<[string, string, any]> = []): any => ({
      path,
      doc: (id: string) => this.doc(path + "/" + id),
      where: (key: string, op: string, value: any) => query([...filters, [key, op, value]]),
      get: async () => {
        const docs = [...this.records.keys()].filter((key) => key.startsWith(path + "/") && !key.slice(path.length + 1).includes("/")).map((key) => this.snapshot(key)).filter((snap) => filters.every(([key, op, value]) => op === "array-contains" ? snap.data()?.[key]?.includes(value) : op === "!=" ? snap.data()?.[key] !== value : snap.data()?.[key] === value));
        return { docs, size: docs.length, empty: !docs.length };
      },
    });
    return query();
  }
  doc(path: string): any {
    return { path, id: path.split("/").at(-1), collection: (sub: string) => this.collection(path + "/" + sub), get: async () => this.snapshot(path), set: async (data: Data, options?: { merge?: boolean }) => this.write(path, data, options?.merge), update: async (data: Data) => this.write(path, data, true) };
  }
  snapshot(path: string): any {
    const value = this.records.has(path) ? clone(this.records.get(path)) : undefined;
    return { id: path.split("/").at(-1), ref: this.doc(path), exists: value !== undefined, data: () => value };
  }
  write(path: string, data: Data, merge = false) {
    const previous = this.records.get(path) ?? {};
    const result = merge ? clone(previous) : {};
    for (const [key, value] of Object.entries(data)) {
      if (value?.__arrayUnion) result[key] = [...new Set([...(previous[key] ?? []), ...value.__arrayUnion])];
      else if (value?.__increment != null) result[key] = (previous[key] ?? 0) + value.__increment;
      else result[key] = clone(value);
    }
    this.records.set(path, result); this.writes.push({ path, data: clone(data) });
  }
  batch() {
    const writes: Array<() => void> = [];
    return { set: (ref: any, data: Data, options?: { merge?: boolean }) => writes.push(() => this.write(ref.path, data, options?.merge)), update: (ref: any, data: Data) => writes.push(() => this.write(ref.path, data, true)), delete: (ref: any) => writes.push(() => { this.records.delete(ref.path); }), commit: async () => { writes.forEach((f) => f()); } };
  }
  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    this.transactionCalls++;
    const previous = this.queue; let unlock!: () => void;
    this.queue = new Promise<void>((resolve) => { unlock = resolve; });
    await previous;
    const batch = this.batch();
    try { const value = await fn({ ...batch, get: (ref: any) => ref.get() }); await batch.commit(); return value; }
    finally { unlock(); }
  }
}
