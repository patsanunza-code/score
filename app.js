import { adminActions, renderAdminDashboard, renderAdminUsers } from "./admin.js";
import { bindRoleSwitch, authActions, renderForgot, renderLogin, renderRegister } from "./auth.js";
import { bus } from "./bus.js";
import { esc, icon, resolveAsk, toast } from "./dom.js";
import { renderNotifications, renderSettings, sharedActions } from "./shared.js";
import { renderAssignments, renderJoin, renderStudentAnalytics, renderStudentHome, renderStudentSubject, studentActions } from "./student.js";
import {
  commitScoreInput,
  markSaving,
  moveScore,
  moveTab,
  pasteScores,
  renderAudit,
  renderDashboard,
  renderReports,
  renderSubject,
  renderSubjects,
  teacherActions,
} from "./teacher.js";
import { centralLogout, currentUser, getDb, hydrate, startSync, ui, unreadCount } from "./store.js";

const actions = {
  ...authActions,
  ...sharedActions,
  ...teacherActions,
  ...studentActions,
  ...adminActions,
  async logout() {
    await centralLogout();
    bus.go("#/login");
  },
  "toggle-nav"() {
    document.querySelector(".sidebar")?.classList.toggle("open");
    document.querySelector(".scrim")?.classList.toggle("show");
  },
  "toggle-theme"() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("gradeos.theme", next);
    bus.render();
  },
  "close-modal"() { resolveAsk(false); },
  "confirm-yes"() { resolveAsk(true); },
  "confirm-no"() { resolveAsk(false); },
};

