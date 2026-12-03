import { loadRuntimeConfig } from "./config.js";
import {
  diffCollections,
  fetchMyProfile,
  fetchPublicSettings,
  hydrateSupabaseDb,
  pushSupabaseDiff,
  sbAuth,
  sbRpc,
  snapshotCollections,
} from "./supabaseClient.js";

const LEGACY_KEY = "gradeos.v1";
const MIGRATED_KEY = "gradeos.migrated";
const SESSION = "gradeos.session";
const IDB_NAME = "gradeos";
const IDB_STORE = "kv";

export const ANNOUNCE_LEVELS = [
  { id: "normal", label: "ปกติ", badge: "ok" },
  { id: "urgent", label: "เร่งด่วน", badge: "warn" },
  { id: "critical", label: "ด่วนที่สุด", badge: "danger" },
];

export const SCORE_STATUSES = [
  { id: "empty", label: "ยังไม่กรอกคะแนน" },
  { id: "scored", label: "กรอกคะแนนแล้ว" },
  { id: "absent", label: "ขาดสอบ" },
  { id: "submitted", label: "ส่งงานแล้ว" },
  { id: "missing", label: "ยังไม่ส่งงาน" },
  { id: "late1", label: "ช้าครั้งที่ 1" },
  { id: "late2", label: "ช้าครั้งที่ 2" },
  { id: "late3", label: "ช้าครั้งที่ 3" },
  { id: "follow", label: "ติดตามทวงถาม" },
  { id: "excused", label: "ยกเว้นการประเมิน" },
];

export const DEFAULT_CATEGORIES = [
  { name: "งานเดี่ยว", weight: 20 },
  { name: "งานกลุ่ม", weight: 10 },
  { name: "สอบเก็บคะแนน", weight: 20 },
  { name: "สอบกลางภาค", weight: 20 },
  { name: "สอบปลายภาค", weight: 30 },
];

export const DEFAULT_SCALE = [
  { min: 80, max: 100, label: "4" },
  { min: 75, max: 79, label: "3.5" },
  { min: 70, max: 74, label: "3" },
  { min: 65, max: 69, label: "2.5" },
  { min: 60, max: 64, label: "2" },
  { min: 55, max: 59, label: "1.5" },
  { min: 50, max: 54, label: "1" },
  { min: 0, max: 49, label: "0" },
];

export const ui = {
  navOpen: false,
  sheet: { subjectId: "", classId: "", q: "", sort: "seat", dir: 1, filter: "all" },
  undo: [],
  saveText: "พร้อมบันทึก",
  systemSave: "กำลังตรวจสอบระบบ...",
  systemSaved: false,
  collapsed: {},
  riskBelow: 50,
  goalGrade: "3",
  studentSubject: "",
  openJournal: "",
};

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

export const LEARNING_DOMAINS = [
  { id: "knowledge", label: "ความรู้วิชาการ" },
  { id: "skill", label: "ทักษะกระบวนการ" },
  { id: "attitude", label: "แนวคิดและเจตคติ" },
  { id: "life", label: "การนำไปใช้ในชีวิตจริง" },
];

export const CHECK_LEVELS = [
  { id: "unknown", label: "ยังไม่รู้" },
  { id: "partial", label: "พอใช้ แต่ยังไม่มั่นใจ" },
  { id: "ready", label: "มั่นใจว่าใช้ได้" },
];

export const JOURNAL_FOCI = [
  { id: "self", label: "ต่อตนเอง" },
  { id: "learn", label: "ต่อการเรียน" },
  { id: "teacher", label: "ต่อครู" },
  { id: "subject", label: "ต่อวิชา" },
  { id: "other", label: "ต่อเรื่องอื่น" },
];

export function blankLearning() {
  const side = () => ({ knowledge: "", skill: "", attitude: "", life: "" });
  return { importance: "", necessity: "", pathways: [], before: side(), after: side() };
}

function ensureLearning(subject) {
  const base = blankLearning();
  const raw = subject.learning && typeof subject.learning === "object" ? subject.learning : {};
  const side = (key) => ({ ...base[key], ...(raw[key] && typeof raw[key] === "object" ? raw[key] : {}) });
  subject.learning = {
    importance: raw.importance || "",
    necessity: raw.necessity || "",
    before: side("before"),
    after: side("after"),
    pathways: Array.isArray(raw.pathways)
      ? raw.pathways.map((path) => ({
          university: path.university || "",
          faculty: path.faculty || "",
          major: path.major || "",
          why: path.why || "",
          learnHow: path.learnHow || "",
          studyWhat: path.studyWhat || "",
          improve: path.improve || "",
        }))
      : [],
  };
}

export function studentEmail(code) {
  const id = String(code || "").trim().toLowerCase();
  return id ? `${id}@banphai.ac.th` : "";
}

