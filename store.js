const KEY = "gradeos.v1";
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
  systemSave: "กำลังโหลดข้อมูล",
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

function applyStudentEmails(db) {
  const used = new Set(
    db.users
      .filter((user) => user.role !== "student" || !studentEmail(user.studentCode))
      .map((user) => String(user.email || "").toLowerCase())
  );
  for (const user of db.users) {
    if (user.role !== "student") continue;
    const email = studentEmail(user.studentCode);
    if (!email || used.has(email)) continue;
    user.email = email;
    used.add(email);
  }
}

function normalize(raw) {
  const db = blankDb();
  if (!raw || typeof raw !== "object") {
    db.revision = 0;
    return db;
  }
  for (const key of Object.keys(db)) {
    if (key === "settings") db.settings = { ...db.settings, ...(raw.settings || {}) };
    else if (Array.isArray(raw[key])) db[key] = raw[key];
  }
  applyStudentEmails(db);
  db.revision = Number(raw.revision) || 0;
  db.scores.forEach((score) => {
    if (score.status === "late") score.status = "late1";
  });
  db.subjects.forEach(ensureLearning);
  if (!Array.isArray(db.journals)) db.journals = [];
  if (!Array.isArray(db.checks)) db.checks = [];
  db.journals.forEach((journal) => {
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
  db.groups.forEach((group) => {
    if (group.status === "late") group.status = "late1";
    if (!Array.isArray(group.memberIds)) group.memberIds = [];
    if (!Array.isArray(group.adjustments)) group.adjustments = [];
    group.reason = group.reason || "";
    group.comment = group.comment || "";
  });
  return db;
}

let db = load();
let idbWriteQueue = Promise.resolve();
let localSaveOk = true;
let remoteAvailable = false;
let remoteDirty = false;

function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY) || "null"));
  } catch {
    return blankDb();
  }
}

function substance(database) {
  return database.users.length + database.subjects.length + database.classes.length + database.enrollments.length + database.scores.length + database.items.length;
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no indexedDB"));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(IDB_STORE)) database.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb open failed"));
  });
}

async function readIdb() {
  try {
    const database = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = database.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(KEY);
      let result = null;
      req.onsuccess = () => {
        result = req.result ? normalize(req.result) : null;
      };
      tx.oncomplete = () => {
        database.close();
        resolve(result);
      };
      tx.onerror = () => {
        database.close();
        reject(tx.error || req.error || new Error("idb read failed"));
      };
      tx.onabort = () => {
        database.close();
        reject(tx.error || new Error("idb read aborted"));
      };
    });
  } catch {
    return null;
  }
}

function writeIdb(snapshot) {
  idbWriteQueue = idbWriteQueue
    .catch(() => false)
    .then(async () => {
      const database = await openIdb();
      await new Promise((resolve, reject) => {
        const tx = database.transaction(IDB_STORE, "readwrite");
        tx.oncomplete = () => {
          database.close();
          resolve(true);
        };
        tx.onerror = () => {
          database.close();
          reject(tx.error || new Error("idb write failed"));
        };
        tx.onabort = () => {
          database.close();
          reject(tx.error || new Error("idb write aborted"));
        };
        tx.objectStore(IDB_STORE).put(snapshot, KEY);
      });
      return true;
    })
    .catch(() => false);
  return idbWriteQueue;
}

function writeLocalStorage(raw) {
  try {
    localStorage.setItem(KEY, raw);
    return true;
  } catch {
    return false;
  }
}

function writeLocal() {
  const raw = JSON.stringify(db);
  const lsOk = writeLocalStorage(raw);
  const snapshot = JSON.parse(raw);
  const idbPromise = writeIdb(snapshot);
  localSaveOk = lsOk;
  idbPromise.then((idbOk) => {
    localSaveOk = lsOk || idbOk;
    if (!localSaveOk) {
      markPersist("บันทึกไม่สำเร็จ กรุณาดาวน์โหลดไฟล์สำรอง", false);
    } else if (!remoteAvailable && !pushDepth) {
      markPersist("บันทึกเฉพาะเบราว์เซอร์นี้ (ยังไม่มีฐานข้อมูลกลาง)", false);
    }
  });
  return lsOk;
}

function markPersist(text, saved) {
  ui.systemSave = text;
  ui.systemSaved = saved;
  window.dispatchEvent(new CustomEvent("gradeos:persist"));
}

let pushDepth = 0;
let pushAgain = false;
let remoteTimer = 0;

async function pushRemote({ keepalive = false } = {}) {
  clearTimeout(remoteTimer);
  remoteTimer = 0;
  if (pushDepth) {
    pushAgain = true;
    return false;
  }
  pushDepth += 1;
  remoteDirty = false;
  if (remoteAvailable) markPersist("กำลังบันทึก", false);
  const payload = JSON.stringify(db);
  let saved = false;
  try {
    const response = await fetch("/api/db", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive,
    });
    if (response.status === 404 || response.status === 405 || response.status === 501 || response.status === 503) {
      remoteAvailable = false;
      throw new Error("remote unavailable");
    }
    if (!response.ok) throw new Error("save failed");
    remoteAvailable = true;
    saved = true;
    markPersist("บันทึกในระบบแล้ว", true);
  } catch {
    await idbWriteQueue;
    if (!localSaveOk) markPersist("บันทึกไม่สำเร็จ กรุณาดาวน์โหลดไฟล์สำรอง", false);
    else if (remoteAvailable) markPersist("บันทึกเฉพาะเครื่องนี้ (ซิงก์ระบบไม่สำเร็จ)", false);
    else markPersist("บันทึกเฉพาะเบราว์เซอร์นี้ (ยังไม่มีฐานข้อมูลกลาง)", false);
  } finally {
    pushDepth -= 1;
    if (pushAgain) {
      pushAgain = false;
      pushRemote();
    }
  }
  return saved;
}

