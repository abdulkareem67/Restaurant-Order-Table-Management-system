/*
  Backend web server for the Restaurant Order & Table Management project.

  Uses only Node's built-in http module plus the official mongodb driver, so
  the whole app runs with a single dependency.

    node server.js        ->  http://localhost:3000
*/

const http = require("http");
const fs = require("fs");
const path = require("path");

const db = require("./lib/db");
const restaurant = require("./lib/restaurant");
const customers = require("./lib/customers");
const storage = require("./lib/storage");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(storage.toPlain(payload));
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      // Simple guard against oversized request bodies.
      if (raw.length > 1e6) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error("Request body is not valid JSON."));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, pathname) {
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = path.join(PUBLIC_DIR, relative);

  // Block path traversal outside the public folder.
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h1>404 - Page not found</h1><p><a href='/'>Back to the app</a></p>");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(content);
  });
}

async function handleApi(req, res, pathname, url) {
  const method = req.method;

  // ---- Read endpoints -----------------------------------------------------
  if (method === "GET" && pathname === "/api/menu") {
    return sendJson(res, 200, await restaurant.listMenu());
  }
  if (method === "GET" && pathname === "/api/tables") {
    return sendJson(res, 200, await restaurant.listTables());
  }
  if (method === "GET" && pathname === "/api/kitchen") {
    return sendJson(res, 200, await restaurant.kitchenTicket());
  }
  if (method === "GET" && pathname === "/api/reports/best-sellers") {
    return sendJson(res, 200, await restaurant.bestSellers());
  }
  if (method === "GET" && pathname === "/api/summary") {
    return sendJson(res, 200, await restaurant.summary());
  }
  if (method === "GET" && pathname === "/api/customers") {
    return sendJson(res, 200, await customers.listCustomers());
  }

  // ---- Saved data folder --------------------------------------------------
  if (method === "GET" && pathname === "/api/saved-files") {
    return sendJson(res, 200, storage.listSavedFiles());
  }
  if (method === "GET" && pathname === "/api/saved-files/view") {
    const kind = url.searchParams.get("kind");
    const fileName = url.searchParams.get("file");
    try {
      return sendJson(res, 200, storage.readSavedFile(kind, fileName));
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // ---- Write endpoints ----------------------------------------------------
  if (method === "POST" && pathname === "/api/customers") {
    const body = await readBody(req);
    const result = await customers.saveCustomer(body);
    return sendJson(res, result.ok ? 201 : 400, result);
  }

  if (method === "POST" && pathname === "/api/orders") {
    const body = await readBody(req);
    const result = await restaurant.placeOrder(body);

    if (result.ok) {
      // Mirror the placed order into the data/ folder.
      result.savedToFile = storage.saveOrderFile(result);
    } else {
      storage.logActivity(`order rejected: ${result.error}`);
    }

    return sendJson(res, result.ok ? 201 : 400, result);
  }

  if (method === "POST" && pathname === "/api/tables/assign") {
    const body = await readBody(req);
    const result = await restaurant.assignTable(body);
    return sendJson(res, result.ok ? 200 : 409, result);
  }

  if (method === "POST" && pathname === "/api/tables/free") {
    const body = await readBody(req);
    const result = await restaurant.freeTable(body);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  if (method === "POST" && pathname === "/api/orders/status") {
    const body = await readBody(req);
    const result = await restaurant.setOrderStatus(body);
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  return sendJson(res, 404, { ok: false, error: `Unknown API route: ${pathname}` });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  try {
    if (pathname.startsWith("/api/")) {
      await handleApi(req, res, pathname, url);
    } else {
      serveStatic(req, res, pathname);
    }
  } catch (error) {
    console.error("Request failed:", error);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: error.message });
    }
  }
});

async function start() {
  storage.ensureDirs();
  await db.connect();
  await customers.ensureCollection();

  server.listen(PORT, () => {
    console.log(`\nRestaurant web app running at http://localhost:${PORT}`);
    console.log(`Database : ${db.DB_NAME} on ${db.MONGO_URL}`);
    console.log(`User data folder: ${storage.DATA_DIR}\n`);
  });
}

process.on("SIGINT", async () => {
  console.log("\nShutting down...");
  await db.close();
  process.exit(0);
});

start().catch((err) => {
  console.error("Failed to start server:", err.message);
  console.error("Is MongoDB running on mongodb://localhost:27017 ?");
  process.exit(1);
});
