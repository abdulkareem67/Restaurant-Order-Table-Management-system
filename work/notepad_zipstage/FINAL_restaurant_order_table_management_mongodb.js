/*
  Project 25: Restaurant Order & Table Management System in MongoDB

  Run with:
    mongosh "mongodb://localhost:27017" outputs/restaurant_order_table_management_mongodb.js

  Transactions require MongoDB running as a replica set or sharded cluster.
  For local testing, initialize a single-node replica set before running
  transaction examples.
*/

const dbName = "restaurant_order_table_management";
const taxRate = 0.10;

db = db.getSiblingDB(dbName);

db.dropDatabase();

/*
  MongoDB collections used as SQL table equivalents:
    tables      -> Tables
    menuItems   -> MenuItems
    orders      -> Orders
    orderItems  -> OrderItems
    bills       -> Bills

  MongoDB does not enforce foreign keys natively. This project stores references
  and enforces referential integrity in the transactional order function.
*/

db.createCollection("tables", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["tableNumber", "capacity", "status"],
      properties: {
        tableNumber: { bsonType: "int" },
        capacity: { bsonType: "int", minimum: 1 },
        status: { enum: ["Free", "Occupied", "Reserved", "Cleaning"] },
        customerName: { bsonType: ["string", "null"] },
        assignedWaiter: { bsonType: ["string", "null"] },
        currentOrderId: { bsonType: ["objectId", "null"] },
        updatedAt: { bsonType: "date" }
      }
    }
  }
});

db.createCollection("menuItems", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["name", "category", "price", "isAvailable", "prepTimeMinutes"],
      properties: {
        name: { bsonType: "string" },
        category: { bsonType: "string" },
        price: { bsonType: "decimal" },
        isAvailable: { bsonType: "bool" },
        prepTimeMinutes: { bsonType: "int", minimum: 1 },
        updatedAt: { bsonType: "date" }
      }
    }
  }
});

db.createCollection("orders", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["tableId", "waiterName", "status", "createdAt"],
      properties: {
        tableId: { bsonType: "objectId" },
        waiterName: { bsonType: "string" },
        status: { enum: ["Placed", "Preparing", "Served", "Cancelled", "Paid"] },
        customerName: { bsonType: "string" },
        createdAt: { bsonType: "date" },
        timeOfDay: { enum: ["Breakfast", "Lunch", "Dinner", "Late Night"] }
      }
    }
  }
});

db.createCollection("orderItems", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["orderId", "menuItemId", "quantity", "unitPrice", "lineTotal"],
      properties: {
        orderId: { bsonType: "objectId" },
        menuItemId: { bsonType: "objectId" },
        quantity: { bsonType: "int", minimum: 1 },
        unitPrice: { bsonType: "decimal" },
        lineTotal: { bsonType: "decimal" },
        prepTimeMinutes: { bsonType: "int" }
      }
    }
  }
});

db.createCollection("bills", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["orderId", "subtotal", "tax", "total", "status", "createdAt"],
      properties: {
        orderId: { bsonType: "objectId" },
        subtotal: { bsonType: "decimal" },
        tax: { bsonType: "decimal" },
        total: { bsonType: "decimal" },
        status: { enum: ["Unpaid", "Paid", "Voided"] },
        createdAt: { bsonType: "date" }
      }
    }
  }
});

// Index on TableNumber plus supporting indexes for optimized joins/reports.
db.tables.createIndex({ tableNumber: 1 }, { unique: true, name: "ux_tables_tableNumber" });
db.menuItems.createIndex({ name: 1 }, { unique: true, name: "ux_menuItems_name" });
db.menuItems.createIndex({ isAvailable: 1, prepTimeMinutes: 1 }, { name: "ix_menuItems_available_prep" });
db.orders.createIndex({ createdAt: 1, timeOfDay: 1 }, { name: "ix_orders_createdAt_timeOfDay" });
db.orders.createIndex({ tableId: 1, status: 1 }, { name: "ix_orders_table_status" });
db.orderItems.createIndex({ orderId: 1 }, { name: "ix_orderItems_orderId" });
db.orderItems.createIndex({ menuItemId: 1, orderId: 1 }, { name: "ix_orderItems_menuItem_order" });
db.bills.createIndex({ orderId: 1 }, { unique: true, name: "ux_bills_orderId" });

