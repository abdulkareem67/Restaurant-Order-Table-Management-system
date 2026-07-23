/*
  File-based mirror of the user data that the website saves.

  MongoDB stays the real database. This module additionally writes a readable
  .json copy of every customer and every placed order into the data/ folder so
  the saved user data can be opened and inspected directly on disk.

    web/data/customers/customer-<id>.json
    web/data/orders/order-<id>.json
    web/data/activity.log
*/

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const CUSTOMERS_DIR = path.join(DATA_DIR, "customers");
const ORDERS_DIR = path.join(DATA_DIR, "orders");
const ACTIVITY_LOG = path.join(DATA_DIR, "activity.log");

function ensureDirs() {
  for (const dir of [DATA_DIR, CUSTOMERS_DIR, ORDERS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Decimal128 and ObjectId do not survive JSON.stringify in a readable form,
// so convert them to plain strings/numbers before writing the file.
function toPlain(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(toPlain);
  if (value instanceof Date) return value.toISOString();

  if (typeof value === "object") {
    const name = value.constructor && value.constructor.name;
    if (name === "ObjectId") return value.toString();
    if (name === "Decimal128") return Number(value.toString());

    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = toPlain(val);
    }
    return out;
  }

  return value;
}

function writeJson(filePath, payload) {
  ensureDirs();
  fs.writeFileSync(filePath, JSON.stringify(toPlain(payload), null, 2), "utf8");
  return filePath;
}

function saveCustomerFile(customer) {
  const file = path.join(CUSTOMERS_DIR, `customer-${customer._id}.json`);
  writeJson(file, customer);
  logActivity(`customer saved -> ${path.basename(file)}`);
  return file;
}

function saveOrderFile(order) {
  const file = path.join(ORDERS_DIR, `order-${order.orderId}.json`);
  writeJson(file, order);
  logActivity(`order saved -> ${path.basename(file)}`);
  return file;
}

function logActivity(message) {
  ensureDirs();
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(ACTIVITY_LOG, line, "utf8");
}

// Used by the "Saved Files" panel on the website.
function listSavedFiles() {
  ensureDirs();
  const read = (dir, kind) =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        const stat = fs.statSync(path.join(dir, f));
        return {
          kind,
          fileName: f,
          sizeBytes: stat.size,
          savedAt: stat.mtime.toISOString()
        };
      })
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));

  return [...read(ORDERS_DIR, "order"), ...read(CUSTOMERS_DIR, "customer")];
}

function readSavedFile(kind, fileName) {
  // Guard against path traversal: only a bare .json file name is accepted.
  if (!/^[A-Za-z0-9._-]+\.json$/.test(fileName)) {
    throw new Error("Invalid file name.");
  }
  const dir = kind === "order" ? ORDERS_DIR : CUSTOMERS_DIR;
  const full = path.join(dir, fileName);
  if (!full.startsWith(dir)) throw new Error("Invalid file path.");
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

module.exports = {
  DATA_DIR,
  CUSTOMERS_DIR,
  ORDERS_DIR,
  ensureDirs,
  saveCustomerFile,
  saveOrderFile,
  listSavedFiles,
  readSavedFile,
  logActivity,
  toPlain
};
