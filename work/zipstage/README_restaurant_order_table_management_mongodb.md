# Restaurant Order & Table Management System - MongoDB Version

## Files

- `restaurant_order_table_management_mongodb.js` - complete `mongosh` script with collections, validation, indexes, view, transactional functions, lost-update demo, and reports.

## How to Run

```powershell
mongosh "mongodb://localhost:27017" .\outputs\restaurant_order_table_management_mongodb.js
```

MongoDB multi-document transactions require a replica set or sharded cluster. For local development, start MongoDB as a single-node replica set before testing the transaction examples.

## SQL Requirement Mapped to MongoDB

| SQL Requirement | MongoDB Implementation |
|---|---|
| Tables, MenuItems, Orders, OrderItems, Bills tables | `tables`, `menuItems`, `orders`, `orderItems`, `bills` collections |
| Foreign keys | Stored as `ObjectId` references and enforced in transaction logic |
| Stored procedure to place order | `placeOrder(...)` JavaScript function using a MongoDB session transaction |
| TRY-CATCH transaction rollback | `try/catch`, `startTransaction`, `commitTransaction`, `abortTransaction` |
| Insert ordered items in a loop | `for...of` loop over requested items |
| Rollback if menu item unavailable | throws error if `isAvailable` is false |
| Function using cursor for kitchen ticket | `generateKitchenTicket(orderId)` iterates an aggregation cursor |
| Kitchen ticket sorted by prep time | `$sort: { prepTimeMinutes: -1 }` |
| View for Occupied Tables | `db.createView("occupiedTables", "tables", [...])` |
| Index on TableNumber | `db.tables.createIndex({ tableNumber: 1 }, { unique: true })` |
| Lost update demonstration | `demonstrateLostUpdate()` shows stale read causing overwrite |
| Lost update resolution | `assignTableSafely(...)` uses transaction plus conditional update |
| Optimized JOIN queries | Aggregation pipelines with `$lookup`, `$unwind`, `$group`, and supporting indexes |

## Important Note About Foreign Keys

MongoDB does not have built-in relational foreign key constraints. This project uses the normal MongoDB pattern:

- store referenced document IDs such as `orders.tableId`, `orderItems.orderId`, `orderItems.menuItemId`, and `bills.orderId`
- validate document structure with `$jsonSchema`
- enforce cross-collection integrity in the transactional application logic

That gives the project the same business protection expected from the SQL version while staying idiomatic for MongoDB.

## Main Functions

`placeOrder({ tableNumber, waiterName, customerName, items })`

- checks whether the table exists and is `Free`
- loops through ordered items
- verifies every menu item exists and is available
- inserts one order
- inserts many order item documents
- calculates subtotal, tax, and total
- inserts a bill
- marks the table as `Occupied`
- commits or rolls back as one atomic transaction

`generateKitchenTicket(orderId)`

- joins `orderItems` to `menuItems`
- sorts items by `prepTimeMinutes`
- uses cursor iteration to build the ticket lines

`demonstrateLostUpdate()`

- simulates two waiters reading the same free table
- waiter A writes an assignment
- waiter B writes based on stale data
- final result shows waiter B overwrote waiter A

`assignTableSafely({ tableNumber, waiterName, customerName })`

- performs a conditional update where `status` must still be `Free`
- returns failure for the second waiter instead of overwriting the first assignment

## Report Queries

The script includes two optimized report functions:

- `bestSellingMenuItemsByTimeOfDay()` - full ranking by time-of-day bucket
- `topMenuItemPerTimeOfDay()` - top seller only for each bucket

Supporting indexes:

```javascript
db.orders.createIndex({ createdAt: 1, timeOfDay: 1 });
db.orderItems.createIndex({ orderId: 1 });
db.orderItems.createIndex({ menuItemId: 1, orderId: 1 });
db.menuItems.createIndex({ name: 1 }, { unique: true });
```