// View equivalent for "Occupied Tables".
db.createView(
  "occupiedTables",
  "tables",
  [
    { $match: { status: "Occupied" } },
    {
      $project: {
        _id: 0,
        tableId: "$_id",
        tableNumber: 1,
        capacity: 1,
        customerName: 1,
        assignedWaiter: 1,
        currentOrderId: 1,
        updatedAt: 1
      }
    }
  ]
);

db.tables.insertMany([
  { tableNumber: 1, capacity: 2, status: "Free", updatedAt: new Date() },
  { tableNumber: 2, capacity: 4, status: "Free", updatedAt: new Date() },
  { tableNumber: 3, capacity: 6, status: "Reserved", customerName: "Zara", updatedAt: new Date() },
  { tableNumber: 4, capacity: 4, status: "Free", updatedAt: new Date() }
]);

const menuSeed = [
  { name: "Truffle Fries", category: "Starter", price: NumberDecimal("7.50"), isAvailable: true, prepTimeMinutes: 8 },
  { name: "Caesar Salad", category: "Starter", price: NumberDecimal("9.00"), isAvailable: true, prepTimeMinutes: 6 },
  { name: "Smash Burger", category: "Main", price: NumberDecimal("14.00"), isAvailable: true, prepTimeMinutes: 15 },
  { name: "Grilled Salmon", category: "Main", price: NumberDecimal("21.00"), isAvailable: true, prepTimeMinutes: 18 },
  { name: "Chocolate Lava Cake", category: "Dessert", price: NumberDecimal("8.50"), isAvailable: false, prepTimeMinutes: 10 },
  { name: "Iced Tea", category: "Drink", price: NumberDecimal("3.00"), isAvailable: true, prepTimeMinutes: 2 }
].map(item => ({ ...item, updatedAt: new Date() }));

db.menuItems.insertMany(menuSeed);

function getTimeOfDay(date) {
  const hour = date.getHours();

  if (hour >= 6 && hour < 11) return "Breakfast";
  if (hour >= 11 && hour < 16) return "Lunch";
  if (hour >= 16 && hour < 22) return "Dinner";
  return "Late Night";
}

function decimalToNumber(decimalValue) {
  return parseFloat(decimalValue.toString());
}

function money(value) {
  return NumberDecimal(value.toFixed(2));
}

function transactionsAreSupported() {
  try {
    const hello = db.runCommand({ hello: 1 });
    return Boolean(hello.setName || hello.msg === "isdbgrid");
  } catch (error) {
    try {
      const legacyHello = db.runCommand({ isMaster: 1 });
      return Boolean(legacyHello.setName || legacyHello.msg === "isdbgrid");
    } catch (legacyError) {
      return false;
    }
  }
}

const transactionModeEnabled = transactionsAreSupported();

