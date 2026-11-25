const REDIS_KEY = "gradeos:db";

function redisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function redisCommand(cfg, command) {
  const response = await fetch(cfg.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${cfg.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(command),
  });
  if (!response.ok) {
    throw new Error(`Redis REST failed: ${response.status}`);
  }
  return response.json();
}

module.exports = async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const cfg = redisConfig();
  if (!cfg) {
    return res.status(501).json({
      ok: false,
      error: "REMOTE_DB_NOT_CONFIGURED",
      message: "Connect Upstash Redis / Vercel KV (KV_REST_API_URL & KV_REST_API_TOKEN) to persist across devices.",
    });
  }

  try {
    if (req.method === "GET") {
      const data = await redisCommand(cfg, ["GET", REDIS_KEY]);
      if (!data || data.result == null) return res.status(200).json(null);
      const parsed = typeof data.result === "string" ? JSON.parse(data.result) : data.result;
      return res.status(200).json(parsed);
    }

    if (req.method === "PUT") {
      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).json({ ok: false, error: "invalid db object" });
      }
      await redisCommand(cfg, ["SET", REDIS_KEY, JSON.stringify(body)]);
      return res.status(200).json({ ok: true, revision: Number(body.revision) || 0 });
    }

    return res.status(405).json({ ok: false, error: "method not allowed" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, error: "db_error" });
  }
};