function partsOf() {
  return (location.hash.replace(/^#/, "") || "/login").split("/").filter(Boolean);
}

function render() {
  const root = document.getElementById("app");
  const user = currentUser();
  const parts = partsOf();
  const [area, page, id, tab] = parts;
  if (!user) {
    const registerRole = page === "teacher" ? "teacher" : "student";
    const screen = area === "register" ? renderRegister(registerRole) : area === "forgot" ? renderForgot() : renderLogin();
    if (area !== "login" && area !== "register" && area !== "forgot") location.hash = "#/login";
    root.innerHTML = `<main class="auth-screen"><div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>${screen}</main>`;
    const form = root.querySelector("form");
    if (form) bindRoleSwitch(form);
    document.title = `${area === "register" ? "สมัครบัญชี" : area === "forgot" ? "ลืมรหัสผ่าน" : "เข้าสู่ระบบ"} · GradeOS`;
    return;
  }
  if (area !== "t" && area !== "s" && area !== "a") {
    location.hash = user.role === "admin" ? "#/a" : user.role === "teacher" ? "#/t" : "#/s";
    return;
  }
  if (
    (area === "a" && user.role !== "admin") ||
    (area === "t" && user.role !== "teacher" && user.role !== "admin") ||
    (area === "s" && user.role !== "student")
  ) {
    location.hash = user.role === "admin" ? "#/a" : user.role === "teacher" ? "#/t" : "#/s";
    return;
  }
  let title = "ภาพรวม";
  let body = "";
  if (user.role === "admin" && area === "a") {
    if (page === "users") {
      title = "จัดการผู้ใช้";
      body = renderAdminUsers(user);
    } else if (page === "notifications") {
      title = "แจ้งเตือน";
      body = renderNotifications(user);
    } else if (page === "settings") {
      title = "ตั้งค่า";
      body = renderSettings(user);
    } else {
      title = "ผู้ดูแลระบบ";
      body = renderAdminDashboard(user);
    }
  } else if (user.role === "teacher" || user.role === "admin") {
    if (page === "subjects" && id) {
      title = "รายวิชา";
      body = renderSubject(user, id, tab || "overview");
    } else if (page === "subjects") {
      title = "รายวิชา";
      body = renderSubjects(user);
    } else if (page === "reports") {
      title = "รายงาน";
      body = renderReports(user);
    } else if (page === "audit") {
      title = "ประวัติ";
      body = renderAudit(user);
    } else if (page === "notifications") {
      title = "แจ้งเตือน";
      body = renderNotifications(user);
    } else if (page === "settings") {
      title = "ตั้งค่า";
      body = renderSettings(user);
    } else body = renderDashboard(user);
  } else if (page === "join") {
    title = "เข้าร่วมวิชา";
    body = renderJoin();
  } else if (page === "subjects" && id) {
    title = "คะแนนรายวิชา";
    body = renderStudentSubject(user, id);
  } else if (page === "assignments") {
    title = "งานของฉัน";
    body = renderAssignments(user);
  } else if (page === "analytics") {
    title = "วิเคราะห์";
    body = renderStudentAnalytics(user);
  } else if (page === "notifications") {
    title = "แจ้งเตือน";
    body = renderNotifications(user);
  } else if (page === "settings") {
    title = "ตั้งค่า";
    body = renderSettings(user);
  } else body = renderStudentHome(user);
  root.innerHTML = shell(user, title, body);
  document.title = `${title} · GradeOS`;
}

function shell(user, title, body) {
  const admin = user.role === "admin";
  const teacher = user.role === "teacher" || admin;
  const homeHash = admin ? "#/a" : teacher ? "#/t" : "#/s";
  const links = admin
    ? [["#/a", "ภาพรวมระบบ", "grid"], ["#/a/users", "จัดการผู้ใช้", "users"], ["#/t/subjects", "รายวิชา", "book"], ["#/t/reports", "รายงาน", "file"], ["#/t/audit", "ประวัติการแก้", "chart"], ["#/a/notifications", "แจ้งเตือน", "bell"], ["#/a/settings", "ตั้งค่า", "settings"]]
    : teacher
    ? [["#/t", "ภาพรวม", "grid"], ["#/t/subjects", "รายวิชา", "book"], ["#/t/reports", "รายงาน", "file"], ["#/t/audit", "ประวัติการแก้", "chart"], ["#/t/notifications", "แจ้งเตือน", "bell"], ["#/t/settings", "ตั้งค่า", "settings"]]
    : [["#/s", "ภาพรวม", "grid"], ["#/s/join", "เข้าร่วมวิชา", "plus"], ["#/s/assignments", "งานของฉัน", "file"], ["#/s/analytics", "วิเคราะห์", "chart"], ["#/s/notifications", "แจ้งเตือน", "bell"], ["#/s/settings", "ตั้งค่า", "settings"]];
  const hash = location.hash.split("?")[0] || homeHash;
  const unread = unreadCount(user.id);
  const nav = links.map(([href, label, glyph]) => {
    const active = href === "#/t" || href === "#/s" || href === "#/a" ? hash === href : hash.startsWith(href);
    const badge = href.endsWith("notifications") && unread ? `<em>${unread}</em>` : "";
    return `<a class="nav-link ${active ? "active" : ""}" href="${href}">${icon(glyph)}<span>${label}</span>${badge}</a>`;
  }).join("");
  const phoneLinks = admin
    ? [["#/a", "ระบบ", "grid"], ["#/a/users", "ผู้ใช้", "users"], ["#/t/subjects", "วิชา", "book"], ["#/a/notifications", "แจ้งเตือน", "bell"], ["#/a/settings", "ตั้งค่า", "settings"]]
    : teacher
    ? [["#/t", "ภาพรวม", "grid"], ["#/t/subjects", "รายวิชา", "book"], ["#/t/reports", "รายงาน", "file"], ["#/t/notifications", "แจ้งเตือน", "bell"], ["#/t/settings", "ตั้งค่า", "settings"]]
    : [["#/s", "ภาพรวม", "grid"], ["#/s/assignments", "งาน", "file"], ["#/s/analytics", "วิเคราะห์", "chart"], ["#/s/notifications", "แจ้งเตือน", "bell"], ["#/s/settings", "ตั้งค่า", "settings"]];
  const tabbar = phoneLinks.map(([href, label, glyph]) => {
    const active = href === "#/t" || href === "#/s" || href === "#/a" ? hash === href : hash.startsWith(href);
    const badge = href.endsWith("notifications") && unread ? `<em>${unread}</em>` : "";
    return `<a class="${active ? "active" : ""}" href="${href}">${icon(glyph)}<span>${label}</span>${badge}</a>`;
  }).join("");
  return `<div class="shell">
    <aside class="sidebar">
      <a class="brand" href="${homeHash}"><strong>GradeOS</strong><small>${esc(getDb().settings.schoolName)}</small></a>
      <nav>${nav}</nav>
      <button type="button" class="nav-link logout" data-action="logout">${icon("logout")}<span>ออกจากระบบ</span></button>
    </aside>
    <div class="scrim" data-action="toggle-nav"></div>
    <div class="workspace">
      <header class="topbar">
        <button type="button" class="icon-btn menu-btn" data-action="toggle-nav" aria-label="เมนู">${icon("menu")}</button>
        <h1>${esc(title)}</h1>
        <div class="cluster">
          <span id="system-save" class="system-save ${ui.systemSaved ? "" : "warn"}">${esc(ui.systemSave)}</span>
          <button type="button" class="icon-btn" data-action="toggle-theme" aria-label="สลับธีม">${icon(document.documentElement.dataset.theme === "dark" ? "sun" : "moon")}</button>
          <a class="icon-btn bell" href="${admin ? "#/a/notifications" : teacher ? "#/t/notifications" : "#/s/notifications"}" aria-label="การแจ้งเตือน">${icon("bell")}${unread ? `<em>${unread}</em>` : ""}</a>
          <a class="who" href="${admin ? "#/a/settings" : teacher ? "#/t/settings" : "#/s/settings"}">${user.avatar ? `<img src="${user.avatar}" alt="">` : `<span>${esc(user.fullName.slice(0, 1))}</span>`}<b>${esc(user.fullName)}</b></a>
        </div>
      </header>
      <div class="content">${body}</div>
    </div>
    <nav class="tabbar" aria-label="เมนูหลัก">${tabbar}</nav>
  </div>`;
}

bus.render = () => {
  try { render(); }
  catch (error) {
    console.error(error);
    document.getElementById("app").innerHTML = `<div class="empty">แสดงหน้านี้ไม่สำเร็จ กรุณารีเฟรช</div>`;
  }
};

async function run(action, ...args) {
  try {
    await action(...args);
  } catch (error) {
    console.error(error);
    toast("ทำรายการไม่สำเร็จ", "bad");
  }
}

document.addEventListener("click", async (event) => {
  if (event.target.classList?.contains("modal-back")) {
    resolveAsk(false);
    return;
  }
  const el = event.target.closest("[data-action]");
  if (!el || el.matches("input, select, textarea, form")) return;
  const action = actions[el.dataset.action];
  if (!action) return;
  event.preventDefault();
  await run(action, el, event);
});

document.addEventListener("submit", async (event) => {
  const action = actions[event.target.dataset?.action];
  if (!action) return;
  event.preventDefault();
  await run(action, event.target, event);
});

document.addEventListener("change", async (event) => {
  const action = actions[event.target.dataset?.action];
  if (!action || event.target.dataset.action === "sheet-query") return;
  await run(action, event.target, event);
});

let queryTimer = 0;
let saveTimer = 0;
document.addEventListener("input", (event) => {
  if (event.target.classList.contains("member-search")) {
    const q = event.target.value.trim().toLowerCase();
    event.target.closest(".member-picker")?.querySelectorAll(".member-row").forEach((row) => {
      row.hidden = Boolean(q) && !row.dataset.find.includes(q);
    });
    return;
  }
  if (event.target.classList.contains("score-input")) {
    markSaving();
    const input = event.target;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => commitScoreInput(input), 450);
  }
  if (event.target.dataset.action !== "sheet-query") return;
  const caret = event.target.selectionStart;
  teacherActions["sheet-query"](event.target);
  clearTimeout(queryTimer);
  queryTimer = setTimeout(() => {
    bus.render();
    const box = document.querySelector("[data-action='sheet-query']");
    if (!box) return;
    box.focus();
    box.setSelectionRange(caret, caret);
  }, 220);
});

document.addEventListener("keydown", (event) => {
  const typingScore = event.target.classList?.contains("score-input");
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && document.querySelector(".sheet, .group-board")) {
    event.preventDefault();
    teacherActions.undo();
    return;
  }
  if (!typingScore) return;
  if (event.key === "Enter") {
    event.preventDefault();
    moveScore(event.target, event.shiftKey ? -1 : 1);
  } else if (event.key === "Tab") {
    event.preventDefault();
    moveTab(event.target, event.shiftKey);
  }
});

