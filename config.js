const { hasRemoteStorage } = require("./_backend");

module.exports = async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  const mode = supabaseUrl && supabaseAnonKey ? "supabase" : hasRemoteStorage() ? "api" : "unconfigured";

  return res.status(200).json({
    mode,
    supabaseUrl,
    supabaseAnonKey,
    remoteDbConfigured: hasRemoteStorage(),
  });
};
