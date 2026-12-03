const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");

const REDIS_DB_KEY = "gradeos:db";
const REDIS_SESSIONS_KEY = "gradeos:sessions";
const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const DB_COLLECTIONS = [
  "users",
  "subjects",
  "classes",
  "enrollments",
  "categories",
  "items",
  "scores",
  "groups",
  "announcements",
  "messages",
  "notifications",
  "audit",
  "scales",
  "journals",
  "checks",
];

let localWriteQueue = Promise.resolve();

function blankDb() {
  return {
    settings: { teacherInviteCode: "TEACHER-2026", schoolName: "ระบบจัดการคะแนน" },
    users: [],
    subjects: [],
    classes: [],
    enrollments: [],
    categories: [],
    items: [],
    scores: [],
    groups: [],
    announcements: [],
    messages: [],
    notifications: [],
    audit: [],
    scales: [],
    journals: [],
    checks: [],
    revision: 0,
  };
}

function normalizeDb(raw) {
  const db = blankDb();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return db;
  if (raw.settings && typeof raw.settings === "object") {
    db.settings = { ...db.settings, ...raw.settings };
  }
  for (const key of DB_COLLECTIONS) {
    if (Array.isArray(raw[key])) db[key] = raw[key];
  }
  db.revision = Number(raw.revision) || 0;
  return db;
}

function redisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

function isLocalDbMode() {
  return process.env.GRADEOS_LOCAL_DB === "1";
}

function localPaths() {
  const dataDir = process.env.GRADEOS_DATA_DIR || path.join(process.cwd(), "data");
  return {
    dataDir,
    dbFile: path.join(dataDir, "db.json"),
    dbTmp: path.join(dataDir, "db.json.tmp"),
    sessionsFile: path.join(dataDir, "sessions.json"),
    sessionsTmp: path.join(dataDir, "sessions.json.tmp"),
  };
}

function hasRemoteStorage() {
  return Boolean(redisConfig() || isLocalDbMode());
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
  if (!response.ok) throw new Error(`Redis REST failed: ${response.status}`);
  return response.json();
}

async function readStoreValue(kind) {
  const cfg = redisConfig();
  if (cfg) {
    const key = kind === "sessions" ? REDIS_SESSIONS_KEY : REDIS_DB_KEY;
    const res = await redisCommand(cfg, ["GET", key]);
    if (!res || res.result == null) return null;
    return typeof res.result === "string" ? JSON.parse(res.result) : res.result;
  }
  if (isLocalDbMode()) {
    const paths = localPaths();
    const target = kind === "sessions" ? paths.sessionsFile : paths.dbFile;
    try {
      const text = await fs.readFile(target, "utf8");
      return JSON.parse(text);
    } catch (err) {
      if (err.code === "ENOENT") return null;
      throw err;
    }
  }
  const err = new Error("REMOTE_DB_NOT_CONFIGURED");
  err.code = "REMOTE_DB_NOT_CONFIGURED";
  throw err;
}

async function writeStoreValue(kind, value) {
  const cfg = redisConfig();
  if (cfg) {
    const key = kind === "sessions" ? REDIS_SESSIONS_KEY : REDIS_DB_KEY;
    await redisCommand(cfg, ["SET", key, JSON.stringify(value)]);
    return;
  }
  if (isLocalDbMode()) {
    const paths = localPaths();
    const file = kind === "sessions" ? paths.sessionsFile : paths.dbFile;
    const tmp = kind === "sessions" ? paths.sessionsTmp : paths.dbTmp;
    localWriteQueue = localWriteQueue.then(async () => {
      await fs.mkdir(paths.dataDir, { recursive: true });
      await fs.writeFile(tmp, JSON.stringify(value, null, 2), "utf8");
      await fs.rename(tmp, file);
    });
    await localWriteQueue;
    return;
  }
  const err = new Error("REMOTE_DB_NOT_CONFIGURED");
  err.code = "REMOTE_DB_NOT_CONFIGURED";
  throw err;
}

async function loadDb() {
  return normalizeDb(await readStoreValue("db"));
}

async function saveDb(db) {
  await writeStoreValue("db", db);
}

