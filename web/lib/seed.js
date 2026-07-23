/*
  Optional seeder so the website can be used without running mongosh first.

    npm run seed

  Unlike the mongosh project file, this does NOT drop the database. It only
  inserts tables and menu items when those collections are empty, so existing
  data created by the script is left untouched.
*/

const { Decimal128 } = require("mongodb");
const db = require("./db");

const TABLES = [
  { tableNumber: 1, capacity: 2, status: "Free" },
  { tableNumber: 2, capacity: 4, status: "Free" },
  { tableNumber: 3, capacity: 4, status: "Free" },
  { tableNumber: 4, capacity: 6, status: "Free" }
];

const MENU_ITEMS = [
  { name: "Smash Burger", category: "Main", price: "14.00", prepTimeMinutes: 15, isAvailable: true },
  { name: "Grilled Chicken", category: "Main", price: "16.50", prepTimeMinutes: 18, isAvailable: true },
  { name: "Truffle Fries", category: "Starter", price: "7.50", prepTimeMinutes: 8, isAvailable: true },
  { name: "Garden Salad", category: "Starter", price: "6.00", prepTimeMinutes: 5, isAvailable: true },
  { name: "Iced Tea", category: "Drink", price: "3.00", prepTimeMinutes: 2, isAvailable: true },
  { name: "Chocolate Lava Cake", category: "Dessert", price: "8.00", prepTimeMinutes: 12, isAvailable: false }
];

async function seed() {
  const database = await db.connect();

  const tableCount = await database.collection("tables").countDocuments({});
  if (tableCount === 0) {
    await database.collection("tables").insertMany(
      TABLES.map((t) => ({ ...t, customerName: null, updatedAt: new Date() }))
    );
    console.log(`Inserted ${TABLES.length} tables.`);
  } else {
    console.log(`Tables already present (${tableCount}); left unchanged.`);
  }

  const menuCount = await database.collection("menuItems").countDocuments({});
  if (menuCount === 0) {
    await database.collection("menuItems").insertMany(
      MENU_ITEMS.map((m) => ({ ...m, price: Decimal128.fromString(m.price) }))
    );
    console.log(`Inserted ${MENU_ITEMS.length} menu items.`);
  } else {
    console.log(`Menu items already present (${menuCount}); left unchanged.`);
  }

  // Same supporting indexes the project file creates.
  await database.collection("tables").createIndex({ tableNumber: 1 }, { unique: true, name: "ux_tables_tableNumber" });
  await database.collection("menuItems").createIndex({ name: 1 }, { unique: true, name: "ux_menuItems_name" });
  await database.collection("orders").createIndex({ tableId: 1, status: 1 }, { name: "ix_orders_table_status" });
  await database.collection("orderItems").createIndex({ orderId: 1 }, { name: "ix_orderItems_orderId" });

  console.log("Indexes ensured. Seed complete.");
  await db.close();
}

seed().catch(async (err) => {
  console.error("Seed failed:", err.message);
  await db.close();
  process.exit(1);
});
