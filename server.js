const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const DB_TMP = path.join(DATA_DIR, "db.json.tmp");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

const BLOCKED_PREFIXES = ["/data", "/api", "/.git", "/.vscode", "/.vercel"];
const BLOCKED_FILES = new Set(["/server.js", "/.gitignore", "/.vercelignore", "/.vercel-whoami.txt"]);

let writeQueue = Promise.resolve();

function sendJson(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function readBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function readDbFile() {
  try {
    const text = await fsp.readFile(DB_FILE, "utf8");
    return JSON.parse(text);
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

function writeDbFile(payload) {
  writeQueue = writeQueue.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(DB_TMP, JSON.stringify(payload, null, 2), "utf8");
    await fsp.rename(DB_TMP, DB_FILE);
  });
  return writeQueue;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/api/db") {
      if (req.method === "GET") {
        const current = await readDbFile();
        return sendJson(res, 200, current);
      }
      if (req.method === "PUT") {
        const raw = await readBody(req);
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { ok: false, error: "invalid json" });
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return sendJson(res, 400, { ok: false, error: "invalid db object" });
        }
        await writeDbFile(parsed);
        return sendJson(res, 200, { ok: true, revision: Number(parsed.revision) || 0 });
      }
      return sendJson(res, 405, { ok: false, error: "method not allowed" });
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    const cleanPath = pathname === "/" ? "/index.html" : pathname;
    if (BLOCKED_FILES.has(cleanPath) || BLOCKED_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    const resolved = path.resolve(ROOT, "." + cleanPath);
    if (!resolved.startsWith(ROOT + path.sep) && resolved !== ROOT) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    const stat = await fsp.stat(resolved).catch(() => null);
    if (!stat || !stat.isFile()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": ext === ".html" ? "no-store" : "no-cache",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(resolved).pipe(res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: "internal error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`GradeOS server running at http://localhost:${PORT}`);
});
