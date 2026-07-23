# How to Explain This Project

A speaking guide for presenting the Restaurant Order & Table Management system.

---

## 1. The one-paragraph opening

> "This is a restaurant order and table management system built on MongoDB.
> The database layer models five related collections — tables, menu items,
> orders, order items, and bills — with schema validation and indexes. On top
> of that I built a web interface in HTML, CSS, and JavaScript with a Node.js
> backend, so the same database can be used through a browser instead of only
> through the shell. The core of the project is the order-placing procedure,
> which has to stay correct when two waiters act at the same time."

That last sentence is the hook. **The concurrency problem is the interesting part of this project** — lead with it, because that is what earns marks.

---

## 2. Architecture — draw this

```text
   BROWSER                    SERVER                      DATABASE
   ---------                  ---------                   ---------
   HTML pages          →      Node.js (server.js)   →     MongoDB
   CSS styling                 lib/restaurant.js           5 collections
   JavaScript (fetch)          lib/customers.js            + 1 view
                               lib/storage.js       →      web/data/*.json
                                                           (files on disk)
```

Three layers, each with one job:

| Layer | Files | Responsibility |
|---|---|---|
| Presentation | `web/public/` | Show data, collect input. No business rules. |
| Logic | `web/lib/` | Validate, calculate, enforce rules. |
| Storage | MongoDB + `web/data/` | Persist the records. |

Say: *"The frontend never talks to MongoDB directly. It only calls my API, so all the rules live in one place."*

---

## 3. The data model

Five collections acting as the SQL tables would:

| Collection | Holds | Links to |
|---|---|---|
| `tables` | table number, capacity, status | — |
| `menuItems` | name, price, prep time, availability | — |
| `orders` | which table, waiter, customer, time of day | `tables` |
| `orderItems` | quantity, unit price, line total | `orders`, `menuItems` |
| `bills` | subtotal, tax, total | `orders` |
| `occupiedTables` | a **view**, not a collection | derived from `tables` |

**Explain the foreign-key point clearly**, because it is a common question:

> "MongoDB does not enforce foreign keys. I store `ObjectId` references the
> same way SQL stores foreign keys, but the integrity is enforced in my
> application code — the order procedure checks that the table and every menu
> item actually exist before it writes anything."

**Schema validation** — mention that each collection has a `$jsonSchema`
validator with `required` fields and `enum` constraints, e.g. table status can
only be `Free`, `Occupied`, `Reserved`, or `Cleaning`. This is MongoDB's
equivalent of a CHECK constraint.

---

## 4. The order procedure — your centrepiece

This is the stored-procedure equivalent. Walk through it **in order**:

1. **Find the table.** If it does not exist → reject.
2. **Check status.** If it is not `Free` → reject. Nothing written yet.
3. **Loop the requested items.** For each one, look up the menu item.
   - Does not exist → reject.
   - `isAvailable` is false → reject. **Nothing is written.**
   - Otherwise accumulate `unitPrice × quantity` into the subtotal.
4. **Insert the order** document.
5. **Insert the order items** with `insertMany`.
6. **Calculate money:** `tax = subtotal × 0.10`, `total = subtotal + tax`.
7. **Insert the bill.**
8. **Claim the table** with a conditional update — see section 5.

The key sentence to say out loud:

> "All the validation happens *before* the first write. That is deliberate — it
> means a bad order never leaves partial data behind."

### Why `Decimal128` and not a normal number

> "Money is stored as `Decimal128`, not a floating-point double, because binary
> floats cannot represent values like 0.1 exactly and the rounding errors
> accumulate across a bill."

This is a strong detail to volunteer. Examiners like it.

---

## 5. The lost update problem — the part worth the most marks

**Set up the scenario:**

> "Two waiters both look at table 4. Both see it is Free. Both assign it. Waiter
> A writes first, then Waiter B overwrites. Waiter A's assignment is silently
> lost, and two groups of customers get sent to the same table."

**Show the broken version:** a plain update that matches only on the table
number. Whoever writes last wins. My script demonstrates this deliberately —
the output shows `assignedWaiter: 'Waiter B'`, with A's write destroyed.

**Show the fix:** the update matches on the table number **and** the status:

```javascript
db.tables.updateOne(
  { _id: table._id, status: "Free" },   // ← the condition is the fix
  { $set: { status: "Occupied", assignedWaiter: waiterName } }
);
```

Then check the result:

```javascript
if (assignResult.matchedCount !== 1) {
  throw new Error(`Table ${tableNumber} was assigned by another waiter.`);
}
```

**Explain why this works:**

> "A single document update in MongoDB is atomic. So the filter and the write
> happen as one indivisible step — no other operation can slip in between. The
> second waiter's filter finds nothing, `matchedCount` is 0, and they get a
> clear error instead of silently overwriting."

Output proof: Waiter A succeeds, Waiter B gets `"Table 4 is no longer free."`

**This is called a conditional update, or compare-and-set.** Use that term.

---

## 6. Transactions — and the honest caveat

Be upfront about this; do not let them catch you.

> "Real MongoDB transactions require a replica set. My MongoDB is running as a
> standalone server, so the script detects that at runtime and falls back to
> atomic writes with conditional updates. The output prints which mode it is
> in."

If asked **why transactions need a replica set:**

> "Multi-document transactions rely on the oplog and the replica set's commit
> protocol, which a standalone server does not run."