document.addEventListener("paste", (event) => {
  if (!event.target.classList?.contains("score-input")) return;
  const text = event.clipboardData?.getData("text") || "";
  if (pasteScores(event.target, text)) event.preventDefault();
});

document.addEventListener("focusout", (event) => {
  if (event.target.classList?.contains("score-input")) commitScoreInput(event.target);
  if (event.target.classList?.contains("score-comment")) {
    const score = event.target.closest("td")?.querySelector(".score-input");
    if (score) commitScoreInput(score);
  }
});

window.addEventListener("hashchange", () => bus.render());
window.addEventListener("gradeos:remote", () => {
  const active = document.activeElement;
  if (active && (active.classList?.contains("score-input") || ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName))) return;
  bus.render();
});
window.addEventListener("gradeos:persist", () => {
  const node = document.getElementById("system-save");
  if (!node) return;
  node.textContent = ui.systemSave;
  node.classList.toggle("warn", !ui.systemSaved);
});

document.documentElement.dataset.theme = localStorage.getItem("gradeos.theme") || "light";
if (!window.crypto?.subtle) {
  document.getElementById("app").innerHTML = `<div class="empty">เปิดผ่าน http://localhost:8080 ระบบถึงจะบันทึกบัญชี รายวิชา และคะแนนแล้วเปิดขึ้นมาให้อัตโนมัติ</div>`;
  throw new Error("secure context required");
}

async function boot() {
  await hydrate();
  const user = currentUser();
  if (!location.hash) location.hash = user ? (user.role === "admin" ? "#/a" : user.role === "teacher" ? "#/t" : "#/s") : "#/login";
  bus.render();
  startSync();
}

boot();
ui.saveText = ui.saveText || "พร้อมบันทึก";
