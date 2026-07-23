/*
  Business logic for the website, mirroring the mongosh project file.

  placeOrder() keeps the same contract as the script version: check the table is
  Free, validate every menu item, insert order + orderItems + bill, then claim
  the table with a conditional update. Real transactions are used when MongoDB
  runs as a replica set; otherwise atomic writes plus compensating cleanup.
*/

const { ObjectId, Decimal128 } = require("mongodb");
const { getDb, getClient, supportsTransactions } = require("./db");

const TAX_RATE = 0.1;

function money(value) {
  return Decimal128.fromString(Number(value).toFixed(2));
}

function decimalToNumber(value) {
  if (value === null || value === undefined) return 0;
  return Number(value.toString());
}

// Same bucketing the script uses, based on local hours.
function getTimeOfDay(date) {
  const hour = date.getHours();
  if (hour >= 6 && hour < 11) return "Breakfast";
  if (hour >= 11 && hour < 16) return "Lunch";
  if (hour >= 16 && hour < 22) return "Dinner";
  return "Late Night";
}

async function listMenu() {
  const db = getDb();
  const items = await db
    .collection("menuItems")
    .find({})
    .sort({ category: 1, name: 1 })
    .toArray();

  return items.map((item) => ({
    _id: item._id.toString(),
    name: item.name,
    category: item.category,
    price: decimalToNumber(item.price),
    prepTimeMinutes: item.prepTimeMinutes,
    isAvailable: Boolean(item.isAvailable)
  }));
}

async function listTables() {
  const db = getDb();
  const tables = await db
    .collection("tables")
    .find({})
    .sort({ tableNumber: 1 })
    .toArray();

  return tables.map((table) => ({
    _id: table._id.toString(),
    tableNumber: table.tableNumber,
    capacity: table.capacity,
    status: table.status,
    customerName: table.customerName || null,
    assignedWaiter: table.assignedWaiter || null,
    currentOrderId: table.currentOrderId ? table.currentOrderId.toString() : null,
    updatedAt: table.updatedAt || null
  }));
}

/*
  Validates the requested items and computes pricing. Throws on the first
  problem so that nothing is written when the order is not valid.
*/
async function priceItems(db, items, session) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("An order must contain at least one item.");
  }

  let subtotal = 0;
  const checkedItems = [];

  for (const item of items) {
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error(`Invalid quantity for '${item.name}'.`);
    }

    const menuItem = await db
      .collection("menuItems")
      .findOne({ name: item.name }, { session });

    if (!menuItem) {
      throw new Error(`Menu item '${item.name}' does not exist.`);
    }

    if (!menuItem.isAvailable) {
      throw new Error(`Menu item '${item.name}' is unavailable. No order was inserted.`);
    }

    const unitPrice = decimalToNumber(menuItem.price);
    const lineTotal = unitPrice * quantity;
    subtotal += lineTotal;

    checkedItems.push({ menuItem, quantity, unitPrice, lineTotal });
  }

  return { subtotal, checkedItems };
}