function applyStudentEmails(database) {
  const used = new Set(
    database.users
      .filter((user) => user.role !== "student" || !studentEmail(user.studentCode))
      .map((user) => String(user.email || "").toLowerCase())
  );
  for (const user of database.users) {
    if (user.role !== "student") continue;
    const email = studentEmail(user.studentCode);
    if (!email || used.has(email)) continue;
    user.email = email;
    used.add(email);
  }
}

function normalize(raw) {
  const database = blankDb();
  if (!raw || typeof raw !== "object") {
    database.revision = 0;
    return database;
  }
  for (const key of Object.keys(database)) {
    if (key === "settings") database.settings = { ...database.settings, ...(raw.settings || {}) };
    else if (Array.isArray(raw[key])) database[key] = raw[key];
  }
  applyStudentEmails(database);
  database.revision = Number(raw.revision) || 0;
  database.scores.forEach((score) => {
    if (score.status === "late") score.status = "late1";
  });
  database.subjects.forEach(ensureLearning);
  if (!Array.isArray(database.journals)) database.journals = [];
  if (!Array.isArray(database.checks)) database.checks = [];
  database.journals.forEach((journal) => {
    JOURNAL_FOCI.forEach((focus) => {
      const part = journal.parts?.[focus.id] || {};
      journal.parts = journal.parts || {};
      journal.parts[focus.id] = {
        aware: part.aware || "",
        thought: part.thought || "",
        event: part.event || "",
        feeling: part.feeling || "",
        label: part.label || "",
      };
    });
  });
  database.groups.forEach((group) => {
    if (group.status === "late") group.status = "late1";
    if (!Array.isArray(group.memberIds)) group.memberIds = [];
    if (!Array.isArray(group.adjustments)) group.adjustments = [];
    group.reason = group.reason || "";
    group.comment = group.comment || "";
  });
  return database;
}

let db = blankDb();
let runtime = { mode: "unconfigured", supabaseUrl: "", supabaseAnonKey: "", remoteDbConfigured: false };
let syncedSnapshot = snapshotCollections(db);
let pushDepth = 0;
let pushAgain = false;
let remoteDirty = false;
let remoteTimer = 0;

function markPersist(text, saved) {
  ui.systemSave = text;
  ui.systemSaved = saved;
  window.dispatchEvent(new CustomEvent("gradeos:persist"));
}

function readStoredSession() {
  const raw = sessionStorage.getItem(SESSION) || localStorage.getItem(SESSION);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.userId || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSession(session, remember) {
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
  (remember ? localStorage : sessionStorage).setItem(SESSION, JSON.stringify(session));
}

export function setSession(userId, remember, extra = {}) {
  const existing = readStoredSession() || {};
  const payload = {
    mode: extra.mode || runtime.mode,
    userId,
    token: extra.token || existing.token || uid("tok"),
    refreshToken: extra.refreshToken ?? existing.refreshToken ?? "",
    expiresAt: extra.expiresAt ?? existing.expiresAt ?? Date.now() + 24 * 60 * 60 * 1000,
    remember: Boolean(remember),
    user: extra.user || existing.user || null,
  };
  writeStoredSession(payload, Boolean(remember));
}

export function clearSession() {
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
}

export function authMode() {
  return runtime.mode;
}

export function isRemoteReady() {
  return runtime.mode === "supabase" || runtime.mode === "api";
}

export function currentUser() {
  const session = readStoredSession();
  if (!session) return null;
  return db.users.find((user) => user.id === session.userId) || session.user || null;
}

async function ensureFreshSupabaseToken(session) {
  if (!session || runtime.mode !== "supabase") return session;
  const remaining = Number(session.expiresAt || 0) - Date.now();
  if (remaining > 60_000 && session.token) return session;
  if (!session.refreshToken) return null;
  try {
    const refreshed = await sbAuth.refreshSession(runtime, session.refreshToken);
    if (!refreshed?.access_token) return null;
    const next = {
      ...session,
      token: refreshed.access_token,
      refreshToken: refreshed.refresh_token || session.refreshToken,
      expiresAt: Date.now() + (Number(refreshed.expires_in) || 3600) * 1000,
    };
    writeStoredSession(next, Boolean(session.remember));
    return next;
  } catch (err) {
    if (err?.status === 400 || err?.status === 401 || err?.status === 403) {
      return null;
    }
    throw err;
  }
}

async function apiJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { cache: "no-store", ...options });
  } catch (err) {
    const netErr = new Error("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต");
    netErr.isNetwork = true;
    netErr.code = "NETWORK_ERROR";
    netErr.cause = err;
    throw netErr;
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!response.ok) {
    const err = new Error(json?.error || `HTTP ${response.status}`);
    err.status = response.status;
    err.code = json?.code || json?.error || "";
    err.payload = json;
    throw err;
  }
  return json;
}

