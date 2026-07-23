/* Reports page: summary tiles plus the best-sellers aggregation. */

async function loadSummary() {
  const { data } = await api("/api/summary");
  el("statTables").textContent = data.tableCount;
  el("statOccupied").textContent = data.occupiedCount;
  el("statOrders").textContent = data.orderCount;
  el("statBills").textContent = data.billCount;
  el("statRevenue").textContent = money(data.revenue);
}

async function loadReport() {
  const { data } = await api("/api/reports/best-sellers");
  const body = el("reportBody");

  if (!data.length) {
    body.innerHTML =
      '<tr><td colspan="6" class="empty">No sales data yet. Place an order first.</td></tr>';
    return;
  }

  // Highlight the top row within each time-of-day group.
  const seen = new Set();

  body.innerHTML = data
    .map((row) => {
      const isTop = !seen.has(row.timeOfDay);
      seen.add(row.timeOfDay);

      return `
        <tr>
          <td>${row.timeOfDay}</td>
          <td>
            <strong>${row.menuItemName}</strong>
            ${isTop ? ' <span class="badge">top seller</span>' : ""}
          </td>
          <td>${row.category}</td>
          <td class="num">${row.quantitySold}</td>
          <td class="num">${money(row.grossSales)}</td>
          <td class="num">${row.orderCount}</td>
        </tr>
      `;
    })
    .join("");
}

async function refresh() {
  await Promise.all([loadSummary(), loadReport()]);
}

el("refreshBtn").addEventListener("click", refresh);

refresh();
