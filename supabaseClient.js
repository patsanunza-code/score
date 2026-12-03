// Zero-dependency Supabase Auth + PostgREST client for GradeOS.
// Uses only the public anon/publishable key and per-user JWT access tokens.

function headers(cfg, accessToken, extra = {}) {
  const out = {
    apikey: cfg.supabaseAnonKey,
    "content-type": "application/json",
    ...extra,
  };
  if (accessToken) out.authorization = `Bearer ${accessToken}`;
  else out.authorization = `Bearer ${cfg.supabaseAnonKey}`;
  return out;
}

async function request(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { cache: "no-store", ...options });
  } catch (err) {
    const netErr = new Error("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    netErr.isNetwork = true;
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
    const message = json?.msg || json?.error_description || json?.message || json?.error || `HTTP ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.code = json?.error_code || json?.code || "";
    err.payload = json;
    throw err;
  }
  return json;
}

export const sbAuth = {
  signUp(cfg, { email, password, metadata }) {
    return request(`${cfg.supabaseUrl}/auth/v1/signup`, {
      method: "POST",
      headers: headers(cfg, ""),
      body: JSON.stringify({ email, password, data: metadata || {} }),
    });
  },
  signInWithPassword(cfg, { email, password }) {
    return request(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: headers(cfg, ""),
      body: JSON.stringify({ email, password }),
    });
  },
  refreshSession(cfg, refreshToken) {
    return request(`${cfg.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: headers(cfg, ""),
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  },
  getUser(cfg, accessToken) {
    return request(`${cfg.supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: headers(cfg, accessToken),
    });
  },
  signOutLocal(cfg, accessToken) {
    return request(`${cfg.supabaseUrl}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: headers(cfg, accessToken),
    });
  },
  updatePassword(cfg, accessToken, password) {
    return request(`${cfg.supabaseUrl}/auth/v1/user`, {
      method: "PUT",
      headers: headers(cfg, accessToken),
      body: JSON.stringify({ password }),
    });
  },
  recover(cfg, email) {
    return request(`${cfg.supabaseUrl}/auth/v1/recover`, {
      method: "POST",
      headers: headers(cfg, ""),
      body: JSON.stringify({ email }),
    });
  },
};

export function sbRpc(cfg, accessToken, fnName, params = {}) {
  return request(`${cfg.supabaseUrl}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: headers(cfg, accessToken),
    body: JSON.stringify(params),
  });
}

function restSelect(cfg, accessToken, table, query = "select=*") {
  return request(`${cfg.supabaseUrl}/rest/v1/${table}?${query}`, {
    method: "GET",
    headers: headers(cfg, accessToken),
  });
}

function restUpsert(cfg, accessToken, table, rows, onConflict = "id") {
  if (!rows.length) return Promise.resolve();
  return request(`${cfg.supabaseUrl}/rest/v1/${table}?on_conflict=${onConflict}`, {
    method: "POST",
    headers: headers(cfg, accessToken, {
      Prefer: "resolution=merge-duplicates,return=minimal",
    }),
    body: JSON.stringify(rows),
  });
}

function restDeleteByIds(cfg, accessToken, table, ids) {
  if (!ids.length) return Promise.resolve();
  const list = ids.map((id) => `"${String(id).replace(/"/g, "")}"`).join(",");
  return request(`${cfg.supabaseUrl}/rest/v1/${table}?id=in.(${encodeURIComponent(list)})`, {
    method: "DELETE",
    headers: headers(cfg, accessToken, { Prefer: "return=minimal" }),
  });
}

