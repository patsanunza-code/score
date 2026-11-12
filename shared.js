import { bus } from "./bus.js";
import { closeModal, esc, field, fmtWhen, toast } from "./dom.js";
import {
  currentUser,
  exportPayload,
  getDb,
  hashPassword,
  replaceDb,
  studentEmail,
  update,
  verifyPassword,
} from "./store.js";

export function renderNotifications(user) {
  const rows = getDb().notifications.filter((item) => item.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const list = rows.length
    ? rows.map((item) => `<article class="notice ${item.read ? "" : "unread"}">
        <div><strong>${esc(item.title)}</strong><p>${esc(item.body)}</p></div>
        <time>${fmtWhen(item.createdAt)}</time>
      </article>`).join("")
    : `<div class="empty">ยังไม่มีการแจ้งเตือน</div>`;
  return `<div class="page-head"><div><h2>การแจ้งเตือน</h2><p class="muted">งานใหม่ คะแนนที่ประกาศแล้ว และประกาศจากห้องเรียน</p></div>
    <button type="button" class="btn ghost" data-action="mark-read">อ่านทั้งหมด</button></div>${list}`;
}

export function renderSettings(user) {
  const teacher = user.role === "teacher";
  return `<div class="page-head"><div><h2>ข้อมูลส่วนตัว</h2><p class="muted">สถานะบัญชี: <span class="badge ok">${user.status === "active" ? "ใช้งานอยู่" : "ปิดใช้งาน"}</span> · ${teacher ? "ครู" : "นักเรียน"}</p></div>
    <button type="button" class="btn ghost" data-action="logout">ออกจากระบบ</button></div>
    <div class="grid-2">
      <form class="card stack" data-action="save-profile">
        <h3>โปรไฟล์</h3>
        <label class="avatar-edit">
          ${user.avatar ? `<img src="${user.avatar}" alt="">` : `<span>${esc(user.fullName.slice(0, 1))}</span>`}
          <input type="file" accept="image/*" data-action="avatar">
        </label>
        ${field("ชื่อ-นามสกุล", "fullName", user.fullName, { required: true })}
        ${teacher
          ? field("อีเมล", "email", user.email, { type: "email", required: true })
          : field("อีเมล", "email", studentEmail(user.studentCode) || user.email, { type: "email", readonly: true })}
        ${teacher ? "" : `<p class="hint">อีเมลนักเรียนเป็น รหัสนักเรียน@banphai.ac.th และเปลี่ยนตามรหัสนักเรียน</p>`}
        ${teacher ? field("โรงเรียน", "school", user.school || "") : field("รหัสนักเรียน", "studentCode", user.studentCode || "")}
        ${teacher ? "" : field("ระดับชั้น", "gradeLevel", user.gradeLevel || "")}
        <button class="btn primary" type="submit">บันทึกโปรไฟล์</button>
      </form>
      <form class="card stack" data-action="save-password">
        <h3>เปลี่ยนรหัสผ่าน</h3>
        ${field("รหัสผ่านปัจจุบัน", "current", "", { type: "password", required: true })}
        ${field("รหัสผ่านใหม่", "password", "", { type: "password", required: true })}
        ${field("ยืนยันรหัสผ่านใหม่", "confirm", "", { type: "password", required: true })}
        <button class="btn primary" type="submit">เปลี่ยนรหัสผ่าน</button>
      </form>
    </div>
    ${teacher ? `<form class="card stack" data-action="save-school">
      <h3>ตั้งค่าระบบบนเครื่องนี้</h3>
      ${field("ชื่อระบบ", "schoolName", getDb().settings.schoolName)}
      <p class="hint">รหัสเชิญครูยังไม่เปิดใช้ ครูและนักเรียนสมัครจากช่องของตนเองได้เลย</p>
      <button class="btn primary" type="submit">บันทึกการตั้งค่า</button>
    </form>
    <section class="card stack">
      <h3>สำรองข้อมูล</h3>
      <p class="muted">ข้อมูลทั้งระบบถูกเก็บในเบราว์เซอร์นี้ ดาวน์โหลดไฟล์สำรองไว้ย้ายเครื่องหรือกันข้อมูลหาย</p>
      <div class="cluster">
        <button type="button" class="btn primary" data-action="backup-download">ดาวน์โหลดไฟล์สำรอง</button>
        <label class="btn ghost">นำเข้าไฟล์สำรอง<input type="file" accept="application/json,.json" data-action="backup-import" hidden></label>
      </div>
    </section>` : ""}`;
}

export const sharedActions = {
  "mark-read"() {
    const user = currentUser();
    update((db) => db.notifications.forEach((item) => { if (item.userId === user.id) item.read = true; }));
    bus.render();
  },
  "save-profile"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    const studentCode = user.role === "student" ? data.studentCode?.trim() || "" : "";
    const email = (user.role === "student" && studentEmail(studentCode)) || data.email.trim().toLowerCase();
    if (getDb().users.some((item) => item.id !== user.id && item.email === email)) {
      toast("อีเมลนี้ถูกใช้แล้ว", "bad");
      return;
    }
    update((db) => {
      const row = db.users.find((item) => item.id === user.id);
      row.fullName = data.fullName.trim();
      row.email = email;
      if (row.role === "teacher") row.school = data.school?.trim() || "";
      else {
        row.studentCode = studentCode;
        row.gradeLevel = data.gradeLevel?.trim() || "";
      }
    });
    toast("บันทึกโปรไฟล์แล้ว");
    bus.render();
  },
  async "save-password"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    if (!(await verifyPassword(user, data.current))) {
      toast("รหัสผ่านปัจจุบันไม่ถูกต้อง", "bad");
      return;
    }
    if (data.password.length < 6 || data.password !== data.confirm) {
      toast("รหัสผ่านใหม่ไม่ตรงกันหรือสั้นเกินไป", "bad");
      return;
    }
    const secret = await hashPassword(data.password);
    update((db) => {
      const row = db.users.find((item) => item.id === user.id);
      row.passwordHash = secret.passwordHash;
      row.salt = secret.salt;
    });
    form.reset();
    toast("เปลี่ยนรหัสผ่านแล้ว");
  },
  "save-school"(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    update((db) => {
      db.settings.schoolName = data.schoolName.trim() || "ระบบจัดการคะแนน";
    });
    toast("บันทึกการตั้งค่าแล้ว");
    bus.render();
  },
  "backup-download"() {
    const blobName = `gradeos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([exportPayload()], { type: "application/json" }));
    link.download = blobName;
    link.click();
    URL.revokeObjectURL(link.href);
    toast("ดาวน์โหลดไฟล์สำรองแล้ว");
  },
  async "backup-import"(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const next = JSON.parse(await file.text());
      if (!next.users || !next.subjects) throw new Error("รูปแบบไฟล์ไม่ถูกต้อง");
      replaceDb(next);
      toast("นำเข้าข้อมูลแล้ว");
      closeModal();
      bus.render();
    } catch {
      toast("ไฟล์สำรองใช้ไม่ได้", "bad");
    }
  },
  async avatar(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 400000) {
      toast("ใช้ไฟล์รูปขนาดไม่เกิน 400 KB", "bad");
      return;
    }
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    const user = currentUser();
    update((db) => { db.users.find((item) => item.id === user.id).avatar = dataUrl; });
    toast("เปลี่ยนรูปโปรไฟล์แล้ว");
    bus.render();
  },
};
