// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A small IndexedDB in memory for the tests, which can refuse, be full, or have another version.
type Rows = Map<string, unknown>;
type Handler = (() => void) | null;
class Request {
  result: unknown;
  error: DOMException | null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
  onblocked: Handler = null;
  // TRLC-LINKS: REQ-SND-662
  constructor(result?: unknown, error: DOMException | null = null, upgrade = false) {
    this.result = result;
    this.error = error;
    queueMicrotask(() => {
      if (upgrade) this.onupgradeneeded?.();
      if (error) this.onerror?.();
      else this.onsuccess?.();
    });
  }
}
/** What the store does. `blocked`: another window holds it. `full`: it takes a request, and gives up when the transaction ends, as browsers do. */
export const store = { rows: new Map<string, Rows>(), version: 0, refuses: false, full: false, blocked: false };
export const connections: Connection[] = [];
// TRLC-LINKS: REQ-SND-662
export function emptyStore(): void {
  Object.assign(store, { rows: new Map(), version: 0, refuses: false, full: false, blocked: false });
}
class Transaction {
  oncomplete: Handler = null;
  onabort: Handler = null;
  error: DOMException | null = null;
  private readonly before = new Map([...store.rows].map(([k, v]) => [k, new Map(v)]));
  private wrote = false;
  // TRLC-LINKS: REQ-SND-662
  constructor() {
    setTimeout(() => this.end());
  }
  commit = () => {};
  // TRLC-LINKS: REQ-SND-662
  private end(): void {
    if (!store.full || !this.wrote) return this.oncomplete?.();
    store.rows = this.before;
    this.error = new DOMException("There is no room.", "QuotaExceededError");
    this.onabort?.();
  }
  // TRLC-LINKS: REQ-SND-662
  objectStore(name: string) {
    const rows = store.rows.get(name)!;
    const change = (f: () => unknown) => {
      this.wrote = true;
      return new Request(f());
    };
    return {
      transaction: this,
      get: (k: string) => new Request(structuredClone(rows.get(k))),
      getAll: () => new Request(structuredClone([...rows.values()])),
      getAllKeys: () => new Request([...rows.keys()]),
      put: (v: unknown, k: string) => change(() => rows.set(k, structuredClone(v))),
      delete: (k: string) => change(() => rows.delete(k)),
      clear: () => change(() => rows.clear()),
    };
  }
}
class Connection {
  onversionchange: Handler = null;
  onclose: Handler = null;
  closed = false;
  objectStoreNames = { contains: (n: string) => store.rows.has(n) };
  // TRLC-LINKS: REQ-SND-667
  createObjectStore(n: string): void {
    if (store.rows.has(n)) throw new DOMException("It is there already.", "ConstraintError");
    store.rows.set(n, new Map());
  }
  close = () => void (this.closed = true);
  // TRLC-LINKS: REQ-SND-662
  transaction(): Transaction {
    if (this.closed) throw new DOMException("The connection is closed.", "InvalidStateError");
    return new Transaction();
  }
}
// TRLC-LINKS: REQ-SND-662, REQ-SND-667
function open(_: string, version: number): Request {
  if (store.refuses) throw new DOMException("Not allowed.", "SecurityError");
  if (version < store.version) return new Request(undefined, new DOMException("There is a newer one.", "VersionError"));
  const c = new Connection();
  if (store.blocked) {
    const r = { onblocked: null as Handler };
    queueMicrotask(() => r.onblocked?.());
    return r as Request;
  }
  connections.push(c);
  const r = new Request(c, null, version > store.version);
  store.version = version;
  return r;
}
export const fakeIndexedDB = { open };
