/*
  Customer (user) records submitted through the website.

  Every customer is stored in the MongoDB `customers` collection AND mirrored
  to web/data/customers/ as a .json file, so the saved user data is visible
  both in the database and in a folder on disk.
*/

const { getDb } = require("./db");
const storage = require("./storage");

async function ensureCollection() {
  const db = getDb();
  const names = await db.listCollections({ name: "customers" }).toArray();

  if (names.length === 0) {
    await db.createCollection("customers", {
      validator: {
        $jsonSchema: {
          bsonType: "object",
          required: ["fullName", "phone", "createdAt"],
          properties: {
            fullName: { bsonType: "string" },
            phone: { bsonType: "string" },
            email: { bsonType: ["string", "null"] },
            notes: { bsonType: ["string", "null"] },
            createdAt: { bsonType: "date" }
          }
        }
      }
    });
  }

  await db.collection("customers").createIndex({ phone: 1 }, { name: "ix_customers_phone" });
  await db.collection("customers").createIndex({ createdAt: -1 }, { name: "ix_customers_createdAt" });
}

function validate({ fullName, phone, email }) {
  const errors = [];

  if (!fullName || String(fullName).trim().length < 2) {
    errors.push("Full name must be at least 2 characters.");
  }
  if (!phone || !/^[0-9+\-\s()]{7,20}$/.test(String(phone).trim())) {
    errors.push("Phone must be 7-20 characters and digits only (with + - spaces allowed).");
  }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email).trim())) {
    errors.push("Email is not a valid address.");
  }

  return errors;
}

async function saveCustomer(input) {
  const errors = validate(input);
  if (errors.length > 0) {
    return { ok: false, error: errors.join(" ") };
  }

  const db = getDb();
  const doc = {
    fullName: String(input.fullName).trim(),
    phone: String(input.phone).trim(),
    email: input.email ? String(input.email).trim() : null,
    notes: input.notes ? String(input.notes).trim() : null,
    createdAt: new Date()
  };

  const result = await db.collection("customers").insertOne(doc);
  const saved = { ...doc, _id: result.insertedId };

  // Mirror to the data/ folder so the record exists as a readable file too.
  const filePath = storage.saveCustomerFile(saved);

  return {
    ok: true,
    customer: storage.toPlain(saved),
    savedToFile: filePath
  };
}

async function listCustomers() {
  const db = getDb();
  const rows = await db
    .collection("customers")
    .find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  return rows.map(storage.toPlain);
}

module.exports = { ensureCollection, saveCustomer, listCustomers, validate };