async function loadCentralData(session) {
  if (!session) return;
  if (runtime.mode === "supabase") {
    const fresh = await ensureFreshSupabaseToken(session);
    if (!fresh) {
      clearSession();
      db = blankDb();
      return;
    }
    const authUser = await sbAuth.getUser(runtime, fresh.token);
    let profile = await fetchMyProfile(runtime, fresh.token, authUser.id);
    if (!profile) {
      await new Promise((r) => setTimeout(r, 250));
      profile = await fetchMyProfile(runtime, fresh.token, authUser.id);
    }
    if (!profile || profile.status === "disabled") {
      clearSession();
      db = blankDb();
      return;
    }
    const remoteDb = normalize(await hydrateSupabaseDb(runtime, fresh.token));
    if (!remoteDb.users.some((u) => u.id === profile.id)) {
      remoteDb.users.unshift(profile);
    }
    db = remoteDb;
    syncedSnapshot = snapshotCollections(db);
    setSession(profile.id, Boolean(fresh.remember), { ...fresh, user: profile });
    markPersist("บันทึกในระบบกลาง (Supabase) แล้ว", true);
    return;
  }

  if (runtime.mode === "api") {
    const sess = await apiJson("/api/auth?action=session", {
      method: "GET",
      headers: { authorization: `Bearer ${session.token}` },
    });
    const remoteDb = normalize(
      await apiJson("/api/db", {
        method: "GET",
        headers: { authorization: `Bearer ${session.token}` },
      })
    );
    if (sess?.user && !remoteDb.users.some((u) => u.id === sess.user.id)) {
      remoteDb.users.unshift(sess.user);
    }
    db = remoteDb;
    syncedSnapshot = snapshotCollections(db);
    setSession(sess.user.id, Boolean(session.remember), {
      ...session,
      expiresAt: sess.expiresAt,
      user: sess.user,
    });
    markPersist("บันทึกในระบบกลางแล้ว", true);
  }
}

export async function hydrate() {
  runtime = await loadRuntimeConfig();
  const session = readStoredSession();

  if (runtime.mode === "unconfigured") {
    if (session) clearSession();
    db = blankDb();
    markPersist("ยังไม่ได้เชื่อมต่อฐานข้อมูลกลาง", false);
    return;
  }

  if (session) {
    try {
      await loadCentralData(session);
      return;
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        clearSession();
        db = blankDb();
      } else if (err?.isNetwork) {
        markPersist("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", false);
        return;
      } else {
        markPersist("ระบบกำลังมีปัญหา กรุณาลองใหม่", false);
        return;
      }
    }
  }

  db = blankDb();
  if (runtime.mode === "supabase") {
    const settings = await fetchPublicSettings(runtime);
    if (settings) db.settings = { ...db.settings, ...settings };
    markPersist("เชื่อมต่อฐานข้อมูลกลาง (Supabase) พร้อมใช้งาน", true);
  } else {
    markPersist("เชื่อมต่อฐานข้อมูลกลางพร้อมใช้งาน", true);
  }
}

function classifySupabaseLoginError(err) {
  if (err?.isNetwork) return "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต";
  const msg = String(err?.message || "").toLowerCase();
  if (err?.code === "email_not_confirmed" || msg.includes("email not confirmed")) {
    return "กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ (หรือปิด Confirm email ใน Supabase Auth)";
  }
  if (err?.code === "invalid_credentials" || msg.includes("invalid login credentials")) {
    return "รหัสผ่านไม่ถูกต้อง";
  }
  if (err?.status >= 500) return "ระบบกำลังมีปัญหา กรุณาลองใหม่อีกครั้ง";
  return err?.message || "เข้าสู่ระบบไม่สำเร็จ";
}

function classifyApiError(err) {
  if (err?.isNetwork) return "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต";
  if (err?.code === "REMOTE_DB_NOT_CONFIGURED" || err?.status === 501) {
    return "ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลกลาง กรุณาตั้งค่า Supabase หรือ Vercel Storage";
  }
  if (err?.status >= 500) return "ระบบกำลังมีปัญหา กรุณาลองใหม่อีกครั้ง";
  return err?.message || "ทำรายการไม่สำเร็จ";
}