const TABLE_MAP = {
  users: {
    table: "profiles",
    toRow: (u) => ({
      id: u.id,
      ...(u.authUid ? { auth_uid: u.authUid } : {}),
      role: u.role || "student",
      username: u.username,
      email: u.email,
      contact_email: u.contactEmail || "",
      full_name: u.fullName,
      avatar: u.avatar || "",
      status: u.status || "active",
      student_code: u.studentCode || "",
      grade_level: u.gradeLevel || "",
      school: u.school || "",
      default_password_claim: Boolean(u.defaultPasswordClaim),
      created_at: u.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      authUid: r.auth_uid || "",
      role: r.role || "student",
      username: r.username,
      email: r.email,
      contactEmail: r.contact_email || "",
      fullName: r.full_name,
      avatar: r.avatar || "",
      status: r.status || "active",
      studentCode: r.student_code || "",
      gradeLevel: r.grade_level || "",
      school: r.school || "",
      defaultPasswordClaim: Boolean(r.default_password_claim),
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  subjects: {
    table: "subjects",
    toRow: (s) => ({
      id: s.id,
      teacher_id: s.teacherId,
      name: s.name,
      code: s.code || "",
      teacher_name: s.teacherName || "",
      grade_level: s.gradeLevel || "",
      year: Number(s.year) || 2569,
      semester: Number(s.semester) || 1,
      credits: Number(s.credits ?? 1),
      max_score: Number(s.maxScore ?? 100),
      description: s.description || "",
      learning: s.learning || {},
      is_active: s.isActive !== false,
      created_at: s.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      teacherId: r.teacher_id,
      name: r.name,
      code: r.code || "",
      teacherName: r.teacher_name || "",
      gradeLevel: r.grade_level || "",
      year: Number(r.year) || 2569,
      semester: Number(r.semester) || 1,
      credits: Number(r.credits ?? 1),
      maxScore: Number(r.max_score ?? 100),
      description: r.description || "",
      learning: r.learning || {},
      isActive: r.is_active !== false,
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  classes: {
    table: "classes",
    toRow: (c) => ({
      id: c.id,
      subject_id: c.subjectId,
      name: c.name,
      room: c.room || "",
      class_code: c.classCode,
      created_at: c.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      subjectId: r.subject_id,
      name: r.name,
      room: r.room || "",
      classCode: r.class_code,
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  enrollments: {
    table: "enrollments",
    toRow: (e) => ({
      id: e.id,
      class_id: e.classId,
      student_id: e.studentId,
      seat_no: Number(e.seatNo) || 1,
      status: e.status || "active",
      created_at: e.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      classId: r.class_id,
      studentId: r.student_id,
      seatNo: Number(r.seat_no) || 1,
      status: r.status || "active",
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  categories: {
    table: "categories",
    toRow: (c) => ({
      id: c.id,
      subject_id: c.subjectId,
      name: c.name,
      weight: Number(c.weight) || 0,
      sort_order: Number(c.sortOrder) || 1,
    }),
    fromRow: (r) => ({
      id: r.id,
      subjectId: r.subject_id,
      name: r.name,
      weight: Number(r.weight) || 0,
      sortOrder: Number(r.sort_order) || 1,
    }),
  },
  items: {
    table: "items",
    toRow: (i) => ({
      id: i.id,
      subject_id: i.subjectId,
      category_id: i.categoryId,
      parent_id: i.parentId || null,
      name: i.name,
      description: i.description || "",
      max_score: Number(i.maxScore ?? 10),
      sort_order: Number(i.sortOrder) || 1,
      assigned_at: i.assignedAt || "",
      due_at: i.dueAt || "",
      work_type: i.workType || "individual",
      work_status: i.workStatus || "open",
      resource_url: i.resourceUrl || "",
      note: i.note || "",
    }),
    fromRow: (r) => ({
      id: r.id,
      subjectId: r.subject_id,
      categoryId: r.category_id,
      parentId: r.parent_id || null,
      name: r.name,
      description: r.description || "",
      maxScore: Number(r.max_score ?? 10),
      sortOrder: Number(r.sort_order) || 1,
      assignedAt: r.assigned_at || "",
      dueAt: r.due_at || "",
      workType: r.work_type || "individual",
      workStatus: r.work_status || "open",
      resourceUrl: r.resource_url || "",
      note: r.note || "",
    }),
  },
  scores: {
    table: "scores",
    toRow: (s) => ({
      id: s.id,
      enrollment_id: s.enrollmentId,
      item_id: s.itemId,
      raw_score: s.rawScore == null ? null : Number(s.rawScore),
      status: s.status || "empty",
      published: Boolean(s.published),
      reason: s.reason || "",
      comment: s.comment || "",
      group_id: s.groupId || "",
      updated_at: s.updatedAt || null,
      updated_by: s.updatedBy || null,
    }),
    fromRow: (r) => ({
      id: r.id,
      enrollmentId: r.enrollment_id,
      itemId: r.item_id,
      rawScore: r.raw_score == null ? null : Number(r.raw_score),
      status: r.status || "empty",
      published: Boolean(r.published),
      reason: r.reason || "",
      comment: r.comment || "",
      groupId: r.group_id || "",
      updatedAt: r.updated_at || null,
      updatedBy: r.updated_by || null,
    }),
  },
  groups: {
    table: "groups",
    toRow: (g) => ({
      id: g.id,
      subject_id: g.subjectId,
      class_id: g.classId,
      item_id: g.itemId,
      member_ids: g.memberIds || [],
      raw_score: g.rawScore == null ? null : Number(g.rawScore),
      status: g.status || "empty",
      reason: g.reason || "",
      comment: g.comment || "",
      adjustments: g.adjustments || [],
      updated_at: g.updatedAt || null,
    }),
    fromRow: (r) => ({
      id: r.id,
      subjectId: r.subject_id,
      classId: r.class_id,
      itemId: r.item_id,
      memberIds: Array.isArray(r.member_ids) ? r.member_ids : [],
      rawScore: r.raw_score == null ? null : Number(r.raw_score),
      status: r.status || "empty",
      reason: r.reason || "",
      comment: r.comment || "",
      adjustments: Array.isArray(r.adjustments) ? r.adjustments : [],
      updatedAt: r.updated_at || null,
    }),
  },
  announcements: {
    table: "announcements",
    toRow: (a) => ({
      id: a.id,
      subject_id: a.subjectId,
      class_id: a.classId || "",
      author_id: a.authorId || "",
      title: a.title,
      body: a.body || "",
      level: a.level || "normal",
      created_at: a.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      subjectId: r.subject_id,
      classId: r.class_id || "",
      authorId: r.author_id || "",
      title: r.title,
      body: r.body || "",
      level: r.level || "normal",
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  messages: {
    table: "messages",
    toRow: (m) => ({
      id: m.id,
      subject_id: m.subjectId,
      from_id: m.fromId,
      to_id: m.toId,
      body: m.body,
      reply: m.reply || "",
      created_at: m.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      subjectId: r.subject_id,
      fromId: r.from_id,
      toId: r.to_id,
      body: r.body,
      reply: r.reply || "",
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  notifications: {
    table: "notifications",
    toRow: (n) => ({
      id: n.id,
      user_id: n.userId,
      read: Boolean(n.read),
      type: n.type || "info",
      title: n.title,
      body: n.body || "",
      subject_id: n.subjectId || "",
      created_at: n.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      userId: r.user_id,
      read: Boolean(r.read),
      type: r.type || "info",
      title: r.title,
      body: r.body || "",
      subjectId: r.subject_id || "",
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  audit: {
    table: "audit_logs",
    toRow: (a) => ({
      id: a.id,
      actor_id: a.actorId || "",
      subject_id: a.subjectId || "",
      entity: a.entity || "",
      entity_id: a.entityId || "",
      enrollment_id: a.enrollmentId || "",
      item_id: a.itemId || "",
      field: a.field || "",
      old_value: a.oldValue === undefined ? null : a.oldValue,
      new_value: a.newValue === undefined ? null : a.newValue,
      old_status: a.oldStatus || "",
      new_status: a.newStatus || "",
      created_at: a.createdAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      actorId: r.actor_id || "",
      subjectId: r.subject_id || "",
      entity: r.entity || "",
      entityId: r.entity_id || "",
      enrollmentId: r.enrollment_id || "",
      itemId: r.item_id || "",
      field: r.field || "",
      oldValue: r.old_value,
      newValue: r.new_value,
      oldStatus: r.old_status || "",
      newStatus: r.new_status || "",
      createdAt: r.created_at || new Date().toISOString(),
    }),
  },
  scales: {
    table: "scales",
    toRow: (s) => ({
      id: s.id,
      subject_id: s.subjectId,
      min: Number(s.min),
      max: Number(s.max),
      label: String(s.label),
    }),
    fromRow: (r) => ({
      id: r.id,
      subjectId: r.subject_id,
      min: Number(r.min),
      max: Number(r.max),
      label: String(r.label),
    }),
  },
  journals: {
    table: "journals",
    toRow: (j) => ({
      id: j.id,
      enrollment_id: j.enrollmentId,
      subject_id: j.subjectId,
      item_id: j.itemId,
      parts: j.parts || {},
      updated_at: j.updatedAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      enrollmentId: r.enrollment_id,
      subjectId: r.subject_id,
      itemId: r.item_id,
      parts: r.parts || {},
      updatedAt: r.updated_at || new Date().toISOString(),
    }),
  },
  checks: {
    table: "checks",
    toRow: (c) => ({
      id: c.id,
      enrollment_id: c.enrollmentId,
      subject_id: c.subjectId,
      key: c.key,
      level: c.level || "unknown",
      updated_at: c.updatedAt || new Date().toISOString(),
    }),
    fromRow: (r) => ({
      id: r.id,
      enrollmentId: r.enrollment_id,
      subjectId: r.subject_id,
      key: r.key,
      level: r.level || "unknown",
      updatedAt: r.updated_at || new Date().toISOString(),
    }),
  },
};

const UPSERT_ORDER = [
  "users",
  "subjects",
  "classes",
  "enrollments",
  "categories",
  "items",
  "scales",
  "groups",
  "scores",
  "announcements",
  "messages",
  "notifications",
  "audit",
  "journals",
  "checks",
];

const DELETE_ORDER = [...UPSERT_ORDER].reverse();

export async function fetchPublicSettings(cfg) {
  try {
    const rows = await restSelect(cfg, "", "app_settings", "select=school_name,teacher_invite_code&id=eq.1");
    if (rows?.[0]) {
      return {
        schoolName: rows[0].school_name || "ระบบจัดการคะแนน",
        teacherInviteCode: rows[0].teacher_invite_code || "TEACHER-2026",
      };
    }
  } catch {
    // Fallback to default settings if table hasn't been initialized yet.
  }
  return null;
}

export async function fetchMyProfile(cfg, accessToken, authUid) {
  const rows = await restSelect(cfg, accessToken, "profiles", `select=*&auth_uid=eq.${encodeURIComponent(authUid)}`);
  return rows?.[0] ? TABLE_MAP.users.fromRow(rows[0]) : null;
}

export async function hydrateSupabaseDb(cfg, accessToken) {
  const keys = Object.keys(TABLE_MAP);
  const [settingsRows, ...tableResults] = await Promise.all([
    restSelect(cfg, accessToken, "app_settings", "select=*&id=eq.1").catch(() => []),
    ...keys.map((key) => restSelect(cfg, accessToken, TABLE_MAP[key].table, "select=*")),
  ]);

  const out = {
    settings: {
      schoolName: settingsRows?.[0]?.school_name || "ระบบจัดการคะแนน",
      teacherInviteCode: settingsRows?.[0]?.teacher_invite_code || "TEACHER-2026",
    },
    revision: Date.now(),
  };

  keys.forEach((key, index) => {
    out[key] = (tableResults[index] || []).map(TABLE_MAP[key].fromRow);
  });

  return out;
}

export function snapshotCollections(database) {
  const snap = { settings: JSON.stringify(database.settings || {}) };
  for (const key of UPSERT_ORDER) {
    const map = new Map();
    for (const row of database[key] || []) {
      map.set(row.id, JSON.stringify(row));
    }
    snap[key] = map;
  }
  return snap;
}

export function diffCollections(prevSnap, nextDb) {
  const upserts = {};
  const deletes = {};
  const settingsChanged = prevSnap.settings !== JSON.stringify(nextDb.settings || {});

  for (const key of UPSERT_ORDER) {
    const prevMap = prevSnap[key] || new Map();
    const nextRows = nextDb[key] || [];
    const nextIds = new Set();
    const changed = [];
    for (const row of nextRows) {
      nextIds.add(row.id);
      if (prevMap.get(row.id) !== JSON.stringify(row)) {
        changed.push(row);
      }
    }
    const removed = [];
    for (const id of prevMap.keys()) {
      if (!nextIds.has(id)) removed.push(id);
    }
    if (changed.length) upserts[key] = changed;
    if (removed.length) deletes[key] = removed;
  }
  return { settingsChanged, settings: nextDb.settings, upserts, deletes };
}

export async function pushSupabaseDiff(cfg, accessToken, diff) {
  if (diff.settingsChanged && diff.settings) {
    await restUpsert(cfg, accessToken, "app_settings", [
      {
        id: 1,
        school_name: diff.settings.schoolName || "ระบบจัดการคะแนน",
        teacher_invite_code: diff.settings.teacherInviteCode || "TEACHER-2026",
        updated_at: new Date().toISOString(),
      },
    ]);
  }

  for (const key of UPSERT_ORDER) {
    const rows = diff.upserts[key];
    if (!rows?.length) continue;
    let ordered = rows;
    if (key === "items") {
      ordered = [...rows].sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0));
    }
    if (key === "users") {
      // Teacher creating pre-registered student roster rows (no authUid yet).
      ordered = rows.map((u) => ({
        ...u,
        defaultPasswordClaim: !u.authUid && u.role === "student",
      }));
    }
    await restUpsert(
      cfg,
      accessToken,
      TABLE_MAP[key].table,
      ordered.map(TABLE_MAP[key].toRow)
    );
  }

  for (const key of DELETE_ORDER) {
    const ids = diff.deletes[key];
    if (!ids?.length) continue;
    await restDeleteByIds(cfg, accessToken, TABLE_MAP[key].table, ids);
  }
}