async function placeOrder({ tableNumber, waiterName, customerName, items }) {
  const db = getDb();
  const useTransaction = supportsTransactions();
  const mode = useTransaction
    ? "replica-set-transaction"
    : "standalone-demo-with-atomic-writes";

  const session = useTransaction ? getClient().startSession() : null;

  // Tracked so the standalone path can undo partial writes if the table is
  // claimed by someone else between validation and assignment.
  let insertedOrderId = null;

  try {
    const run = async () => {
      const table = await db
        .collection("tables")
        .findOne({ tableNumber: Number(tableNumber) }, { session });

      if (!table) throw new Error(`Table ${tableNumber} does not exist.`);
      if (table.status !== "Free") {
        throw new Error(`Table ${tableNumber} is ${table.status}; order cannot be placed.`);
      }

      const { subtotal, checkedItems } = await priceItems(db, items, session);

      const now = new Date();
      const orderInsert = await db.collection("orders").insertOne(
        {
          tableId: table._id,
          waiterName,
          customerName,
          status: "Placed",
          createdAt: now,
          timeOfDay: getTimeOfDay(now)
        },
        { session }
      );

      const orderId = orderInsert.insertedId;
      insertedOrderId = orderId;

      await db.collection("orderItems").insertMany(
        checkedItems.map((item) => ({
          orderId,
          menuItemId: item.menuItem._id,
          quantity: item.quantity,
          unitPrice: money(item.unitPrice),
          lineTotal: money(item.lineTotal),
          prepTimeMinutes: item.menuItem.prepTimeMinutes
        })),
        { session }
      );

      const tax = subtotal * TAX_RATE;
      const total = subtotal + tax;

      await db.collection("bills").insertOne(
        {
          orderId,
          subtotal: money(subtotal),
          tax: money(tax),
          total: money(total),
          status: "Unpaid",
          createdAt: now
        },
        { session }
      );

      // Conditional write: only claim the table if it is still Free.
      const assignResult = await db.collection("tables").updateOne(
        { _id: table._id, status: "Free" },
        {
          $set: {
            status: "Occupied",
            customerName,
            assignedWaiter: waiterName,
            currentOrderId: orderId,
            updatedAt: now
          }
        },
        { session }
      );

      if (assignResult.matchedCount !== 1) {
        throw new Error(`Table ${tableNumber} was assigned by another waiter.`);
      }

      return {
        ok: true,
        mode,
        orderId: orderId.toString(),
        tableNumber: Number(tableNumber),
        waiterName,
        customerName,
        timeOfDay: getTimeOfDay(now),
        createdAt: now,
        lineItems: checkedItems.map((item) => ({
          name: item.menuItem.name,
          category: item.menuItem.category,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          prepTimeMinutes: item.menuItem.prepTimeMinutes
        })),
        subtotal: Number(subtotal.toFixed(2)),
        tax: Number(tax.toFixed(2)),
        total: Number(total.toFixed(2))
      };
    };

    if (useTransaction) {
      let result;
      await session.withTransaction(async () => {
        result = await run();
      });
      return result;
    }

    return await run();
  } catch (error) {
    // Standalone mode has no rollback, so remove whatever this attempt wrote.
    if (!useTransaction && insertedOrderId) {
      await db.collection("orderItems").deleteMany({ orderId: insertedOrderId });
      await db.collection("bills").deleteMany({ orderId: insertedOrderId });
      await db.collection("orders").deleteOne({ _id: insertedOrderId });
    }
    return { ok: false, mode, error: error.message };
  } finally {
    if (session) await session.endSession();
  }
}

/*
  Assigns a waiter to a table using a conditional update. This is the fix for
  the lost-update problem demonstrated in the script: the second waiter to
  arrive is rejected instead of silently overwriting the first.
*/
async function assignTable({ tableNumber, waiterName, customerName }) {
  const db = getDb();
  const result = await db.collection("tables").updateOne(
    { tableNumber: Number(tableNumber), status: "Free" },
    {
      $set: {
        status: "Occupied",
        assignedWaiter: waiterName,
        customerName,
        updatedAt: new Date()
      }
    }
  );

  if (result.matchedCount !== 1) {
    return { ok: false, error: `Table ${tableNumber} is no longer free.` };
  }

  return { ok: true, tableNumber: Number(tableNumber), waiterName, customerName };
}

async function freeTable({ tableNumber }) {
  const db = getDb();
  const result = await db.collection("tables").updateOne(
    { tableNumber: Number(tableNumber) },
    {
      $set: { status: "Free", updatedAt: new Date() },
      $unset: { assignedWaiter: "", customerName: "", currentOrderId: "" }
    }
  );

  if (result.matchedCount !== 1) {
    return { ok: false, error: `Table ${tableNumber} does not exist.` };
  }

  return { ok: true, tableNumber: Number(tableNumber) };
}