export async function centralLogin({ login, password, expectedRole, remember }) {
  if (runtime.mode === "unconfigured") {
    throw new Error("ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลกลาง กรุณาตั้งค่า Supabase หรือฐานข้อมูลบน Vercel ก่อนเข้าสู่ระบบ");
  }

  if (runtime.mode === "supabase") {
    let account;
    try {
      const rows = await sbRpc(runtime, "", "resolve_login_account", { p_login: String(login || "").trim() });
      account = Array.isArray(rows) ? rows[0] : rows;
    } catch (err) {
      throw new Error(classifySupabaseLoginError(err));
    }

    if (!account) {
      throw new Error("ไม่พบบัญชีผู้ใช้นี้");
    }
    if (account.status === "disabled") {
      throw new Error("บัญชีนี้ถูกปิดใช้งาน");
    }
    const roleAllowed = expectedRole === "teacher" ? account.role === "teacher" || account.role === "admin" : account.role === "student";
    if (!roleAllowed) {
      throw new Error(expectedRole === "teacher" ? "บัญชีนี้ไม่ใช่บัญชีครูหรือผู้ดูแลระบบ" : "บัญชีนี้ไม่ใช่บัญชีนักเรียน");
    }

    let authRes;
    try {
      if (account.pending_claim) {
        if (password !== "Student@1234") {
          throw Object.assign(new Error("รหัสผ่านไม่ถูกต้อง"), { code: "invalid_credentials" });
        }
        authRes = await sbAuth.signUp(runtime, {
          email: account.email,
          password,
          metadata: { role: "student" },
        });
      } else {
        authRes = await sbAuth.signInWithPassword(runtime, {
          email: account.email,
          password,
        });
      }
    } catch (err) {
      throw new Error(classifySupabaseLoginError(err));
    }

    if (!authRes?.access_token) {
      throw new Error("กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ (หรือปิด Confirm email ใน Supabase Auth)");
    }

    const session = {
      mode: "supabase",
      userId: account.profile_id,
      token: authRes.access_token,
      refreshToken: authRes.refresh_token || "",
      expiresAt: Date.now() + (Number(authRes.expires_in) || 3600) * 1000,
      remember: Boolean(remember),
      user: null,
    };
    writeStoredSession(session, Boolean(remember));
    await loadCentralData(session);
    return currentUser();
  }

  // Central API mode (/api/auth)
  let res;
  try {
    res = await apiJson("/api/auth?action=login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ login, password, expectedRole, remember: Boolean(remember) }),
    });
  } catch (err) {
    throw new Error(classifyApiError(err));
  }

  const session = {
    mode: "api",
    userId: res.user.id,
    token: res.token,
    refreshToken: "",
    expiresAt: res.expiresAt,
    remember: Boolean(remember),
    user: res.user,
  };
  writeStoredSession(session, Boolean(remember));
  await loadCentralData(session);
  return currentUser();
}

export async function centralRegister({ role, username, email, contactEmail, fullName, studentCode, gradeLevel, password }) {
  if (runtime.mode === "unconfigured") {
    throw new Error("ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลกลาง ไม่สามารถสมัครสมาชิกได้");
  }

  if (runtime.mode === "supabase") {
    let avail;
    try {
      const rows = await sbRpc(runtime, "", "check_registration_available", {
        p_username: username,
        p_email: email,
        p_contact_email: contactEmail || "",
        p_student_code: studentCode || "",
      });
      avail = Array.isArray(rows) ? rows[0] : rows;
    } catch (err) {
      throw new Error(classifySupabaseLoginError(err));
    }

    if (avail && avail.available === false) {
      throw new Error(avail.reason || "ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้แล้ว");
    }

    let authRes;
    try {
      authRes = await sbAuth.signUp(runtime, {
        email,
        password,
        metadata: {
          role: role === "teacher" ? "teacher" : "student",
          username,
          full_name: fullName,
          student_code: studentCode || "",
          grade_level: gradeLevel || "",
          contact_email: contactEmail || "",
        },
      });
    } catch (err) {
      const msg = String(err?.message || "").toLowerCase();
      if (msg.includes("already registered") || msg.includes("already exists")) {
        throw new Error("อีเมลนี้ถูกใช้แล้ว");
      }
      throw new Error(classifySupabaseLoginError(err));
    }

    if (!authRes?.access_token) {
      return { needsEmailConfirm: true };
    }

    const session = {
      mode: "supabase",
      userId: `usr_${String(authRes.user.id).replace(/-/g, "")}`,
      token: authRes.access_token,
      refreshToken: authRes.refresh_token || "",
      expiresAt: Date.now() + (Number(authRes.expires_in) || 3600) * 1000,
      remember: true,
      user: null,
    };
    writeStoredSession(session, true);
    await loadCentralData(session);
    return { needsEmailConfirm: false, user: currentUser() };
  }

  // Central API mode (/api/auth)
  let res;
  try {
    res = await apiJson("/api/auth?action=register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role, username, email, fullName, studentCode, gradeLevel, password }),
    });
  } catch (err) {
    throw new Error(classifyApiError(err));
  }

  const session = {
    mode: "api",
    userId: res.user.id,
    token: res.token,
    refreshToken: "",
    expiresAt: res.expiresAt,
    remember: true,
    user: res.user,
  };
  writeStoredSession(session, true);
  await loadCentralData(session);
  return { needsEmailConfirm: false, user: currentUser() };
}

