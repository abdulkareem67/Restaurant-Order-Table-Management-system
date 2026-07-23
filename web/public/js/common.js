/* Shared helpers used by every page. */

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await res.json();
  return { status: res.status, data };
}

function money(value) {
  return Number(value || 0).toFixed(2);
}

function el(id) {
  return document.getElementById(id);
}

function showMessage(id, text, kind) {
  const box = el(id);
  if (!box) return;
  box.textContent = text;
  box.className = `msg show ${kind}`;
}

function clearMessage(id) {
  const box = el(id);
  if (box) box.className = "msg";
}

function formatDate(value) {
  if (!value) return "-";
  const d = new Date(value);
  return d.toLocaleString();
}

// Marks the current page in the nav and fills the runtime-mode pill.
async function initChrome() {
  const here = location.pathname === "/" ? "/index.html" : location.pathname;
  document.querySelectorAll("nav a").forEach((link) => {
    if (link.getAttribute("href") === here) link.classList.add("active");
  });

  const pill = el("modePill");
  if (!pill) return;

  try {
    const { data } = await api("/api/summary");
    pill.textContent = data.transactionMode
      ? "Replica set - real transactions"
      : "Standalone - atomic write mode";
  } catch (err) {
    pill.textContent = "Backend unreachable";
  }
}

document.addEventListener("DOMContentLoaded", initChrome);