function placeOrderStandaloneDemo({ tableNumber, waiterName, customerName, items }) {
  try {
    const table = db.tables.findOne({ tableNumber });
    if (!table) {
      throw new Error(`Table ${tableNumber} does not exist.`);
    }

    if (table.status !== "Free") {
      throw new Error(`Table ${tableNumber} is ${table.status}; order cannot be placed.`);
    }

    const now = new Date();
    let subtotal = 0;
    const checkedItems = [];

    for (const item of items) {
      const menuItem = db.menuItems.findOne({ name: item.name });

      if (!menuItem) {
        throw new Error(`Menu item '${item.name}' does not exist.`);
      }

      if (!menuItem.isAvailable) {
        throw new Error(`Menu item '${item.name}' is unavailable. No order was inserted.`);
      }

      const unitPrice = decimalToNumber(menuItem.price);
      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;

      checkedItems.push({
        menuItem,
        quantity: item.quantity,
        unitPrice,
        lineTotal
      });
    }

    const orderInsert = db.orders.insertOne({
      tableId: table._id,
      waiterName,
      customerName,
      status: "Placed",
      createdAt: now,
      timeOfDay: getTimeOfDay(now)
    });

    const orderId = orderInsert.insertedId;
    const orderItemDocs = checkedItems.map(item => ({
      orderId,
      menuItemId: item.menuItem._id,
      quantity: item.quantity,
      unitPrice: money(item.unitPrice),
      lineTotal: money(item.lineTotal),
      prepTimeMinutes: item.menuItem.prepTimeMinutes
    }));

    db.orderItems.insertMany(orderItemDocs);

    const tax = subtotal * taxRate;
    const total = subtotal + tax;

    db.bills.insertOne({
      orderId,
      subtotal: money(subtotal),
      tax: money(tax),
      total: money(total),
      status: "Unpaid",
      createdAt: now
    });

    const assignResult = db.tables.updateOne(
      { _id: table._id, status: "Free" },
      {
        $set: {
          status: "Occupied",
          customerName,
          assignedWaiter: waiterName,
          currentOrderId: orderId,
          updatedAt: now
        }
      }
    );

    if (assignResult.matchedCount !== 1) {
      throw new Error(`Table ${tableNumber} was assigned by another waiter.`);
    }

    return {
      ok: true,
      mode: "standalone-demo-with-atomic-writes",
      orderId,
      subtotal: money(subtotal),
      tax: money(tax),
      total: money(total)
    };
  } catch (error) {
    return { ok: false, mode: "standalone-demo-with-atomic-writes", error: error.message };
  }
}

/*
  Stored procedure equivalent:
  placeOrder() uses a session transaction, checks table status, loops through
  ordered items, rolls back if any menu item is unavailable, and creates the
  order, order items, bill, and occupied table assignment atomically.
*/
function placeOrder({ tableNumber, waiterName, customerName, items }) {
  if (!transactionModeEnabled) {
    return placeOrderStandaloneDemo({ tableNumber, waiterName, customerName, items });
  }

  const session = db.getMongo().startSession();
  const txDb = session.getDatabase(dbName);

  try {
    session.startTransaction({
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" }
    });

    const table = txDb.tables.findOne({ tableNumber });
    if (!table) {
      throw new Error(`Table ${tableNumber} does not exist.`);
    }

    if (table.status !== "Free") {
      throw new Error(`Table ${tableNumber} is ${table.status}; order cannot be placed.`);
    }

    const now = new Date();
    const orderDoc = {
      tableId: table._id,
      waiterName,
      customerName,
      status: "Placed",
      createdAt: now,
      timeOfDay: getTimeOfDay(now)
    };

    const orderInsert = txDb.orders.insertOne(orderDoc);
    const orderId = orderInsert.insertedId;

    let subtotal = 0;
    const orderItemDocs = [];

    for (const item of items) {
      const menuItem = txDb.menuItems.findOne({ name: item.name });

      if (!menuItem) {
        throw new Error(`Menu item '${item.name}' does not exist.`);
      }

      if (!menuItem.isAvailable) {
        throw new Error(`Menu item '${item.name}' is unavailable. Rolling back transaction.`);
      }

      const unitPrice = decimalToNumber(menuItem.price);
      const lineTotal = unitPrice * item.quantity;
      subtotal += lineTotal;

      orderItemDocs.push({
        orderId,
        menuItemId: menuItem._id,
        quantity: item.quantity,
        unitPrice: money(unitPrice),
        lineTotal: money(lineTotal),
        prepTimeMinutes: menuItem.prepTimeMinutes
      });
    }

    if (orderItemDocs.length === 0) {
      throw new Error("Order must contain at least one item.");
    }

    txDb.orderItems.insertMany(orderItemDocs);

    const tax = subtotal * taxRate;
    const total = subtotal + tax;

    txDb.bills.insertOne({
      orderId,
      subtotal: money(subtotal),
      tax: money(tax),
      total: money(total),
      status: "Unpaid",
      createdAt: now
    });

    const assignResult = txDb.tables.updateOne(
      { _id: table._id, status: "Free" },
      {
        $set: {
          status: "Occupied",
          customerName,
          assignedWaiter: waiterName,
          currentOrderId: orderId,
          updatedAt: now
        }
      }
    );

    if (assignResult.matchedCount !== 1) {
      throw new Error(`Table ${tableNumber} was assigned by another waiter.`);
    }

    session.commitTransaction();
    return {
      ok: true,
      orderId,
      subtotal: money(subtotal),
      tax: money(tax),
      total: money(total)
    };
  } catch (error) {
    session.abortTransaction();
    return { ok: false, error: error.message };
  } finally {
    session.endSession();
  }
}