export async function centralLogout() {
  await flushPersist();
  const session = readStoredSession();
  if (session?.token) {
    if (runtime.mode === "supabase") {
      await sbAuth.signOutLocal(runtime, session.token).catch(() => {});
    } else if (runtime.mode === "api") {
      await apiJson("/api/auth?action=logout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ token: session.token }),
      }).catch(() => {});
    }
  }
  clearSession();
  db = blankDb();
  syncedSnapshot = snapshotCollections(db);
  ui.undo = [];
}

export async function centralForgot({ username, email, password }) {
  if (runtime.mode === "unconfigured") {
    throw new Error("ระบบยังไม่ได้เชื่อมต่อฐานข้อมูลกลาง");
  }
  if (runtime.mode === "supabase") {
    const rows = await sbRpc(runtime, "", "resolve_login_account", { p_login: username.trim() });
    const account = Array.isArray(rows) ? rows[0] : rows;
    if (!account) throw new Error("ไม่พบบัญชีผู้ใช้นี้");
    const targetEmail = email.trim().toLowerCase();
    // Allow sending recovery link to the registered email or contact email
    await sbAuth.recover(runtime, targetEmail || account.email);
    return { mode: "email" };
  }
  try {
    await apiJson("/api/auth?action=forgot", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, email, password }),
    });
    return { mode: "direct" };
  } catch (err) {
    throw new Error(classifyApiError(err));
  }
}

export async function centralChangePassword({ current, password }) {
  const session = readStoredSession();
  const user = currentUser();
  if (!session || !user) throw new Error("กรุณาเข้าสู่ระบบใหม่");
  if (runtime.mode === "supabase") {
    try {
      await sbAuth.signInWithPassword(runtime, { email: user.email, password: current });
    } catch (err) {
      throw new Error(classifySupabaseLoginError(err));
    }
    const fresh = await ensureFreshSupabaseToken(session);
    await sbAuth.updatePassword(runtime, fresh.token, password);
    return;
  }
  try {
    await apiJson("/api/auth?action=password", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ current, password }),
    });
  } catch (err) {
    throw new Error(classifyApiError(err));
  }
}

export async function adminUpdateUser(userId, patch) {
  const session = readStoredSession();
  if (!session) throw new Error("กรุณาเข้าสู่ระบบใหม่");
  if (runtime.mode === "supabase") {
    const fresh = await ensureFreshSupabaseToken(session);
    await sbRpc(runtime, fresh.token, "admin_update_user", {
      p_user_id: userId,
      p_status: patch.status || null,
      p_role: patch.role || null,
    });
  } else if (runtime.mode === "api") {
    await apiJson("/api/auth?action=admin-user", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ userId, ...patch }),
    });
  }
  const target = db.users.find((u) => u.id === userId);
  if (target) {
    if (patch.status) target.status = patch.status;
    if (patch.role) target.role = patch.role;
  }
  syncedSnapshot = snapshotCollections(db);
}

export async function joinClassRemote(code) {
  const session = readStoredSession();
  if (!session) throw new Error("กรุณาเข้าสู่ระบบก่อน");
  if (runtime.mode === "supabase") {
    const fresh = await ensureFreshSupabaseToken(session);
    const rows = await sbRpc(runtime, fresh.token, "join_class_by_code", { p_code: code });
    const res = Array.isArray(rows) ? rows[0] : rows;
    if (!res?.ok) throw new Error(res?.error || "เข้าร่วมวิชาไม่สำเร็จ");
    await loadCentralData(fresh);
    return res;
  }
  const res = await apiJson("/api/auth?action=join-class", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({ code }),
  });
  await loadCentralData(session);
  return res;
}

async function pushRemote({ keepalive = false } = {}) {
  clearTimeout(remoteTimer);
  remoteTimer = 0;
  const session = readStoredSession();
  if (!session || !isRemoteReady()) return false;
  if (pushDepth) {
    pushAgain = true;
    return false;
  }
  pushDepth += 1;
  remoteDirty = false;
  markPersist("กำลังบันทึก...", false);
  try {
    if (runtime.mode === "supabase") {
      const fresh = await ensureFreshSupabaseToken(session);
      if (!fresh) throw Object.assign(new Error("เซสชันหมดอายุ"), { status: 401 });
      const diff = diffCollections(syncedSnapshot, db);
      await pushSupabaseDiff(runtime, fresh.token, diff);
      syncedSnapshot = snapshotCollections(db);
      markPersist("บันทึกในระบบกลาง (Supabase) แล้ว", true);
    } else {
      await apiJson("/api/db", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify(db),
        keepalive,
      });
      syncedSnapshot = snapshotCollections(db);
      markPersist("บันทึกในระบบกลางแล้ว", true);
    }
    return true;
  } catch (err) {
    remoteDirty = true;
    if (err?.status === 401) {
      markPersist("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่", false);
    } else if (err?.isNetwork) {
      markPersist("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", false);
    } else {
      markPersist("บันทึกลงระบบกลางไม่สำเร็จ", false);
    }
    return false;
  } finally {
    pushDepth -= 1;
    if (pushAgain) {
      pushAgain = false;
      pushRemote();
    }
  }
}