// Kitchen ticket: pending items across all active orders, longest prep first.
async function kitchenTicket() {
  const db = getDb();
  return db
    .collection("orderItems")
    .aggregate([
      {
        $lookup: {
          from: "orders",
          localField: "orderId",
          foreignField: "_id",
          as: "order"
        }
      },
      { $unwind: "$order" },
      { $match: { "order.status": { $in: ["Placed", "Preparing"] } } },
      {
        $lookup: {
          from: "menuItems",
          localField: "menuItemId",
          foreignField: "_id",
          as: "menuItem"
        }
      },
      { $unwind: "$menuItem" },
      {
        $lookup: {
          from: "tables",
          localField: "order.tableId",
          foreignField: "_id",
          as: "table"
        }
      },
      { $unwind: "$table" },
      {
        $project: {
          _id: 0,
          orderId: { $toString: "$orderId" },
          tableNumber: "$table.tableNumber",
          name: "$menuItem.name",
          category: "$menuItem.category",
          quantity: 1,
          prepTimeMinutes: "$menuItem.prepTimeMinutes",
          status: "$order.status",
          createdAt: "$order.createdAt"
        }
      },
      { $sort: { prepTimeMinutes: -1, createdAt: 1 } }
    ])
    .toArray();
}

async function setOrderStatus({ orderId, status }) {
  const allowed = ["Placed", "Preparing", "Served", "Cancelled", "Paid"];
  if (!allowed.includes(status)) {
    return { ok: false, error: `Invalid status '${status}'.` };
  }

  const db = getDb();
  let _id;
  try {
    _id = new ObjectId(orderId);
  } catch (err) {
    return { ok: false, error: "Invalid order id." };
  }

  const result = await db
    .collection("orders")
    .updateOne({ _id }, { $set: { status } });

  if (result.matchedCount !== 1) return { ok: false, error: "Order not found." };
  return { ok: true, orderId, status };
}

// Best-selling menu items by time of day, same pipeline shape as the script.
async function bestSellers() {
  const db = getDb();
  return db
    .collection("orderItems")
    .aggregate([
      {
        $lookup: {
          from: "orders",
          localField: "orderId",
          foreignField: "_id",
          as: "order"
        }
      },
      { $unwind: "$order" },
      { $match: { "order.status": { $ne: "Cancelled" } } },
      {
        $lookup: {
          from: "menuItems",
          localField: "menuItemId",
          foreignField: "_id",
          as: "menuItem"
        }
      },
      { $unwind: "$menuItem" },
      {
        $group: {
          _id: {
            timeOfDay: "$order.timeOfDay",
            menuItemName: "$menuItem.name",
            category: "$menuItem.category"
          },
          quantitySold: { $sum: "$quantity" },
          grossSales: { $sum: { $toDouble: "$lineTotal" } },
          orderCount: { $addToSet: "$orderId" }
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
    ])
    .toArray();
}

async function summary() {
  const db = getDb();
  const [tables, orders, bills] = await Promise.all([
    db.collection("tables").countDocuments({}),
    db.collection("orders").countDocuments({}),
    db
      .collection("bills")
      .aggregate([
        {
          $group: {
            _id: null,
            revenue: { $sum: { $toDouble: "$total" } },
            count: { $sum: 1 }
          }
        }
      ])
      .toArray()
  ]);

  const occupied = await db.collection("tables").countDocuments({ status: "Occupied" });

  return {
    transactionMode: supportsTransactions(),
    tableCount: tables,
    occupiedCount: occupied,
    orderCount: orders,
    billCount: bills[0] ? bills[0].count : 0,
    revenue: bills[0] ? Number(bills[0].revenue.toFixed(2)) : 0
  };
}

module.exports = {
  TAX_RATE,
  listMenu,
  listTables,
  placeOrder,
  assignTable,
  freeTable,
  kitchenTicket,
  setOrderStatus,
  bestSellers,
  summary,
  getTimeOfDay,
  decimalToNumber
};
