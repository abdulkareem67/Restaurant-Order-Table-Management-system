/*
  Single shared MongoDB connection for the web backend.

  Uses the same database and collections as the mongosh project file, so the
  website reads and writes exactly the data the script creates.
*/

const { MongoClient } = require("mongodb");

const MONGO_URL = process.env.MONGO_URL || "mongodb://localhost:27017";
const DB_NAME = "restaurant_order_table_management";

let client = null;
let db = null;
let transactionsSupported = false;

async function connect() {
  if (db) return db;

  client = new MongoClient(MONGO_URL);
  await client.connect();
  db = client.db(DB_NAME);

  // Same runtime-mode detection the mongosh script performs: real transactions
  // need a replica set, otherwise fall back to atomic conditional writes.
  try {
    const info = await db.admin().command({ hello: 1 });
    transactionsSupported = Boolean(info.setName);
  } catch (err) {
    transactionsSupported = false;
  }

  console.log(
    transactionsSupported
      ? "Replica set detected: real MongoDB transactions enabled."
      : "Standalone MongoDB detected: running demo-safe atomic write mode."
  );

  return db;
}

function getDb() {
  if (!db) throw new Error("Database not connected yet. Call connect() first.");
  return db;
}

function getClient() {
  return client;
}

function supportsTransactions() {
  return transactionsSupported;
}

async function close() {
  if (client) await client.close();
  client = null;
  db = null;
}

module.exports = {
  connect,
  getDb,
  getClient,
  supportsTransactions,
  close,
  DB_NAME,
  MONGO_URL
};
