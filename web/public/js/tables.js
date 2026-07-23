/* Table dashboard: status grid, waiter assignment, freeing tables. */

async function loadTables() {
  const { data } = await api("/api/tables");
  const grid = el("tableGrid");

  if (!data.length) {
    grid.innerHTML =
      '<div class="empty">No tables found. Run the mongosh script first to seed the database.</div>';
    return;
  }

  grid.innerHTML = "";
  data.forEach((table) => {
    const card = document.createElement("div");
    card.className = `table-card ${table.status.toLowerCase()}`;
    card.innerHTML = `
      <div class="num">Table ${table.tableNumber}</div>
      <span class="badge ${table.status.toLowerCase()}">${table.status}</span>
      <div class="meta">
        Seats ${table.capacity}<br>
        Waiter: ${table.assignedWaiter || "-"}<br>
        Customer: ${table.customerName || "-"}
      </div>
    `;

    if (table.status !== "Free") {
      const btn = document.createElement("button");
      btn.className = "ghost small";
      btn.style.marginTop = "10px";
      btn.textContent = "Mark Free";
      btn.addEventListener("click", () => freeTable(table.tableNumber));
      card.appendChild(btn);
    }

    grid.appendChild(card);
  });

  // Only free tables can be assigned.
  const free = data.filter((t) => t.status === "Free");
  const select = el("assignTable");
  select.innerHTML = free.length
    ? free
        .map((t) => `<option value="${t.tableNumber}">Table ${t.tableNumber}</option>`)
        .join("")
    : '<option value="">No free tables</option>';
}

async function assignTable() {
  clearMessage("tableMsg");

  const tableNumber = el("assignTable").value;
  const waiterName = el("assignWaiter").value.trim();
  const customerName = el("assignCustomer").value.trim();

  if (!tableNumber) return showMessage("tableMsg", "No free table selected.", "err");
  if (!waiterName || !customerName) {
    return showMessage("tableMsg", "Waiter name and customer name are required.", "err");
  }

  const { data } = await api("/api/tables/assign", {
    method: "POST",
    body: JSON.stringify({ tableNumber: Number(tableNumber), waiterName, customerName })
  });

  if (data.ok) {
    showMessage(
      "tableMsg",
      `Table ${data.tableNumber} assigned to ${data.waiterName}.`,
      "ok"
    );
  } else {
    showMessage("tableMsg", `Rejected: ${data.error}`, "err");
  }

  await loadTables();
}

async function freeTable(tableNumber) {
  const { data } = await api("/api/tables/free", {
    method: "POST",
    body: JSON.stringify({ tableNumber })
  });

  if (data.ok) {
    showMessage("tableMsg", `Table ${tableNumber} is now Free.`, "ok");
  } else {
    showMessage("tableMsg", data.error, "err");
  }

  await loadTables();
}

el("assignBtn").addEventListener("click", assignTable);
el("refreshBtn").addEventListener("click", loadTables);

loadTables();