/*
  Cursor-based kitchen ticket function:
  Pulls order items, joins menu details, sorts by prep time, then iterates
  through the cursor to build a printable kitchen ticket.
*/
function generateKitchenTicket(orderId) {
  const cursor = db.orderItems.aggregate([
    { $match: { orderId } },
    {
      $lookup: {
        from: "menuItems",
        localField: "menuItemId",
        foreignField: "_id",
        as: "menuItem"
      }
    },
    { $unwind: "$menuItem" },
    { $sort: { prepTimeMinutes: -1, "menuItem.name": 1 } },
    {
      $project: {
        _id: 0,
        itemName: "$menuItem.name",
        category: "$menuItem.category",
        quantity: 1,
        prepTimeMinutes: 1
      }
    }
  ]);

  const ticket = [];
  while (cursor.hasNext()) {
    const row = cursor.next();
    ticket.push(`${row.quantity} x ${row.itemName} (${row.category}) - ${row.prepTimeMinutes} min`);
  }

  return ticket;
}

/*
  Lost update demo:
  Two waiters read the same free table. Waiter A assigns it, then Waiter B
  writes using stale information. The last write overwrites A's assignment.
*/
function demonstrateLostUpdate() {
  db.tables.updateOne(
    { tableNumber: 4 },
    {
      $set: {
        status: "Free",
        customerName: null,
        assignedWaiter: null,
        currentOrderId: null,
        updatedAt: new Date()
      }
    }
  );

  const waiterARead = db.tables.findOne({ tableNumber: 4 });
  const waiterBRead = db.tables.findOne({ tableNumber: 4 });

  if (waiterARead.status === "Free") {
    db.tables.updateOne(
      { _id: waiterARead._id },
      { $set: { status: "Occupied", customerName: "Customer A", assignedWaiter: "Waiter A", updatedAt: new Date() } }
    );
  }

  if (waiterBRead.status === "Free") {
    db.tables.updateOne(
      { _id: waiterBRead._id },
      { $set: { status: "Occupied", customerName: "Customer B", assignedWaiter: "Waiter B", updatedAt: new Date() } }
    );
  }

  return db.tables.findOne(
    { tableNumber: 4 },
    { _id: 0, tableNumber: 1, status: 1, customerName: 1, assignedWaiter: 1 }
  );
}

/*
  Resolved lost update:
  The status check is part of the write filter inside a transaction. Only one
  waiter can match status: "Free"; the second waiter receives matchedCount 0.
*/
function assignTableSafely({ tableNumber, waiterName, customerName }) {
  if (!transactionModeEnabled) {
    const result = db.tables.updateOne(
      { tableNumber, status: "Free" },
      {
        $set: {
          status: "Occupied",
          customerName,
          assignedWaiter: waiterName,
          updatedAt: new Date()
        }
      }
    );

    if (result.matchedCount !== 1) {
      return {
        ok: false,
        mode: "standalone-demo-with-atomic-conditional-update",
        error: `Table ${tableNumber} is no longer free.`
      };
    }

    return {
      ok: true,
      mode: "standalone-demo-with-atomic-conditional-update",
      tableNumber,
      waiterName,
      customerName
    };
  }

  const session = db.getMongo().startSession();
  const txDb = session.getDatabase(dbName);

  try {
    session.startTransaction({
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" }
    });

    const result = txDb.tables.updateOne(
      { tableNumber, status: "Free" },
      {
        $set: {
          status: "Occupied",
          customerName,
          assignedWaiter: waiterName,
          updatedAt: new Date()
        }
      }
    );

    if (result.matchedCount !== 1) {
      throw new Error(`Table ${tableNumber} is no longer free.`);
    }

    session.commitTransaction();
    return { ok: true, tableNumber, waiterName, customerName };
  } catch (error) {
    session.abortTransaction();
    return { ok: false, error: error.message };
  } finally {
    session.endSession();
  }
}

