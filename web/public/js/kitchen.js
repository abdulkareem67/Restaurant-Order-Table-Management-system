/* Kitchen display: pending items sorted by preparation time. */

async function loadTicket() {
  const { data } = await api("/api/kitchen");
  const body = el("ticketBody");

  if (!data.length) {
    body.innerHTML =
      '<tr><td colspan="7" class="empty">No active orders. Place an order to see it here.</td></tr>';
    return;
  }

  body.innerHTML = "";
  data.forEach((row) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>Table ${row.tableNumber}</td>
      <td><strong>${row.name}</strong></td>
      <td>${row.category}</td>
      <td class="num">${row.quantity}</td>
      <td class="num">${row.prepTimeMinutes}</td>
      <td><span class="badge">${row.status}</span></td>
    `;

    const actionCell = document.createElement("td");
    const next = row.status === "Placed" ? "Preparing" : "Served";
    const btn = document.createElement("button");
    btn.className = "small";
    btn.textContent = `Mark ${next}`;
    btn.addEventListener("click", () => updateStatus(row.orderId, next));
    actionCell.appendChild(btn);

    tr.appendChild(actionCell);
    body.appendChild(tr);
  });
}

async function updateStatus(orderId, status) {
  const { data } = await api("/api/orders/status", {
    method: "POST",
    body: JSON.stringify({ orderId, status })
  });

  if (data.ok) {
    showMessage("kitchenMsg", `Order marked ${status}.`, "ok");
  } else {
    showMessage("kitchenMsg", data.error, "err");
  }

  await loadTicket();
}

el("refreshBtn").addEventListener("click", loadTicket);

loadTicket();
setInterval(loadTicket, 10000);
