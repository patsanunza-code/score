import { bus } from "./bus.js";
import { esc, fmtWhen, toast } from "./dom.js";
import { adminUpdateUser, currentUser, getDb } from "./store.js";

const ROLE_LABELS = {
  admin: "ผู้ดูแลระบบ",
  teacher: "ครู",
  student: "นักเรียน",
};

export function renderAdminDashboard(user) {
  const db = getDb();
  const teachers = db.users.filter((u) => u.role === "teacher");
  const students = db.users.filter((u) => u.role === "student");
  const admins = db.users.filter((u) => u.role === "admin");
  const recentUsers = [...db.users]
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .slice(0, 8);

  return `<div class="page-head">
    <div><h2>ภาพรวมผู้ดูแลระบบ</h2><p class="muted">${esc(db.settings.schoolName)} · ${esc(user.fullName)}</p></div>
    <a class="btn primary" href="#/a/users">จัดการบัญชีผู้ใช้</a>
  </div>
  <section class="stat-grid">
    <article class="stat"><span>ผู้ใช้ทั้งหมด</span><strong>${db.users.length}</strong></article>
    <article class="stat"><span>ผู้ดูแลระบบ</span><strong>${admins.length}</strong></article>
    <article class="stat"><span>ครู</span><strong>${teachers.length}</strong></article>
    <article class="stat"><span>นักเรียน</span><strong>${students.length}</strong></article>
    <article class="stat"><span>รายวิชาทั้งหมด</span><strong>${db.subjects.length}</strong></article>
    <article class="stat"><span>คะแนนที่บันทึก</span><strong>${db.scores.length}</strong></article>
  </section>
  <article class="card">
    <h3>บัญชีล่าสุดในระบบกลาง</h3>
    ${recentUsers.length
      ? recentUsers
          .map(
            (u) => `<div class="list-row">
              <span><strong>${esc(u.fullName)}</strong> <small class="muted">(${esc(u.username)} · ${esc(ROLE_LABELS[u.role] || u.role)})</small></span>
              <span class="badge ${u.status === "disabled" ? "danger" : "ok"}">${u.status === "disabled" ? "ปิดใช้งาน" : "ใช้งานอยู่"}</span>
            </div>`
          )
          .join("")
      : `<p class="muted">ยังไม่มีบัญชีผู้ใช้</p>`}
  </article>`;
}

export function renderAdminUsers(me) {
  const users = [...getDb().users].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const rows = users.length
    ? users
        .map(
          (u) => `<tr>
            <td><strong>${esc(u.fullName)}</strong><br><small class="muted">${esc(u.username)}</small></td>
            <td>${esc(u.email)}${u.studentCode ? `<br><small class="muted">รหัส ${esc(u.studentCode)}</small>` : ""}</td>
            <td>
              <select data-action="admin-role" data-id="${esc(u.id)}" ${u.id === me.id ? "disabled" : ""}>
                <option value="student" ${u.role === "student" ? "selected" : ""}>นักเรียน</option>
                <option value="teacher" ${u.role === "teacher" ? "selected" : ""}>ครู</option>
                <option value="admin" ${u.role === "admin" ? "selected" : ""}>ผู้ดูแลระบบ</option>
              </select>
            </td>
            <td><span class="badge ${u.status === "disabled" ? "danger" : "ok"}">${u.status === "disabled" ? "ปิดใช้งาน" : "ใช้งานอยู่"}</span></td>
            <td>${fmtWhen(u.createdAt)}</td>
            <td>
              ${u.id === me.id
                ? `<span class="muted">บัญชีปัจจุบัน</span>`
                : `<button type="button" class="btn ghost" data-action="admin-toggle-status" data-id="${esc(u.id)}" data-next="${u.status === "disabled" ? "active" : "disabled"}">${u.status === "disabled" ? "เปิดใช้งาน" : "ปิดใช้งาน"}</button>`}
            </td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="6" class="muted">ไม่มีข้อมูลผู้ใช้</td></tr>`;

  return `<div class="page-head">
    <div><h2>จัดการบัญชีผู้ใช้</h2><p class="muted">จัดการสิทธิ์ Admin / Teacher / Student และสถานะการใช้งานในฐานข้อมูลกลาง</p></div>
  </div>
  <article class="card">
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>ชื่อผู้ใช้</th><th>อีเมล / รหัส</th><th>สิทธิ์</th><th>สถานะ</th><th>สร้างเมื่อ</th><th>จัดการ</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </article>`;
}

export const adminActions = {
  async "admin-role"(select) {
    const me = currentUser();
    if (!me || me.role !== "admin") return;
    await adminUpdateUser(select.dataset.id, { role: select.value });
    toast("อัปเดตสิทธิ์ผู้ใช้แล้ว");
    bus.render();
  },
  async "admin-toggle-status"(button) {
    const me = currentUser();
    if (!me || me.role !== "admin") return;
    await adminUpdateUser(button.dataset.id, { status: button.dataset.next });
    toast(button.dataset.next === "disabled" ? "ปิดใช้งานบัญชีแล้ว" : "เปิดใช้งานบัญชีแล้ว");
    bus.render();
  },
};
