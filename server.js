process.env.GRADEOS_LOCAL_DB = "1";

const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { handleAuth, handleDb, hasRemoteStorage } = require("./api/_backend");

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;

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

const BLOCKED_PREFIXES = ["/data", "/api", "/supabase", "/.git", "/.vscode", "/.vercel"];
const BLOCKED_FILES = new Set(["/server.js", "/.gitignore", "/.vercelignore", "/.vercel-whoami.txt"]);

function sendJson(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/api/config") {
      const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
      const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
      const mode = supabaseUrl && supabaseAnonKey ? "supabase" : hasRemoteStorage() ? "api" : "unconfigured";
      return sendJson(res, 200, {
        mode,
        supabaseUrl,
        supabaseAnonKey,
        remoteDbConfigured: hasRemoteStorage(),
      });
    }

    if (pathname === "/api/auth") {
      return await handleAuth(req, res, url.searchParams.get("action") || "");
    }

    if (pathname === "/api/db") {
      return await handleDb(req, res);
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
