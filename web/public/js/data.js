/* Saved user data page: lists the data/ folder and reads files on demand. */

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function loadFiles() {
  const { data } = await api("/api/saved-files");
  const body = el("filesBody");

  if (!data.length) {
    body.innerHTML =
      '<tr><td colspan="4" class="empty">No files yet. Place an order to create one.</td></tr>';
    return;
  }

  body.innerHTML = "";
  data.forEach((file) => {
    const tr = document.createElement("tr");

    const typeCell = document.createElement("td");
    typeCell.innerHTML = `<span class="badge">${file.kind}</span>`;

    const nameCell = document.createElement("td");
    const link = document.createElement("button");
    link.className = "ghost small";
    link.textContent = file.fileName;
    link.addEventListener("click", () => viewFile(file.kind, file.fileName));
    nameCell.appendChild(link);

    const sizeCell = document.createElement("td");
    sizeCell.className = "num";
    sizeCell.textContent = formatSize(file.sizeBytes);

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(file.savedAt);

    tr.append(typeCell, nameCell, sizeCell, dateCell);
    body.appendChild(tr);
  });
}

async function viewFile(kind, fileName) {
  const url = `/api/saved-files/view?kind=${encodeURIComponent(kind)}&file=${encodeURIComponent(fileName)}`;
  const { data } = await api(url);
  el("viewerHint").textContent = fileName;
  el("viewer").textContent = JSON.stringify(data, null, 2);
}

async function loadCustomers() {
  const { data } = await api("/api/customers");
  const body = el("customersBody");

  if (!data.length) {
    body.innerHTML = '<tr><td colspan="4" class="empty">No customers saved yet.</td></tr>';
    return;
  }

  body.innerHTML = data
    .map(
      (c) => `
      <tr>
        <td><strong>${c.fullName}</strong></td>
        <td>${c.phone}</td>
        <td>${c.email || "-"}</td>
        <td>${formatDate(c.createdAt)}</td>
      </tr>
    `
    )
    .join("");
}

async function refresh() {
  await Promise.all([loadFiles(), loadCustomers()]);
}

el("refreshBtn").addEventListener("click", refresh);

refresh();
