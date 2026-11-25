import { bus } from "./bus.js";
import { esc, field, toast } from "./dom.js";
import {
  currentUser,
  findUserByLogin,
  flushPersist,
  getDb,
  hashPassword,
  setSession,
  studentEmail,
  uid,
  ui,
  update,
  verifyPassword,
} from "./store.js";

function loginPortal(role, title, copy) {
  return `<article class="portal ${role}">
    <div class="portal-mark">${role === "student" ? "น" : "ค"}</div>
    <p class="eyebrow">${role === "student" ? "สำหรับนักเรียน" : "สำหรับครู"}</p>
    <h2>${title}</h2>
    <p class="muted">${copy}</p>
    <form data-action="login" class="stack">
      <input type="hidden" name="role" value="${role}">
      ${field("ชื่อผู้ใช้หรืออีเมล", "login", "", { required: true })}
      ${field("รหัสผ่าน", "password", "", { type: "password", required: true })}
      <label class="check"><input type="checkbox" name="remember" checked> จดจำการเข้าสู่ระบบ</label>
      <button class="btn primary ${role}" type="submit">เข้าสู่ระบบ${title}</button>
    </form>
    <a class="portal-link" href="#/register/${role}">สมัครบัญชี${title}</a>
  </article>`;
}

export function renderLogin() {
  return `<div class="gate">
    <header class="gate-hero">
      <p class="eyebrow">GradeOS</p>
      <h1>${esc(getDb().settings.schoolName)}</h1>
      <p>เลือกช่องทางเข้าใช้ นักเรียนและครูแยกกันชัดเจน</p>
    </header>
    <div class="portal-row">
      ${loginPortal("student", "นักเรียน", "ดูคะแนน งาน และผลการเรียนของตัวเอง")}
      ${loginPortal("teacher", "ครู", "จัดการวิชา ห้องเรียน และกรอกคะแนน")}
    </div>
    <p class="gate-foot"><a href="#/forgot">ลืมรหัสผ่าน</a></p>
    <p id="system-save" class="system-save ${ui.systemSaved ? "" : "warn"}">${esc(ui.systemSave)}</p>
  </div>`;
}

export function renderRegister(role = "student") {
  const teacher = role === "teacher";
  return `<section class="auth-card single ${teacher ? "teacher" : "student"}">
    <p class="eyebrow">${teacher ? "สำหรับครู" : "สำหรับนักเรียน"}</p>
    <h1>สมัคร${teacher ? "ครู" : "นักเรียน"}</h1>
    <p class="muted">ยังไม่ต้องใช้รหัสเชิญ สมัครแล้วเข้าสู่ระบบในช่องของตนเองได้เลย</p>
    <form data-action="register" class="stack">
      <input type="hidden" name="role" value="${teacher ? "teacher" : "student"}">
      ${field("ชื่อ-นามสกุล", "fullName", "", { required: true })}
      ${field("ชื่อผู้ใช้", "username", "", { required: true })}
      ${field("อีเมล", "email", "", { type: "email", required: true })}
      ${teacher ? "" : `${field("รหัสนักเรียน", "studentCode", "")}${field("ระดับชั้น", "gradeLevel", "", { placeholder: "เช่น ม.4" })}<p class="hint">ถ้ากรอกรหัสนักเรียน อีเมลจะเป็น รหัสนักเรียน@banphai.ac.th</p>`}
      ${field("รหัสผ่าน", "password", "", { type: "password", required: true })}
      ${field("ยืนยันรหัสผ่าน", "confirm", "", { type: "password", required: true })}
      <button class="btn primary ${teacher ? "teacher" : "student"}" type="submit">สมัครบัญชี</button>
    </form>
    <p class="auth-links"><a href="#/login">กลับไปเข้าสู่ระบบ</a><a href="#/register/${teacher ? "student" : "teacher"}">สมัคร${teacher ? "นักเรียน" : "ครู"}แทน</a></p>
  </section>`;
}