// Optimized JOIN-style aggregation for best-selling menu item report by time of day.
function bestSellingMenuItemsByTimeOfDay() {
  return db.orders.aggregate([
    {
      $lookup: {
        from: "orderItems",
        localField: "_id",
        foreignField: "orderId",
        as: "items"
      }
    },
    { $unwind: "$items" },
    {
      $lookup: {
        from: "menuItems",
        localField: "items.menuItemId",
        foreignField: "_id",
        as: "menuItem"
      }
    },
    { $unwind: "$menuItem" },
    {
      $group: {
        _id: {
          timeOfDay: "$timeOfDay",
          menuItemId: "$menuItem._id",
          menuItemName: "$menuItem.name",
          category: "$menuItem.category"
        },
        quantitySold: { $sum: "$items.quantity" },
        grossSales: { $sum: { $toDouble: "$items.lineTotal" } },
        orderCount: { $addToSet: "$_id" }
      }
    },
    {
      $project: {
        _id: 0,
        timeOfDay: "$_id.timeOfDay",
        menuItemName: "$_id.menuItemName",
        category: "$_id.category",
        quantitySold: 1,
        grossSales: { $round: ["$grossSales", 2] },
        orderCount: { $size: "$orderCount" }
      }
    },
    { $sort: { timeOfDay: 1, quantitySold: -1, grossSales: -1, menuItemName: 1 } }
  ]).toArray();
}

// Variant that returns only the top item for each time-of-day bucket.
function topMenuItemPerTimeOfDay() {
  return db.orders.aggregate([
    {
      $lookup: {
        from: "orderItems",
        localField: "_id",
        foreignField: "orderId",
        as: "items"
      }
    },
    { $unwind: "$items" },
    {
      $lookup: {
        from: "menuItems",
        localField: "items.menuItemId",
        foreignField: "_id",
        as: "menuItem"
      }
    },
    { $unwind: "$menuItem" },
    {
      $group: {
        _id: {
          timeOfDay: "$timeOfDay",
          menuItemName: "$menuItem.name"
        },
        quantitySold: { $sum: "$items.quantity" },
        grossSales: { $sum: { $toDouble: "$items.lineTotal" } }
      }
    },
    { $sort: { "_id.timeOfDay": 1, quantitySold: -1, grossSales: -1 } },
    {
      $group: {
        _id: "$_id.timeOfDay",
        topItem: {
          $first: {
            menuItemName: "$_id.menuItemName",
            quantitySold: "$quantitySold",
            grossSales: { $round: ["$grossSales", 2] }
          }
        }
      }
    },
    { $project: { _id: 0, timeOfDay: "$_id", topItem: 1 } },
    { $sort: { timeOfDay: 1 } }
  ]).toArray();
}

print("\n--- Runtime mode ---");
print(transactionModeEnabled ? "Replica set detected: running true MongoDB transactions." : "Standalone MongoDB detected: running demo-safe atomic write mode.");

print("\n--- Successful order placement ---");
const orderResult = placeOrder({
  tableNumber: 1,
  waiterName: "Amina",
  customerName: "Customer One",
  items: [
    { name: "Smash Burger", quantity: 2 },
    { name: "Truffle Fries", quantity: 1 },
    { name: "Iced Tea", quantity: 2 }
  ]
});
printjson(orderResult);

