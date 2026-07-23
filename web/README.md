# Restaurant Order & Table Management — Web App

Frontend (HTML / CSS / JavaScript) + backend (Node.js) on top of the **same
MongoDB database** the `mongosh` project file creates.

The original script still runs exactly as before. Nothing about it changed.

---

## Requirements

- MongoDB running on `mongodb://localhost:27017`
- Node.js (already installed: v24)

## Install (once)

```powershell
cd "C:\Users\abdu\Documents\Codex\2026-06-30\hospitality-entertainment-amp-event-systems-project\web"
npm install
```

One dependency only: the official `mongodb` driver. The web server itself uses
Node's built-in `http` module — no Express needed.

## Run

```powershell
npm start
```

Then open **http://localhost:3000**

Stop the server with `Ctrl+C`.

---

## Two ways to load the data

**Option A — the mongosh script (unchanged, same as before):**

```powershell
cd "C:\Users\abdu\Documents\Codex\2026-06-30\hospitality-entertainment-amp-event-systems-project"
mongosh "mongodb://localhost:27017" ".\outputs\FINAL_restaurant_order_table_management_mongodb.js"
```

This drops and rebuilds the database with demo data.

**Option B — the web seeder (does NOT drop anything):**

```powershell
npm run seed
```

Only inserts tables and menu items if those collections are empty.

---

## Pages

| Page | What it does |
|---|---|
| `/index.html` | Menu, cart, customer details, place an order |
| `/tables.html` | Table status grid, assign a waiter (lost-update fix) |
| `/kitchen.html` | Pending items sorted by prep time, mark Preparing / Served |
| `/reports.html` | Best sellers by time of day + summary tiles |
| `/data.html` | Browse the saved user-data files and customer records |

## Where user data is saved

Every customer and every successful order is saved **twice**:

1. **MongoDB** — collections `customers`, `orders`, `orderItems`, `bills`, `tables`
2. **A folder on disk** — `web/data/`

```text
web/data/
  customers/customer-<id>.json    one file per customer
  orders/order-<id>.json          one file per placed order
  activity.log                    append-only log of every save and rejection
```

Open `web/data/` in File Explorer to see the saved records as plain files, or
use the **Saved User Data** page in the website to read them in the browser.

---

## API reference

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/menu` | Menu items with price and availability |
| GET | `/api/tables` | All tables and their status |
| GET | `/api/kitchen` | Kitchen ticket, longest prep time first |
| GET | `/api/reports/best-sellers` | Best sellers by time of day |
| GET | `/api/summary` | Counts, revenue, runtime mode |
| GET | `/api/customers` | Saved customers |
| GET | `/api/saved-files` | Files in the data folder |
| GET | `/api/saved-files/view` | Read one saved file |
| POST | `/api/customers` | Save a customer (DB + file) |
| POST | `/api/orders` | Place an order (DB + file) |
| POST | `/api/tables/assign` | Assign a waiter (conditional write) |
| POST | `/api/tables/free` | Release a table |
| POST | `/api/orders/status` | Change order status |

---

## Transactions

The backend detects the runtime mode the same way the script does, and shows it
in the top-right pill on every page:

- **Replica set** → real MongoDB transactions (`session.withTransaction`)
- **Standalone** (your current setup) → atomic writes, plus compensating
  cleanup that deletes the partial order / items / bill if the table cannot be
  claimed. The script itself does not do this cleanup, so the web backend is
  slightly safer in standalone mode.

## Project layout

```text
web/
  server.js            HTTP server, static files, API routing
  lib/
    db.js              MongoDB connection + mode detection
    restaurant.js      placeOrder, tables, kitchen, reports
    customers.js       user records + validation
    storage.js         writes the data/ folder files
    seed.js            optional non-destructive seeder
  public/
    index.html  tables.html  kitchen.html  reports.html  data.html
    css/style.css
    js/common.js  order.js  tables.js  kitchen.js  data.js  reports.js
  data/                saved user data (created at runtime)
```