export function renderForgot() {
  return `<section class="auth-card">
    <p class="eyebrow">กู้รหัสผ่าน</p>
    <h1>ตั้งรหัสผ่านใหม่</h1>
    <p class="muted">ยืนยันด้วยชื่อผู้ใช้และอีเมลที่สมัครไว้ บัญชีถูกบันทึกในระบบ</p>
    <form data-action="forgot" class="stack">
      ${field("ชื่อผู้ใช้", "username", "", { required: true })}
      ${field("อีเมลที่ลงทะเบียน", "email", "", { type: "email", required: true })}
      ${field("รหัสผ่านใหม่", "password", "", { type: "password", required: true })}
      <button class="btn primary" type="submit">บันทึกรหัสผ่านใหม่</button>
    </form>
    <p class="auth-links"><a href="#/login">กลับไปเข้าสู่ระบบ</a></p>
  </section>`;
}

function homeOf(user) {
  return user.role === "teacher" ? "#/t" : "#/s";
}

export const authActions = {
  async login(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const user = findUserByLogin(data.login);
    const expected = data.role === "teacher" ? "teacher" : "student";
    if (!user || user.role !== expected || !(await verifyPassword(user, data.password))) {
      toast(expected === "teacher" ? "บัญชีครูหรือรหัสผ่านไม่ถูกต้อง" : "บัญชีนักเรียนหรือรหัสผ่านไม่ถูกต้อง", "bad");
      return;
    }
    if (user.status === "disabled") {
      toast("บัญชีนี้ถูกปิดใช้งาน", "bad");
      return;
    }
    setSession(user.id, Boolean(data.remember));
    toast(`สวัสดี ${user.fullName}`);
    bus.go(homeOf(user));
  },
  async register(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const username = data.username.trim();
    const studentCode = data.studentCode?.trim() || "";
    const rawEmail = data.email.trim().toLowerCase();
    const email = (data.role !== "teacher" && studentEmail(studentCode)) || rawEmail;
    const contactEmail = rawEmail && rawEmail !== email ? rawEmail : "";
    const fullName = data.fullName.trim();
    if (fullName.length < 2 || username.length < 3) {
      toast("กรอกชื่อและชื่อผู้ใช้อย่างน้อย 3 ตัวอักษร", "bad");
      return;
    }
    if (data.password.length < 6) {
      toast("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร", "bad");
      return;
    }
    if (data.password !== data.confirm) {
      toast("รหัสผ่านยืนยันไม่ตรงกัน", "bad");
      return;
    }
    if (
      getDb().users.some(
        (user) =>
          user.username.toLowerCase() === username.toLowerCase() ||
          user.email.toLowerCase() === email ||
          (contactEmail && user.contactEmail?.toLowerCase() === contactEmail)
      )
    ) {
      toast("ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้แล้ว", "bad");
      return;
    }
    const secret = await hashPassword(data.password);
    const user = {
      id: uid("usr"),
      role: data.role === "teacher" ? "teacher" : "student",
      username,
      email,
      ...(contactEmail ? { contactEmail } : {}),
      fullName,
      avatar: "",
      status: "active",
      studentCode,
      gradeLevel: data.gradeLevel?.trim() || "",
      school: "",
      createdAt: new Date().toISOString(),
      ...secret,
    };
    update((db) => db.users.push(user));
    await flushPersist();
    setSession(user.id, true);
    toast("สมัครบัญชีสำเร็จ");
    bus.go(homeOf(user));
  },
  async forgot(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const uname = data.username.trim().toLowerCase();
    const mail = data.email.trim().toLowerCase();
    const user = getDb().users.find(
      (item) =>
        item.username.toLowerCase() === uname &&
        (item.email.toLowerCase() === mail || item.contactEmail?.toLowerCase() === mail)
    );
    if (!user) {
      toast("ไม่พบบัญชีที่ตรงกับชื่อผู้ใช้และอีเมล", "bad");
      return;
    }
    if (data.password.length < 6) {
      toast("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร", "bad");
      return;
    }
    const secret = await hashPassword(data.password);
    update((db) => {
      const row = db.users.find((item) => item.id === user.id);
      row.passwordHash = secret.passwordHash;
      row.salt = secret.salt;
    });
    await flushPersist();
    toast("ตั้งรหัสผ่านใหม่แล้ว");
    bus.go("#/login");
  },
};

export function bindRoleSwitch(form) {
  const role = form.elements.role;
  if (!role) return;
  const sync = () => {
    const teacher = role.value === "teacher";
    form.querySelectorAll(".teacher-only").forEach((node) => { node.hidden = !teacher; });
    form.querySelectorAll(".student-only").forEach((node) => { node.hidden = teacher; });
  };
  role.addEventListener("change", sync);
  sync();
}

export function sessionUser() {
  return currentUser();
}
