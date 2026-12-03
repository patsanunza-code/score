const { handleAuth } = require("./_backend");

module.exports = async function handler(req, res) {
  const url = new URL(req.url || "/api/auth", `http://${req.headers.host || "localhost"}`);
  const action = url.searchParams.get("action") || "";
  return handleAuth(req, res, action);
};