print("\n--- Failed order placement with unavailable item; should roll back or insert nothing ---");
const failedOrderResult = placeOrder({
  tableNumber: 2,
  waiterName: "Bilal",
  customerName: "Customer Two",
  items: [
    { name: "Grilled Salmon", quantity: 1 },
    { name: "Chocolate Lava Cake", quantity: 1 }
  ]
});
printjson(failedOrderResult);

print("\n--- Kitchen ticket sorted by preparation time ---");
if (orderResult.ok) {
  printjson(generateKitchenTicket(orderResult.orderId));
}

print("\n--- Occupied Tables view ---");
printjson(db.occupiedTables.find().toArray());

print("\n--- Lost update demonstration, last waiter overwrites assignment ---");
printjson(demonstrateLostUpdate());

print("\n--- Lost update resolved with transaction and conditional write ---");
db.tables.updateOne(
  { tableNumber: 4 },
  {
    $set: {
      status: "Free",
      customerName: null,
      assignedWaiter: null,
      currentOrderId: null,
      updatedAt: new Date()
    }
  }
);
printjson(assignTableSafely({ tableNumber: 4, waiterName: "Waiter A", customerName: "Customer A" }));
printjson(assignTableSafely({ tableNumber: 4, waiterName: "Waiter B", customerName: "Customer B" }));
printjson(db.tables.findOne(
  { tableNumber: 4 },
  { _id: 0, tableNumber: 1, status: 1, customerName: 1, assignedWaiter: 1 }
));

print("\n--- Best-selling menu items by time of day ---");
printjson(bestSellingMenuItemsByTimeOfDay());

print("\n--- Top menu item per time of day ---");
printjson(topMenuItemPerTimeOfDay());

print("\n--- Final verification checklist ---");
printjson({
  databaseName: db.getName(),
  transactionModeEnabled,
  collectionsCreated: {
    tables: db.tables.countDocuments(),
    menuItems: db.menuItems.countDocuments(),
    orders: db.orders.countDocuments(),
    orderItems: db.orderItems.countDocuments(),
    bills: db.bills.countDocuments()
  },
  occupiedTableCount: db.occupiedTables.find().toArray().length,
  tableNumberIndexExists: db.tables.getIndexes().some(index => {
    return index.key && index.key.tableNumber === 1;
  }),
  billOrderIndexExists: db.bills.getIndexes().some(index => {
    return index.key && index.key.orderId === 1;
  }),
  reportRows: bestSellingMenuItemsByTimeOfDay().length
});

print("\n--- Manual checking commands ---");
print("use restaurant_order_table_management");
print("show collections");
print("db.tables.find()");
print("db.menuItems.find()");
print("db.orders.find()");
print("db.orderItems.find()");
print("db.bills.find()");
print("db.occupiedTables.find()");
print("db.tables.getIndexes()");

print("\n--- Project requirement coverage ---");
printjson([
  "Created Tables collection with table status and table number index",
  "Created MenuItems collection with availability and preparation time",
  "Created Orders collection with table reference and time-of-day field",
  "Created OrderItems collection with order and menu item references",
  "Created Bills collection with subtotal, tax, and total",
  "Used ObjectId references as MongoDB foreign-key equivalent",
  "Added JSON schema validation for all main collections",
  "Implemented placeOrder as stored-procedure equivalent",
  "Checked table status before assigning an order",
  "Inserted ordered items in a loop",
  "Calculated subtotal, tax, and total",
  "Used TRY-CATCH transaction logic where replica-set transactions are available",
  "Rollback/insert-nothing behavior occurs when a menu item is unavailable",
  "Generated kitchen ticket with cursor iteration",
  "Sorted kitchen ticket by preparation time",
  "Created occupiedTables view",
  "Demonstrated lost update with two waiters assigning one free table",
  "Resolved lost update using transaction or atomic conditional update",
  "Built optimized best-selling menu item aggregation by time of day",
  "Added supporting indexes for joins and reports"
]);

print("\n--- End of final MongoDB project file ---");
