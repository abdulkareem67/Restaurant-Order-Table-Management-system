# Final MongoDB Project Run Instructions

## Final File

Use this file:

```text
FINAL_restaurant_order_table_management_mongodb.js
```

It is the corrected final version and has more than 600 lines.

## Run in PowerShell

Open PowerShell in the project folder and run:

```powershell
cd "C:\Users\abdu\Documents\Codex\2026-06-30\hospitality-entertainment-amp-event-systems-project"
mongosh "mongodb://localhost:27017" ".\outputs\FINAL_restaurant_order_table_management_mongodb.js"
```

## Run in MongoDB Compass

Use **Playgrounds**.

1. Open MongoDB Compass.
2. Connect to `mongodb://localhost:27017`.
3. Open **Playgrounds**.
4. Create a new playground.
5. Copy the full code from `FINAL_restaurant_order_table_management_mongodb.js`.
6. Paste the full code into the playground.
7. Click **Run**.

Do not paste only a small section of the file.

## What Output Means It Worked

You should see sections like:

```text
--- Runtime mode ---
--- Successful order placement ---
--- Failed order placement with unavailable item; should roll back or insert nothing ---
--- Kitchen ticket sorted by preparation time ---
--- Occupied Tables view ---
--- Lost update demonstration, last waiter overwrites assignment ---
--- Lost update resolved with transaction and conditional write ---
--- Best-selling menu items by time of day ---
--- Final verification checklist ---
--- End of final MongoDB project file ---
```

## Check Database After Running

```javascript
use restaurant_order_table_management
show collections
db.tables.find()
db.menuItems.find()
db.orders.find()
db.orderItems.find()
db.bills.find()
db.occupiedTables.find()
db.tables.getIndexes()
```

## Note About Transactions

If MongoDB is running as a replica set, the file uses real MongoDB transactions.

If MongoDB is running as normal standalone MongoDB, the file switches to a safe demo mode using atomic writes so the project still runs and shows the complete result.
