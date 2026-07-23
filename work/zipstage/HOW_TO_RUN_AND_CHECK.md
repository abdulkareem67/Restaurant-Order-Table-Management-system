# How to Run and Check the MongoDB Project

## Why You Are Seeing Syntax Errors

If the error starts like this:

```text
> 1 | grossSales: { $sum: { $toDouble: "$items.lineTotal" } },
```

then you pasted only a small middle part of the code. That line cannot run by itself. It must be inside the full aggregation function.

Do not paste random lines from the file one by one. Run the whole file, or paste the whole file into a MongoDB Playground.

## Best Method: Run from PowerShell

First exit MongoDB shell if you are inside it:

```javascript
.exit
```

Then open PowerShell and run:

```powershell
cd "C:\Users\abdu\Documents\Codex\2026-06-30\hospitality-entertainment-amp-event-systems-project"
mongosh "mongodb://localhost:27017" ".\outputs\restaurant_order_table_management_mongodb.js"
```

## If You Are Using MongoDB Compass

Use **Playgrounds**, not the normal collection filter/search box.

1. Open MongoDB Compass.
2. Connect to `mongodb://localhost:27017`.
3. Open **Playgrounds**.
4. Create a new playground.
5. Open this file:

```text
C:\Users\abdu\Documents\Codex\2026-06-30\hospitality-entertainment-amp-event-systems-project\outputs\restaurant_order_table_management_mongodb.js
```

6. Copy the entire file content.
7. Paste the entire content into the Compass Playground.
8. Click **Run**.

## Do Not Paste This Into MongoDB Shell

This is a PowerShell command only:

```powershell
mongosh "mongodb://localhost:27017" ".\outputs\restaurant_order_table_management_mongodb.js"
```

If you paste that inside MongoDB shell, you will get a syntax error.

## How to Check It Worked

After running the full script, run these commands in MongoDB shell or Compass Playground:

```javascript
use("restaurant_order_table_management")
show collections
```

You should see:

```text
bills
menuItems
occupiedTables
orderItems
orders
tables
```

Check data:

```javascript
db.tables.find()
db.menuItems.find()
db.orders.find()
db.orderItems.find()
db.bills.find()
```

Check occupied tables view:

```javascript
db.occupiedTables.find()
```

Check table number index:

```javascript
db.tables.getIndexes()
```

You should see an index like:

```javascript
{ tableNumber: 1 }
```

## If Transaction Error Appears

If you see this:

```text
Transaction numbers are only allowed on a replica set member or mongos
```

then your MongoDB is running in standalone mode. The code is correct, but MongoDB transactions need replica set mode.

For class demonstration, you can still show:

- collections
- validation
- indexes
- view
- aggregation reports
- lost update concept

But the full transaction demo requires replica set mode.