function scheduleRemote() {
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(() => {
    pushRemote();
  }, 200);
}

export async function flushPersist() {
  if (remoteDirty || remoteTimer) {
    await pushRemote();
  }
}

export function startSync() {
  const pull = async () => {
    const session = readStoredSession();
    if (!session || !isRemoteReady() || pushDepth || remoteDirty || remoteTimer || document.hidden) return;
    const active = document.activeElement;
    if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) return;
    try {
      await loadCentralData(session);
      window.dispatchEvent(new CustomEvent("gradeos:remote"));
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        clearSession();
        db = blankDb();
        window.dispatchEvent(new CustomEvent("gradeos:remote"));
      } else if (err?.isNetwork) {
        markPersist("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", false);
      }
    }
  };
  setInterval(pull, 6000);
  window.addEventListener("focus", pull);
  document.addEventListener("visibilitychange", pull);
  window.addEventListener("pagehide", () => {
    if ((remoteDirty || remoteTimer) && runtime.mode === "api") {
      pushRemote({ keepalive: true });
    }
  });
}

// Legacy localStorage/IndexedDB read-only inspection for optional migration of pre-existing data.
function readIdbLegacy() {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    const req = indexedDB.open(IDB_NAME, 1);
    req.onerror = () => resolve(null);
    req.onupgradeneeded = () => {
      try {
        req.result.close();
      } catch {}
      resolve(null);
    };
    req.onsuccess = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(IDB_STORE)) {
        database.close();
        return resolve(null);
      }
      const tx = database.transaction(IDB_STORE, "readonly");
      const getReq = tx.objectStore(IDB_STORE).get(LEGACY_KEY);
      let result = null;
      getReq.onsuccess = () => {
        result = getReq.result || null;
      };
      tx.oncomplete = () => {
        database.close();
        resolve(result);
      };
      tx.onerror = () => {
        database.close();
        resolve(null);
      };
    };
  });
}

export async function readLegacyLocalDb() {
  let ls = null;
  try {
    ls = JSON.parse(localStorage.getItem(LEGACY_KEY) || "null");
  } catch {
    ls = null;
  }
  const idb = await readIdbLegacy();
  const a = ls ? normalize(ls) : null;
  const b = idb ? normalize(idb) : null;
  if (a && b) return (b.revision || 0) > (a.revision || 0) ? b : a;
  return b || a;
}

export async function legacyLocalSummary() {
  if (localStorage.getItem(MIGRATED_KEY) === "1") return null;
  const legacy = await readLegacyLocalDb();
  if (!legacy) return null;
  const count = legacy.subjects.length + legacy.scores.length + legacy.enrollments.length;
  if (!count) return null;
  return {
    subjects: legacy.subjects.length,
    scores: legacy.scores.length,
    students: legacy.users.filter((u) => u.role === "student").length,
  };
}