function scheduleRemote() {
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(() => {
    pushRemote();
  }, 200);
}

export async function flushPersist() {
  await idbWriteQueue;
  if (remoteDirty || remoteTimer) {
    await pushRemote();
  }
}

async function readRemote() {
  const response = await fetch("/api/db", { cache: "no-store" });
  if (response.status === 404 || response.status === 405 || response.status === 501 || response.status === 503) {
    const err = new Error("remote unavailable");
    err.unavailable = true;
    throw err;
  }
  if (!response.ok) throw new Error("load failed");
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    const err = new Error("non-json remote");
    err.unavailable = true;
    throw err;
  }
  const body = await response.json();
  if (!body || typeof body !== "object") return null;
  return normalize(body);
}

export async function hydrate() {
  const idbDb = await readIdb();
  const localScore = substance(db);
  const idbScore = idbDb ? substance(idbDb) : 0;
  if (idbDb && idbScore > 0 && (localScore === 0 || idbDb.revision > db.revision)) {
    db = idbDb;
    writeLocalStorage(JSON.stringify(db));
  } else if (localScore > 0 && (!idbDb || db.revision > idbDb.revision)) {
    await writeIdb(JSON.parse(JSON.stringify(db)));
  }

  let remote = null;
  remoteAvailable = false;
  try {
    remote = await readRemote();
    remoteAvailable = true;
  } catch {
    remoteAvailable = false;
  }
  const currentLocalScore = substance(db);
  const remoteScore = remote ? substance(remote) : 0;
  let uploaded = false;
  if (remote && remoteScore > 0 && (currentLocalScore === 0 || remote.revision > db.revision)) {
    db = remote;
    writeLocal();
    await idbWriteQueue;
  } else if (currentLocalScore > 0 && remoteAvailable && (remoteScore === 0 || db.revision > (remote?.revision || 0))) {
    db.revision = Math.max(Number(db.revision) || 0, Date.now());
    writeLocal();
    await idbWriteQueue;
    uploaded = true;
    await pushRemote();
  }
  if (uploaded) return;
  if (remoteAvailable) markPersist(substance(db) ? "บันทึกในระบบแล้ว" : "พร้อมบันทึกในระบบ", true);
  else if (localSaveOk) markPersist("บันทึกเฉพาะเบราว์เซอร์นี้ (ยังไม่มีฐานข้อมูลกลาง)", false);
  else markPersist("บันทึกไม่สำเร็จ กรุณาดาวน์โหลดไฟล์สำรอง", false);
}

export function startSync() {
  const pull = async () => {
    if (!remoteAvailable || pushDepth || remoteDirty || remoteTimer || document.hidden) return;
    const active = document.activeElement;
    if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) return;
    try {
      const remote = await readRemote();
      remoteAvailable = true;
      if (!remote || (remote.revision || 0) <= (db.revision || 0)) return;
      db = remote;
      writeLocal();
      markPersist("บันทึกในระบบแล้ว", true);
      window.dispatchEvent(new CustomEvent("gradeos:remote"));
    } catch (err) {
      if (err?.unavailable) {
        remoteAvailable = false;
        markPersist("บันทึกเฉพาะเบราว์เซอร์นี้ (ยังไม่มีฐานข้อมูลกลาง)", false);
        return;
      }
      if (!remoteAvailable) return;
      markPersist("บันทึกเฉพาะเครื่องนี้", false);
    }
  };
  setInterval(pull, 4000);
  window.addEventListener("focus", pull);
  document.addEventListener("visibilitychange", pull);
  window.addEventListener("pagehide", () => {
    if ((remoteDirty || remoteTimer) && remoteAvailable) {
      pushRemote({ keepalive: true });
    }
  });
}

export function getDb() {
  return db;
}

function commitLocal(silent) {
  db.revision = Date.now();
  remoteDirty = true;
  writeLocal();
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

window.addEventListener("storage", (event) => {
  if (event.key !== KEY || !event.newValue) return;
  try {
    const next = normalize(JSON.parse(event.newValue));
    if ((next.revision || 0) <= (db.revision || 0)) return;
    db = next;
    window.dispatchEvent(new CustomEvent("gradeos:remote"));
  } catch {
    /* keep the current copy */
  }
});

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
  if (!user) return false;
  return (await digest(password, user.salt)) === user.passwordHash;
}

export function setSession(userId, remember) {
  const data = JSON.stringify({ userId, token: uid("tok") });
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
  (remember ? localStorage : sessionStorage).setItem(SESSION, data);
}

export function clearSession() {
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
}

export function currentUser() {
  const raw = sessionStorage.getItem(SESSION) || localStorage.getItem(SESSION);
  if (!raw) return null;
  try {
    const { userId } = JSON.parse(raw);
    return db.users.find((user) => user.id === userId) || null;
  } catch {
    return null;
  }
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
  if (!subject || !user || subject.teacherId !== user.id) return null;
  return subject;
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
