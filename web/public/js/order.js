/* Customer ordering page: menu, cart, and order submission. */

const cart = new Map(); // name -> { name, price, quantity }
let menu = [];

async function loadMenu() {
  const { data } = await api("/api/menu");
  menu = data;

  const grid = el("menuGrid");
  if (!menu.length) {
    grid.innerHTML =
      '<div class="empty">No menu items found. Run the mongosh script first to seed the database.</div>';
    return;
  }

  grid.innerHTML = "";
  menu.forEach((item) => {
    const card = document.createElement("div");
    card.className = "menu-item" + (item.isAvailable ? "" : " unavailable");
    card.innerHTML = `
      <div class="name">${item.name}</div>
      <div class="meta">${item.category} &middot; ${item.prepTimeMinutes} min</div>
      <div class="price">${money(item.price)}</div>
    `;

    const btn = document.createElement("button");
    btn.className = "small";
    btn.textContent = item.isAvailable ? "Add to cart" : "Unavailable";
    btn.disabled = !item.isAvailable;
    btn.addEventListener("click", () => addToCart(item));

    card.appendChild(btn);
    grid.appendChild(card);
  });
}

async function loadTables() {
  const { data } = await api("/api/tables");
  const select = el("tableSelect");
  const free = data.filter((t) => t.status === "Free");

  if (!free.length) {
    select.innerHTML = '<option value="">No free tables available</option>';
    return;
  }

  select.innerHTML = free
    .map(
      (t) =>
        `<option value="${t.tableNumber}">Table ${t.tableNumber} (seats ${t.capacity})</option>`
    )
    .join("");
}

function addToCart(item) {
  const existing = cart.get(item.name);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.set(item.name, { name: item.name, price: item.price, quantity: 1 });
  }
  renderCart();
}

function changeQuantity(name, delta) {
  const line = cart.get(name);
  if (!line) return;
  line.quantity += delta;
  if (line.quantity < 1) cart.delete(name);
  renderCart();
}

function renderCart() {
  const container = el("cartLines");
  const totals = el("totals");

  if (cart.size === 0) {
    container.innerHTML = '<div class="empty">No items added yet.</div>';
    totals.style.display = "none";
    return;
  }

  container.innerHTML = "";
  let subtotal = 0;

  cart.forEach((line) => {
    subtotal += line.price * line.quantity;

    const row = document.createElement("div");
    row.className = "cart-line";
    row.innerHTML = `
      <span>${line.name}</span>
      <span class="row">
        <span style="color:var(--text-dim)">${line.quantity} &times; ${money(line.price)}</span>
        <strong>${money(line.price * line.quantity)}</strong>
      </span>
    `;

    const controls = document.createElement("span");
    controls.className = "row";

    const minus = document.createElement("button");
    minus.className = "ghost small";
    minus.textContent = "-";
    minus.addEventListener("click", () => changeQuantity(line.name, -1));

    const plus = document.createElement("button");
    plus.className = "ghost small";
    plus.textContent = "+";
    plus.addEventListener("click", () => changeQuantity(line.name, 1));

    controls.append(minus, plus);
    row.appendChild(controls);
    container.appendChild(row);
  });

  const tax = subtotal * 0.1;
  el("subtotal").textContent = money(subtotal);
  el("tax").textContent = money(tax);
  el("total").textContent = money(subtotal + tax);
  totals.style.display = "block";
}

async function placeOrder() {
  clearMessage("orderMsg");

  const fullName = el("customerName").value.trim();
  const phone = el("customerPhone").value.trim();
  const email = el("customerEmail").value.trim();
  const waiterName = el("waiterName").value.trim();
  const tableNumber = el("tableSelect").value;

  if (!fullName || !phone) {
    return showMessage("orderMsg", "Customer name and phone are required.", "err");
  }
  if (!waiterName) {
    return showMessage("orderMsg", "Waiter name is required.", "err");
  }
  if (!tableNumber) {
    return showMessage("orderMsg", "No free table is selected.", "err");
  }
  if (cart.size === 0) {
    return showMessage("orderMsg", "Add at least one menu item to the cart.", "err");
  }

  const btn = el("placeBtn");
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    // 1. Save the user data (customer record + data/ folder file).
    const customerRes = await api("/api/customers", {
      method: "POST",
      body: JSON.stringify({ fullName, phone, email })
    });

    if (!customerRes.data.ok) {
      return showMessage("orderMsg", customerRes.data.error, "err");
    }

    // 2. Place the order against the same logic the mongosh script uses.
    const orderRes = await api("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        tableNumber: Number(tableNumber),
        waiterName,
        customerName: fullName,
        items: Array.from(cart.values()).map((line) => ({
          name: line.name,
          quantity: line.quantity
        }))
      })
    });

    const result = orderRes.data;

    if (!result.ok) {
      showMessage("orderMsg", `Order rejected: ${result.error}`, "err");
      el("receiptPanel").style.display = "none";
      return;
    }

    showMessage(
      "orderMsg",
      `Order saved. Total ${money(result.total)}. Customer file and order file written to the data folder.`,
      "ok"
    );

    el("receipt").textContent = JSON.stringify(result, null, 2);
    el("receiptPanel").style.display = "block";

    cart.clear();
    renderCart();
    await loadTables();
  } catch (error) {
    showMessage("orderMsg", `Request failed: ${error.message}`, "err");
  } finally {
    btn.disabled = false;
    btn.textContent = "Place Order";
  }
}

el("placeBtn").addEventListener("click", placeOrder);
el("clearBtn").addEventListener("click", () => {
  cart.clear();
  renderCart();
});

loadMenu();
loadTables();