export async function migrateLegacyData() {
  const user = currentUser();
  if (!user || (user.role !== "teacher" && user.role !== "admin")) {
    throw new Error("เฉพาะบัญชีครูหรือผู้ดูแลระบบจึงจะย้ายข้อมูลรายวิชาได้");
  }
  const legacy = await readLegacyLocalDb();
  if (!legacy || !legacy.subjects.length) {
    throw new Error("ไม่พบข้อมูลรายวิชาเดิมในเครื่องนี้");
  }

  update((database) => {
    const existingSubIds = new Set(database.subjects.map((s) => s.id));
    const existingClassCodes = new Set(database.classes.map((c) => c.classCode));
    const studentMap = new Map();

    for (const lu of legacy.users) {
      if (lu.role !== "student") continue;
      const match = database.users.find(
        (u) =>
          u.id === lu.id ||
          (lu.studentCode && u.studentCode && u.studentCode === lu.studentCode) ||
          (lu.email && u.email.toLowerCase() === lu.email.toLowerCase())
      );
      if (match) {
        studentMap.set(lu.id, match.id);
      } else {
        const clone = { ...lu, authUid: "" };
        database.users.push(clone);
        studentMap.set(lu.id, clone.id);
      }
    }

    const migratedSubjects = new Set();
    for (const s of legacy.subjects) {
      if (existingSubIds.has(s.id)) continue;
      database.subjects.push({ ...s, teacherId: user.id, teacherName: s.teacherName || user.fullName });
      migratedSubjects.add(s.id);
    }

    const migratedClasses = new Set();
    for (const c of legacy.classes) {
      if (!migratedSubjects.has(c.subjectId)) continue;
      const code = existingClassCodes.has(c.classCode) ? classCode(existingClassCodes) : c.classCode;
      existingClassCodes.add(code);
      database.classes.push({ ...c, classCode: code });
      migratedClasses.add(c.id);
    }

    const migratedEnrolls = new Set();
    for (const e of legacy.enrollments) {
      if (!migratedClasses.has(e.classId)) continue;
      database.enrollments.push({ ...e, studentId: studentMap.get(e.studentId) || e.studentId });
      migratedEnrolls.add(e.id);
    }

    for (const col of ["categories", "items", "groups", "announcements", "scales"]) {
      for (const row of legacy[col] || []) {
        if (migratedSubjects.has(row.subjectId)) database[col].push({ ...row });
      }
    }
    for (const s of legacy.scores || []) {
      if (migratedEnrolls.has(s.enrollmentId)) database.scores.push({ ...s });
    }
    for (const j of legacy.journals || []) {
      if (migratedSubjects.has(j.subjectId)) database.journals.push({ ...j });
    }
    for (const c of legacy.checks || []) {
      if (migratedSubjects.has(c.subjectId)) database.checks.push({ ...c });
    }
  });

  await flushPersist();
  localStorage.setItem(MIGRATED_KEY, "1");
}

export function getDb() {
  return db;
}

function commitLocal(silent) {
  db.revision = Date.now();
  remoteDirty = true;
  scheduleRemote();
  if (!silent) window.dispatchEvent(new CustomEvent("gradeos:remote"));
}

export function replaceDb(next) {
  db = normalize(next);
  commitLocal(false);
}