async function loadSessions() {
  const raw = await readStoreValue("sessions");
  const now = Date.now();
  const map = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const clean = {};
  let pruned = false;
  for (const [token, entry] of Object.entries(map)) {
    if (entry && entry.userId && Number(entry.expiresAt) > now) {
      clean[token] = entry;
    } else {
      pruned = true;
    }
  }
  if (pruned && Object.keys(map).length > 0) {
    await writeStoreValue("sessions", clean).catch(() => {});
  }
  return clean;
}

async function saveSessions(sessions) {
  await writeStoreValue("sessions", sessions);
}

function uid(prefix = "id") {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}${Date.now().toString(36)}`;
}

function pbkdf2Hash(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(String(password), String(salt), 60000, 32, "sha256", (err, derived) => {
      if (err) reject(err);
      else resolve(derived.toString("hex"));
    });
  });
}

async function hashPassword(password) {
  const salt = uid("salt");
  const passwordHash = await pbkdf2Hash(password, salt);
  return { salt, passwordHash };
}

async function verifyPassword(user, password) {
  if (!user?.salt || !user?.passwordHash) return false;
  const computed = await pbkdf2Hash(password, user.salt);
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(String(user.passwordHash), "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function studentEmail(code) {
  const id = String(code || "").trim().toLowerCase();
  return id ? `${id}@banphai.ac.th` : "";
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, salt, ...safe } = user;
  return safe;
}

function sanitizeDbForUser(db, actor) {
  const isAdmin = actor.role === "admin";
  const isTeacher = actor.role === "teacher";
  const mySubjectIds = new Set(db.subjects.filter((s) => s.teacherId === actor.id).map((s) => s.id));
  const myEnrolledClassIds = new Set(db.enrollments.filter((e) => e.studentId === actor.id).map((e) => e.classId));
  const myEnrolledSubjectIds = new Set(
    db.classes.filter((c) => myEnrolledClassIds.has(c.id)).map((c) => c.subjectId)
  );

  const visibleSubjects = isAdmin
    ? db.subjects
    : db.subjects.filter((s) => (isTeacher ? s.teacherId === actor.id : myEnrolledSubjectIds.has(s.id)));
  const visibleSubjectIds = new Set(visibleSubjects.map((s) => s.id));
  const visibleClasses = db.classes.filter((c) => visibleSubjectIds.has(c.subjectId));
  const visibleClassIds = new Set(visibleClasses.map((c) => c.id));
  const visibleEnrollments = isAdmin || isTeacher
    ? db.enrollments.filter((e) => visibleClassIds.has(e.classId))
    : db.enrollments.filter((e) => e.studentId === actor.id);
  const visibleEnrollIds = new Set(visibleEnrollments.map((e) => e.id));

  const teacherIdsForStudent = new Set(visibleSubjects.map((s) => s.teacherId));
  const visibleUsers = db.users
    .filter((u) => {
      if (isAdmin) return true;
      if (u.id === actor.id) return true;
      if (isTeacher) return u.role === "student";
      return teacherIdsForStudent.has(u.id);
    })
    .map(sanitizeUser);

  return {
    settings: db.settings,
    revision: db.revision,
    users: visibleUsers,
    subjects: visibleSubjects,
    classes: visibleClasses,
    enrollments: visibleEnrollments,
    categories: db.categories.filter((c) => visibleSubjectIds.has(c.subjectId)),
    items: db.items.filter((i) => visibleSubjectIds.has(i.subjectId)),
    scores: db.scores.filter((s) => {
      if (!visibleEnrollIds.has(s.enrollmentId)) return false;
      if (isAdmin || isTeacher) return true;
      return Boolean(s.published);
    }),
    groups: db.groups.filter((g) => visibleSubjectIds.has(g.subjectId)),
    announcements: db.announcements.filter((a) => visibleSubjectIds.has(a.subjectId)),
    messages: db.messages.filter((m) => isAdmin || m.fromId === actor.id || m.toId === actor.id || mySubjectIds.has(m.subjectId)),
    notifications: db.notifications.filter((n) => isAdmin || n.userId === actor.id),
    audit: db.audit.filter((a) => isAdmin || mySubjectIds.has(a.subjectId)),
    scales: db.scales.filter((s) => visibleSubjectIds.has(s.subjectId)),
    journals: db.journals.filter((j) => visibleSubjectIds.has(j.subjectId) && (isAdmin || isTeacher || visibleEnrollIds.has(j.enrollmentId))),
    checks: db.checks.filter((c) => visibleSubjectIds.has(c.subjectId) && (isAdmin || isTeacher || visibleEnrollIds.has(c.enrollmentId))),
  };
}

function findUserByLogin(users, login) {
  const key = String(login || "").trim().toLowerCase();
  if (!key) return null;
  const direct = users.find(
    (u) =>
      String(u.username || "").toLowerCase() === key ||
      String(u.email || "").toLowerCase() === key ||
      (u.contactEmail && String(u.contactEmail).toLowerCase() === key)
  );
  if (direct) return direct;
  const byCode = users.filter((u) => u.studentCode && String(u.studentCode).trim().toLowerCase() === key);
  return byCode.length === 1 ? byCode[0] : null;
}

function bearerToken(req) {
  const auth = req.headers?.authorization || "";
  if (!auth.toLowerCase().startsWith("bearer ")) return "";
  return auth.slice(7).trim();
}

async function authenticateRequest(req) {
  const token = bearerToken(req);
  if (!token) return null;
  const [sessions, db] = await Promise.all([loadSessions(), loadDb()]);
  const entry = sessions[token];
  if (!entry || Number(entry.expiresAt) <= Date.now()) return null;
  const user = db.users.find((u) => u.id === entry.userId);
  if (!user || user.status === "disabled") return null;
  return { token, entry, user, sessions, db };
}

function mergeScopedRecords(existingRows, incomingRows, canControlExisting, canAcceptIncoming) {
  const kept = existingRows.filter((row) => !canControlExisting(row));
  const accepted = incomingRows.filter((row) => canAcceptIncoming(row));
  const byId = new Map();
  for (const row of kept) byId.set(row.id, row);
  for (const row of accepted) byId.set(row.id, row);
  return [...byId.values()];
}

async function parseJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") return JSON.parse(req.body || "{}");
    return req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(text || "{}");
}

function send(res, status, data) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.setHeader("cache-control", "no-store");
    return res.status(status).json(data);
  }
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
}

async function handleAuth(req, res, action) {
  if (!hasRemoteStorage()) {
    return send(res, 501, {
      ok: false,
      code: "REMOTE_DB_NOT_CONFIGURED",
      error: "ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลกลาง กรุณาตั้งค่า Supabase หรือ Vercel Storage",
    });
  }

  try {
    if (action === "session" && req.method === "GET") {
      const ctx = await authenticateRequest(req);
      if (!ctx) return send(res, 401, { ok: false, code: "UNAUTHORIZED", error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" });
      return send(res, 200, {
        ok: true,
        user: sanitizeUser(ctx.user),
        expiresAt: ctx.entry.expiresAt,
      });
    }

    if (req.method !== "POST") {
      return send(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", error: "Method not allowed" });
    }

    const body = await parseJsonBody(req);

    if (action === "logout") {
      const token = bearerToken(req) || String(body.token || "");
      if (token) {
        const sessions = await loadSessions();
        if (sessions[token]) {
          delete sessions[token];
          await saveSessions(sessions);
        }
      }
      return send(res, 200, { ok: true });
    }

    if (action === "login") {
      const loginKey = String(body.login || "").trim();
      const password = String(body.password || "");
      const expected = body.expectedRole === "teacher" ? "teacher" : "student";
      const remember = Boolean(body.remember);

      const db = await loadDb();
      const user = findUserByLogin(db.users, loginKey);
      if (!user) {
        return send(res, 404, { ok: false, code: "USER_NOT_FOUND", error: "ไม่พบบัญชีผู้ใช้นี้" });
      }
      if (user.status === "disabled") {
        return send(res, 403, { ok: false, code: "ACCOUNT_DISABLED", error: "บัญชีนี้ถูกปิดใช้งาน" });
      }
      const roleAllowed = expected === "teacher" ? user.role === "teacher" || user.role === "admin" : user.role === "student";
      if (!roleAllowed) {
        return send(res, 403, {
          ok: false,
          code: "ROLE_MISMATCH",
          error: expected === "teacher" ? "บัญชีนี้ไม่ใช่บัญชีครูหรือผู้ดูแลระบบ" : "บัญชีนี้ไม่ใช่บัญชีนักเรียน",
        });
      }
      if (!(await verifyPassword(user, password))) {
        return send(res, 401, { ok: false, code: "INVALID_PASSWORD", error: "รหัสผ่านไม่ถูกต้อง" });
      }

      const sessions = await loadSessions();
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = Date.now() + (remember ? REMEMBER_TTL_MS : SESSION_TTL_MS);
      sessions[token] = { userId: user.id, role: user.role, createdAt: Date.now(), expiresAt };
      await saveSessions(sessions);

      return send(res, 200, {
        ok: true,
        token,
        expiresAt,
        user: sanitizeUser(user),
      });
    }

    if (action === "register") {
      const role = body.role === "teacher" ? "teacher" : "student";
      const username = String(body.username || "").trim();
      const fullName = String(body.fullName || "").trim();
      const studentCode = String(body.studentCode || "").trim();
      const gradeLevel = String(body.gradeLevel || "").trim();
      const rawEmail = String(body.email || "").trim().toLowerCase();
      const email = (role !== "teacher" && studentEmail(studentCode)) || rawEmail;
      const contactEmail = rawEmail && rawEmail !== email ? rawEmail : "";
      const password = String(body.password || "");

      if (fullName.length < 2 || username.length < 3) {
        return send(res, 400, { ok: false, code: "INVALID_INPUT", error: "กรอกชื่อและชื่อผู้ใช้อย่างน้อย 3 ตัวอักษร" });
      }
      if (password.length < 6) {
        return send(res, 400, { ok: false, code: "WEAK_PASSWORD", error: "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร" });
      }

      const db = await loadDb();
      const conflict = db.users.some(
        (u) =>
          String(u.username || "").toLowerCase() === username.toLowerCase() ||
          String(u.email || "").toLowerCase() === email ||
          (contactEmail && String(u.contactEmail || "").toLowerCase() === contactEmail)
      );
      if (conflict) {
        return send(res, 409, { ok: false, code: "DUPLICATE_USER", error: "ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้แล้ว" });
      }

      const secret = await hashPassword(password);
      const user = {
        id: uid("usr"),
        role,
        username,
        email,
        ...(contactEmail ? { contactEmail } : {}),
        fullName,
        avatar: "",
        status: "active",
        studentCode,
        gradeLevel,
        school: "",
        createdAt: new Date().toISOString(),
        ...secret,
      };
      db.users.push(user);
      db.revision = Date.now();
      await saveDb(db);

      const sessions = await loadSessions();
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = Date.now() + REMEMBER_TTL_MS;
      sessions[token] = { userId: user.id, role: user.role, createdAt: Date.now(), expiresAt };
      await saveSessions(sessions);

      return send(res, 201, {
        ok: true,
        token,
        expiresAt,
        user: sanitizeUser(user),
      });
    }

    if (action === "forgot") {
      const uname = String(body.username || "").trim().toLowerCase();
      const mail = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (password.length < 6) {
        return send(res, 400, { ok: false, code: "WEAK_PASSWORD", error: "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร" });
      }
      const db = await loadDb();
      const row = db.users.find(
        (u) =>
          String(u.username || "").toLowerCase() === uname &&
          (String(u.email || "").toLowerCase() === mail || String(u.contactEmail || "").toLowerCase() === mail)
      );
      if (!row) {
        return send(res, 404, { ok: false, code: "USER_NOT_FOUND", error: "ไม่พบชื่อผู้ใช้และอีเมลที่ลงทะเบียนไว้" });
      }
      const secret = await hashPassword(password);
      row.passwordHash = secret.passwordHash;
      row.salt = secret.salt;
      db.revision = Date.now();
      await saveDb(db);
      return send(res, 200, { ok: true });
    }

    if (action === "password") {
      const ctx = await authenticateRequest(req);
      if (!ctx) return send(res, 401, { ok: false, code: "UNAUTHORIZED", error: "กรุณาเข้าสู่ระบบใหม่" });
      const current = String(body.current || "");
      const password = String(body.password || "");
      if (!(await verifyPassword(ctx.user, current))) {
        return send(res, 401, { ok: false, code: "INVALID_PASSWORD", error: "รหัสผ่านปัจจุบันไม่ถูกต้อง" });
      }
      if (password.length < 6) {
        return send(res, 400, { ok: false, code: "WEAK_PASSWORD", error: "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร" });
      }
      const secret = await hashPassword(password);
      ctx.user.passwordHash = secret.passwordHash;
      ctx.user.salt = secret.salt;
      ctx.db.revision = Date.now();
      await saveDb(ctx.db);
      return send(res, 200, { ok: true });
    }

    if (action === "admin-user") {
      const ctx = await authenticateRequest(req);
      if (!ctx) return send(res, 401, { ok: false, code: "UNAUTHORIZED", error: "กรุณาเข้าสู่ระบบใหม่" });
      if (ctx.user.role !== "admin") return send(res, 403, { ok: false, code: "FORBIDDEN", error: "เฉพาะผู้ดูแลระบบเท่านั้น" });
      const target = ctx.db.users.find((u) => u.id === body.userId);
      if (!target) return send(res, 404, { ok: false, code: "USER_NOT_FOUND", error: "ไม่พบบัญชีผู้ใช้นี้" });
      if (body.status === "active" || body.status === "disabled") target.status = body.status;
      if (["admin", "teacher", "student"].includes(body.role)) target.role = body.role;
      ctx.db.revision = Date.now();
      await saveDb(ctx.db);
      return send(res, 200, { ok: true, user: sanitizeUser(target) });
    }

    if (action === "join-class") {
      const ctx = await authenticateRequest(req);
      if (!ctx) return send(res, 401, { ok: false, code: "UNAUTHORIZED", error: "กรุณาเข้าสู่ระบบใหม่" });
      const code = String(body.code || "").trim().toUpperCase();
      const room = ctx.db.classes.find((c) => String(c.classCode || "").toUpperCase() === code);
      if (!room) return send(res, 404, { ok: false, code: "CLASS_NOT_FOUND", error: "ไม่พบรหัสห้องเรียน" });
      const subject = ctx.db.subjects.find((s) => s.id === room.subjectId);
      if (!subject?.isActive) return send(res, 400, { ok: false, code: "SUBJECT_CLOSED", error: "รายวิชานี้ปิดรับแล้ว" });
      const subjectClassIds = new Set(ctx.db.classes.filter((c) => c.subjectId === subject.id).map((c) => c.id));
      if (ctx.db.enrollments.some((e) => e.studentId === ctx.user.id && subjectClassIds.has(e.classId))) {
        return send(res, 409, { ok: false, code: "ALREADY_ENROLLED", error: "คุณอยู่ในรายวิชานี้แล้ว" });
      }
      const usedSeats = ctx.db.enrollments.filter((e) => e.classId === room.id).map((e) => Number(e.seatNo) || 0);
      const seatNo = usedSeats.length ? Math.max(...usedSeats) + 1 : 1;
      ctx.db.enrollments.push({
        id: uid("en"),
        classId: room.id,
        studentId: ctx.user.id,
        seatNo,
        status: "active",
        createdAt: new Date().toISOString(),
      });
      ctx.db.notifications.push({
        id: uid("nt"),
        userId: subject.teacherId,
        read: false,
        createdAt: new Date().toISOString(),
        type: "join",
        title: "มีนักเรียนเข้าร่วม",
        body: `${ctx.user.fullName} เข้าร่วม ${subject.name} ห้อง ${room.name}`,
        subjectId: subject.id,
      });
      ctx.db.revision = Date.now();
      await saveDb(ctx.db);
      return send(res, 200, { ok: true, subjectId: subject.id, subjectName: subject.name, classId: room.id });
    }

    return send(res, 400, { ok: false, code: "UNKNOWN_ACTION", error: "Unknown auth action" });
  } catch (err) {
    console.error(err);
    return send(res, 500, { ok: false, code: "INTERNAL_ERROR", error: "ระบบกำลังมีปัญหา กรุณาลองใหม่อีกครั้ง" });
  }
}

async function handleDb(req, res) {
  if (!hasRemoteStorage()) {
    return send(res, 501, {
      ok: false,
      code: "REMOTE_DB_NOT_CONFIGURED",
      error: "REMOTE_DB_NOT_CONFIGURED",
    });
  }

  try {
    const ctx = await authenticateRequest(req);
    if (!ctx) {
      return send(res, 401, { ok: false, code: "UNAUTHORIZED", error: "กรุณาเข้าสู่ระบบใหม่" });
    }

    if (req.method === "GET") {
      return send(res, 200, sanitizeDbForUser(ctx.db, ctx.user));
    }

    if (req.method === "PUT") {
      const incoming = normalizeDb(await parseJsonBody(req));
      const db = ctx.db;
      const actor = ctx.user;
      const isAdmin = actor.role === "admin";
      const isTeacher = actor.role === "teacher";

      // Protect credentials & roles when updating users
      const existingUsers = new Map(db.users.map((u) => [u.id, u]));
      if (isAdmin || isTeacher) {
        const defaultStudentSecret = await hashPassword("Student@1234");
        for (const u of incoming.users) {
          const prev = existingUsers.get(u.id);
          if (prev) {
            if (isAdmin || u.id === actor.id) {
              Object.assign(prev, {
                fullName: u.fullName ?? prev.fullName,
                email: u.email ?? prev.email,
                contactEmail: u.contactEmail ?? prev.contactEmail,
                avatar: u.avatar ?? prev.avatar,
                school: u.school ?? prev.school,
                studentCode: u.studentCode ?? prev.studentCode,
                gradeLevel: u.gradeLevel ?? prev.gradeLevel,
                ...(isAdmin && u.status ? { status: u.status } : {}),
                ...(isAdmin && u.role ? { role: u.role } : {}),
              });
            }
          } else if (u.role === "student" || isAdmin) {
            db.users.push({
              ...u,
              role: isAdmin ? u.role || "student" : "student",
              status: u.status || "active",
              passwordHash: defaultStudentSecret.passwordHash,
              salt: defaultStudentSecret.salt,
            });
          }
        }
      } else {
        const selfIn = incoming.users.find((u) => u.id === actor.id);
        if (selfIn) {
          Object.assign(actor, {
            fullName: selfIn.fullName ?? actor.fullName,
            avatar: selfIn.avatar ?? actor.avatar,
            studentCode: selfIn.studentCode ?? actor.studentCode,
            email: selfIn.email ?? actor.email,
            gradeLevel: selfIn.gradeLevel ?? actor.gradeLevel,
          });
        }
      }

      if (isAdmin || isTeacher) {
        if (incoming.settings?.schoolName) {
          db.settings.schoolName = String(incoming.settings.schoolName).trim() || db.settings.schoolName;
        }
        const myOldSubjectIds = new Set(db.subjects.filter((s) => isAdmin || s.teacherId === actor.id).map((s) => s.id));
        const myIncomingSubjects = incoming.subjects.filter((s) => isAdmin || s.teacherId === actor.id);
        db.subjects = mergeScopedRecords(
          db.subjects,
          myIncomingSubjects,
          (s) => isAdmin || s.teacherId === actor.id,
          (s) => isAdmin || s.teacherId === actor.id
        );
        const myNewSubjectIds = new Set(db.subjects.filter((s) => isAdmin || s.teacherId === actor.id).map((s) => s.id));
        const controlledSubjectIds = new Set([...myOldSubjectIds, ...myNewSubjectIds]);

        const oldClassIds = new Set(db.classes.filter((c) => controlledSubjectIds.has(c.subjectId)).map((c) => c.id));
        db.classes = mergeScopedRecords(
          db.classes,
          incoming.classes,
          (c) => controlledSubjectIds.has(c.subjectId),
          (c) => myNewSubjectIds.has(c.subjectId)
        );
        const newClassIds = new Set(db.classes.filter((c) => myNewSubjectIds.has(c.subjectId)).map((c) => c.id));
        const controlledClassIds = new Set([...oldClassIds, ...newClassIds]);

        const oldEnrollIds = new Set(db.enrollments.filter((e) => controlledClassIds.has(e.classId)).map((e) => e.id));
        db.enrollments = mergeScopedRecords(
          db.enrollments,
          incoming.enrollments,
          (e) => controlledClassIds.has(e.classId),
          (e) => newClassIds.has(e.classId)
        );
        const newEnrollIds = new Set(db.enrollments.filter((e) => newClassIds.has(e.classId)).map((e) => e.id));
        const controlledEnrollIds = new Set([...oldEnrollIds, ...newEnrollIds]);

        for (const col of ["categories", "items", "groups", "announcements", "scales"]) {
          db[col] = mergeScopedRecords(
            db[col],
            incoming[col],
            (row) => controlledSubjectIds.has(row.subjectId),
            (row) => myNewSubjectIds.has(row.subjectId)
          );
        }
        db.scores = mergeScopedRecords(
          db.scores,
          incoming.scores,
          (s) => controlledEnrollIds.has(s.enrollmentId),
          (s) => newEnrollIds.has(s.enrollmentId)
        );
        db.messages = mergeScopedRecords(
          db.messages,
          incoming.messages,
          (m) => controlledSubjectIds.has(m.subjectId),
          (m) => myNewSubjectIds.has(m.subjectId)
        );
        db.audit = mergeScopedRecords(
          db.audit,
          incoming.audit,
          (a) => controlledSubjectIds.has(a.subjectId),
          (a) => myNewSubjectIds.has(a.subjectId)
        );
        // Teacher can push notifications to their students
        const existingNotifIds = new Set(db.notifications.map((n) => n.id));
        for (const n of incoming.notifications) {
          if (!existingNotifIds.has(n.id) && (isAdmin || myNewSubjectIds.has(n.subjectId))) {
            db.notifications.push(n);
          } else if (existingNotifIds.has(n.id) && n.userId === actor.id) {
            const target = db.notifications.find((item) => item.id === n.id);
            if (target) target.read = Boolean(n.read);
          }
        }
      } else {
        // Student updates: own enrollments (join), journals, checks, messages, notification reads
        const myEnrollIds = new Set(db.enrollments.filter((e) => e.studentId === actor.id).map((e) => e.id));
        const incomingMyEnrolls = incoming.enrollments.filter((e) => e.studentId === actor.id);
        for (const e of incomingMyEnrolls) {
          if (!db.enrollments.some((row) => row.id === e.id)) db.enrollments.push(e);
          myEnrollIds.add(e.id);
        }
        db.journals = mergeScopedRecords(
          db.journals,
          incoming.journals,
          (j) => myEnrollIds.has(j.enrollmentId),
          (j) => myEnrollIds.has(j.enrollmentId)
        );
        db.checks = mergeScopedRecords(
          db.checks,
          incoming.checks,
          (c) => myEnrollIds.has(c.enrollmentId),
          (c) => myEnrollIds.has(c.enrollmentId)
        );
        const existingMsgIds = new Set(db.messages.map((m) => m.id));
        for (const m of incoming.messages) {
          if (m.fromId === actor.id && !existingMsgIds.has(m.id)) db.messages.push(m);
        }
        const existingNotifIds = new Set(db.notifications.map((n) => n.id));
        for (const n of incoming.notifications) {
          if (!existingNotifIds.has(n.id)) db.notifications.push(n);
          else if (n.userId === actor.id) {
            const target = db.notifications.find((item) => item.id === n.id);
            if (target) target.read = Boolean(n.read);
          }
        }
      }

      db.revision = Math.max(Date.now(), Number(incoming.revision) || 0);
      await saveDb(db);
      return send(res, 200, { ok: true, revision: db.revision });
    }

    return send(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return send(res, 500, { ok: false, code: "INTERNAL_ERROR", error: "ระบบกำลังมีปัญหา กรุณาลองใหม่อีกครั้ง" });
  }
}

module.exports = {
  handleAuth,
  handleDb,
  hasRemoteStorage,
};
