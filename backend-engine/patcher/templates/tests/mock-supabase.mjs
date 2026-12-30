// In-memory Supabase mock used by the VibeGuard regression tests.
import crypto from "node:crypto";

export const IDS = {
  alice: "11111111-1111-4111-8111-111111111111",
  bob: "22222222-2222-4222-8222-222222222222",
  invAlice: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  invBob: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  product: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};

export const db = {};

export function resetDb() {
  db.profiles = [
    { id: IDS.alice, email: "alice@test.dev", full_name: "Alice", role: "user" },
    { id: IDS.bob, email: "bob@test.dev", full_name: "Bob", role: "user" },
  ];
  db.invoices = [
    { id: IDS.invAlice, user_id: IDS.alice, customer_name: "Alice Customer", amount_cents: 5000, status: "unpaid" },
    { id: IDS.invBob, user_id: IDS.bob, customer_name: "BOB SECRET CUSTOMER", amount_cents: 9000, status: "unpaid" },
  ];
  db.products = [{ id: IDS.product, name: "Starter Plan", price_cents: 1900 }];
  db.orders = [];
}
resetDb();

class Query {
  constructor(table) {
    this.table = table;
    this.op = "select";
    this.filters = [];
    this.payload = null;
    this.one = false;
  }
  select() { return this; }
  insert(p) { this.op = "insert"; this.payload = p; return this; }
  update(p) { this.op = "update"; this.payload = p; return this; }
  eq(col, val) { this.filters.push([col, val]); return this; }
  single() { this.one = true; return this.run(); }
  then(res, rej) { return this.run().then(res, rej); }

  async run() {
    const rows = db[this.table] || [];
    const matched = rows.filter((r) => this.filters.every(([c, v]) => r[c] === v));
    let out;
    if (this.op === "insert") {
      const row = { id: crypto.randomUUID(), ...this.payload };
      rows.push(row);
      out = [row];
    } else if (this.op === "update") {
      matched.forEach((r) => Object.assign(r, this.payload));
      out = matched;
    } else {
      out = matched;
    }
    if (this.one) {
      return out.length ? { data: out[0], error: null } : { data: null, error: { message: "not found" } };
    }
    return { data: out, error: null };
  }
}

export function adminClient() {
  return { from: (t) => new Query(t) };
}

export const supabase = { from: (t) => new Query(t) };

// Test tokens: "Bearer token-alice" / "Bearer token-bob"
export async function getUser(request) {
  const token = (request.headers.get("authorization") || "").replace("Bearer ", "");
  if (token === "token-alice") return { id: IDS.alice };
  if (token === "token-bob") return { id: IDS.bob };
  return null;
}