export function update(mutator, { silent = false } = {}) {
  mutator(db);
  commitLocal(silent);
  return db;
}

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36)}`;
}

export function academicDefault() {
  const now = new Date();
  const month = now.getMonth() + 1;
  return { year: now.getFullYear() + 543, semester: month >= 5 && month <= 10 ? 1 : 2 };
}

async function digest(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: encoder.encode(salt), iterations: 60000, hash: "SHA-256" },
    key,
    256
  );
  return [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashPassword(password) {
  const salt = uid("salt");
  return { salt, passwordHash: await digest(password, salt) };
}

export async function verifyPassword(user, password) {
  if (!user || !user.salt || !user.passwordHash) return false;
  return (await digest(password, user.salt)) === user.passwordHash;
}

export function findUserByLogin(login) {
  const key = String(login || "").trim().toLowerCase();
  if (!key) return null;
  const direct = db.users.find(
    (user) =>
      user.username.toLowerCase() === key ||
      user.email.toLowerCase() === key ||
      (user.contactEmail && user.contactEmail.toLowerCase() === key)
  );
  if (direct) return direct;
  const byCode = db.users.filter((user) => user.studentCode && user.studentCode.trim().toLowerCase() === key);
  return byCode.length === 1 ? byCode[0] : null;
}

export function classCode(existing) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  } while (existing.has(code));
  return code;
}

export function ownedSubject(user, subjectId) {
  const subject = db.subjects.find((item) => item.id === subjectId);
  if (!subject || !user) return null;
  if (user.role === "admin") return subject;
  return subject.teacherId === user.id ? subject : null;
}

export function studentEnrollment(user, subjectId) {
  const classIds = new Set(db.classes.filter((item) => item.subjectId === subjectId).map((item) => item.id));
  return db.enrollments.find((item) => item.studentId === user.id && classIds.has(item.classId)) || null;
}

export function classesOf(subjectId) {
  return db.classes.filter((item) => item.subjectId === subjectId).sort((a, b) => a.name.localeCompare(b.name, "th"));
}

export function categoriesOf(subjectId) {
  return db.categories.filter((item) => item.subjectId === subjectId).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function itemsOf(subjectId) {
  return db.items.filter((item) => item.subjectId === subjectId);
}

export function scalesOf(subjectId) {
  return db.scales.filter((item) => item.subjectId === subjectId).sort((a, b) => Number(b.min) - Number(a.min));
}

export function enrollmentsOfClass(classId) {
  return db.enrollments
    .filter((item) => item.classId === classId)
    .sort((a, b) => Number(a.seatNo) - Number(b.seatNo));
}

export function enrollmentsOfSubject(subjectId) {
  const ids = new Set(classesOf(subjectId).map((item) => item.id));
  return db.enrollments.filter((item) => ids.has(item.classId));
}

export function userById(id) {
  return db.users.find((user) => user.id === id) || null;
}

export function unreadCount(userId) {
  return db.notifications.filter((item) => item.userId === userId && !item.read).length;
}

export function notify(database, userId, payload) {
  database.notifications.push({
    id: uid("nt"),
    userId,
    read: false,
    createdAt: new Date().toISOString(),
    type: payload.type || "info",
    title: payload.title,
    body: payload.body || "",
    subjectId: payload.subjectId || "",
  });
}

export function writeAudit(database, entry) {
  database.audit.push({
    id: uid("aud"),
    createdAt: new Date().toISOString(),
    ...entry,
  });
}

export function upsertScore(database, input) {
  let row = database.scores.find(
    (score) => score.enrollmentId === input.enrollmentId && score.itemId === input.itemId
  );
  const prev = row
    ? { rawScore: row.rawScore, status: row.status, published: row.published, reason: row.reason || "", comment: row.comment || "", groupId: row.groupId || "" }
    : { rawScore: null, status: "empty", published: false, reason: "", comment: "", groupId: "" };
  if (!row) {
    row = {
      id: uid("score"),
      enrollmentId: input.enrollmentId,
      itemId: input.itemId,
      rawScore: null,
      status: "empty",
      published: false,
      reason: "",
      comment: "",
      groupId: "",
      updatedAt: null,
      updatedBy: null,
    };
    database.scores.push(row);
  }
  if (input.rawScore !== undefined) row.rawScore = input.rawScore;
  if (input.status !== undefined) row.status = input.status;
  if (input.published !== undefined) row.published = input.published;
  if (input.reason !== undefined) row.reason = input.reason;
  if (input.comment !== undefined) row.comment = input.comment;
  if (input.groupId !== undefined) row.groupId = input.groupId;
  const changed = prev.rawScore !== row.rawScore || prev.status !== row.status || prev.published !== row.published || prev.reason !== (row.reason || "") || prev.comment !== (row.comment || "") || prev.groupId !== (row.groupId || "");
  if (!changed) return { row, prev, changed: false };
  row.updatedAt = new Date().toISOString();
  row.updatedBy = input.actorId;
  if (prev.rawScore !== row.rawScore || prev.status !== row.status || prev.published !== row.published) {
    writeAudit(database, {
      actorId: input.actorId,
      subjectId: input.subjectId,
      entity: "score",
      entityId: row.id,
      enrollmentId: input.enrollmentId,
      itemId: input.itemId,
      field: prev.published !== row.published && prev.rawScore === row.rawScore ? "published" : "rawScore",
      oldValue: prev.rawScore,
      newValue: row.rawScore,
      oldStatus: prev.status,
      newStatus: row.status,
    });
  }
  return { row, prev, changed: true };
}

export function seedSubjectParts(database, subjectId, source) {
  const scaleSource = source ? scalesOf(source.id) : DEFAULT_SCALE;
  (scaleSource.length ? scaleSource : DEFAULT_SCALE).forEach((band) => {
    database.scales.push({
      id: uid("sc"),
      subjectId,
      min: Number(band.min),
      max: Number(band.max),
      label: String(band.label),
    });
  });
  if (!source) {
    DEFAULT_CATEGORIES.forEach((category, index) => {
      database.categories.push({
        id: uid("cat"),
        subjectId,
        name: category.name,
        weight: category.weight,
        sortOrder: index + 1,
      });
    });
    return;
  }
  const idMap = new Map();
  categoriesOf(source.id).forEach((category) => {
    const id = uid("cat");
    idMap.set(category.id, id);
    database.categories.push({ ...category, id, subjectId });
  });
  const itemMap = new Map();
  itemsOf(source.id)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .forEach((item) => {
      const id = uid("item");
      itemMap.set(item.id, id);
      database.items.push({
        ...item,
        id,
        subjectId,
        categoryId: idMap.get(item.categoryId),
        parentId: null,
      });
    });
  database.items.forEach((item) => {
    if (item.subjectId !== subjectId) return;
    const sourceItem = itemsOf(source.id).find((entry) => itemMap.get(entry.id) === item.id);
    if (sourceItem?.parentId) item.parentId = itemMap.get(sourceItem.parentId) || null;
  });
}

export function addClass(database, subjectId, name, room) {
  const codes = new Set(database.classes.map((item) => item.classCode));
  const row = {
    id: uid("cls"),
    subjectId,
    name: name.trim(),
    room: (room || name).trim(),
    classCode: classCode(codes),
    createdAt: new Date().toISOString(),
  };
  database.classes.push(row);
  return row;
}

export function nextSeat(database, classId) {
  const used = database.enrollments.filter((item) => item.classId === classId).map((item) => Number(item.seatNo) || 0);
  return used.length ? Math.max(...used) + 1 : 1;
}

export function exportPayload() {
  return JSON.stringify(db, null, 2);
}