If asked **what a transaction would add:**

> "Right now, if the table claim fails at the last step, the order and bill are
> already written. A transaction would roll all of that back as one unit."

> ⚠️ Note: the web backend adds **compensating cleanup** — it deletes the
> partial order, items, and bill if the claim fails. Worth mentioning as a
> design decision you made.

---

## 7. The aggregation pipeline — best sellers by time of day

Explain it stage by stage; do not read the code out.

| Stage | Plain English |
|---|---|
| `$lookup` | Join order items to their order (like a SQL JOIN) |
| `$unwind` | Flatten the joined array into one row each |
| `$match` | Drop cancelled orders |
| `$lookup` + `$unwind` | Join to the menu item to get its name |
| `$group` | Group by time of day + item, sum quantity and sales |
| `$project` | Shape the output, round the money |
| `$sort` | Best seller first within each time bucket |

**`timeOfDay`** is computed when the order is created, from the hour:
Breakfast 6–11, Lunch 11–16, Dinner 16–22, Late Night otherwise.

> "I store `timeOfDay` on the order instead of computing it at report time.
> That is denormalisation — it costs one extra field but makes the report much
> faster, and it is stable even if the report runs months later."

Good answer if asked to justify a design choice.

---

## 8. Indexes — why each one exists

Never say "for performance." Say *what query it serves*.

| Index | Serves |
|---|---|
| `tables.tableNumber` (unique) | Look up a table by number; prevents duplicates |
| `menuItems.name` (unique) | Look up an item by name during ordering |
| `menuItems.{isAvailable, prepTimeMinutes}` | Filter available items, sorted by prep time |
| `orders.{createdAt, timeOfDay}` | The time-of-day report |
| `orders.{tableId, status}` | Find active orders for a table |
| `orderItems.orderId` | The `$lookup` join — without this it scans everything |

> "The `orderItems.orderId` index is the important one, because the aggregation
> joins on it. A join without an index is a collection scan per document."

---

## 9. The website — what to say about each page

| Page | Demonstrates |
|---|---|
| **Place Order** | The full order procedure through a UI; cart, totals, validation |
| **Tables** | The lost-update fix — open two windows and assign the same table |
| **Kitchen** | Cursor iteration + sorting by prep time |
| **Reports** | The aggregation pipeline rendered as a table |
| **Saved User Data** | Where user data is stored, in DB and on disk |

**Backend design points worth mentioning:**

- No Express — only Node's built-in `http` module plus the MongoDB driver, so
  the project has a single dependency.
- Path-traversal guards on both static file serving and the saved-file reader.
- Input validation on the server, not only in the browser — *"client-side
  validation is for user experience, server-side validation is for security."*

---

## 10. Where user data is saved

> "Every customer and every successful order is saved twice: to MongoDB as the
> real database, and mirrored into the `web/data/` folder as a readable `.json`
> file, so the saved data can be inspected directly without a database tool."

```text
web/data/customers/customer-<id>.json
web/data/orders/order-<id>.json
web/data/activity.log
```

If asked **why both**: the database is the source of truth; the files are for
transparency and inspection. Admit the tradeoff — *"they can drift apart if the
database is dropped, which is why the database stays authoritative."*

---

## 11. Live demo script — 3 minutes

1. `mongosh ... FINAL_...js` → point at **"Standalone MongoDB detected"** and
   explain the mode.
2. Scroll to **failed order placement** → *"unavailable item, nothing written."*
3. Scroll to **lost update** → show B overwriting A.
4. Scroll to **lost update resolved** → show B rejected.
5. `npm start`, open the site, place an order → show the total.
6. Open **Saved User Data** → click the file → show the JSON.
7. Open **Tables** in two windows → assign the same table twice → show the
   rejection. **This is your strongest moment. Save it for last.**

---

## 12. Questions you will probably be asked

**"Why MongoDB instead of SQL?"**
> Orders are naturally document-shaped, and the schema can vary per item. But
> be honest: this data is quite relational, and SQL would also fit. The project
> is about showing MongoDB can enforce the same guarantees.

**"How do you enforce referential integrity without foreign keys?"**
> In application code, inside the order procedure, before any write.

**"What happens if two people order the last available item?"**
> Currently the availability flag is boolean, not a stock count, so both
> succeed. If I tracked stock I would use `$inc` with a conditional filter
> `{ stock: { $gte: quantity } }` — the same compare-and-set pattern.

**"Is your money calculation safe?"**
> Yes — `Decimal128`, not floating point.

**"What would you improve?"**
> Run MongoDB as a replica set to enable real transactions; add authentication;
> track stock levels; add automated tests.

Having a real answer to that last one matters more than having a perfect
project. Do not say "nothing."

---

## 13. Terms to use correctly

| Term | Meaning |
|---|---|
| **Atomic** | Happens completely or not at all; nothing observes it half-done |
| **Lost update** | Two writers read, both write, the first write vanishes |
| **Conditional update / compare-and-set** | Filter on the expected state so a stale write fails |
| **Denormalisation** | Storing derived data (like `timeOfDay`) to speed up reads |
| **Aggregation pipeline** | Stages that transform documents, like SQL GROUP BY |
| **Schema validation** | `$jsonSchema` rules MongoDB enforces on write |
| **Replica set** | Multiple synced MongoDB servers; required for transactions |

Using these terms precisely is most of what separates a confident presentation
from a hesitant one.
