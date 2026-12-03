import { bus } from "./bus.js";
import { average, categoryRates, distribution, findScore, formatScore, habitFromItems, leavesOf, masteryBand, round2, scoreCap, spreadOf, summarizeStudent } from "./calc.js";
import {
  ask,
  barChart,
  closeModal,
  daysLeft,
  download,
  downloadWord,
  esc,
  field,
  fmtDate,
  fmtWhen,
  lineChart,
  openModal,
  parseCsv,
  printHtml,
  workbookXml,
  toast,
} from "./dom.js";
import {
  ANNOUNCE_LEVELS,
  JOURNAL_FOCI,
  LEARNING_DOMAINS,
  SCORE_STATUSES,
  blankLearning,
  academicDefault,
  addClass,
  categoriesOf,
  classCode as makeClassCode,
  classesOf,
  currentUser,
  enrollmentsOfClass,
  enrollmentsOfSubject,
  getDb,
  hashPassword,
  itemsOf,
  nextSeat,
  notify,
  ownedSubject,
  scalesOf,
  seedSubjectParts,
  studentEmail,
  ui,
  uid,
  update,
  upsertScore,
  userById,
  writeAudit,
} from "./store.js";

const COLORS = ["#4f46e5", "#0891b2", "#d97706", "#7c3aed", "#e11d48", "#059669", "#0284c7"];

function term() {
  return academicDefault();
}

function subjectsOf(user) {
  const list = user.role === "admin" ? getDb().subjects : getDb().subjects.filter((subject) => subject.teacherId === user.id);
  return list.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function leavesFor(subjectId) {
  return categoriesOf(subjectId).flatMap((category) => leavesOf(itemsOf(subjectId), category.id).map((item) => ({ ...item, categoryName: category.name })));
}

function summarizeEnrollment(subjectId, enrollmentId, publishedOnly = false) {
  return summarizeStudent(categoriesOf(subjectId), itemsOf(subjectId), getDb().scores, enrollmentId, scalesOf(subjectId), { publishedOnly });
}

export function renderDashboard(user) {
  const subjects = subjectsOf(user).filter((subject) => subject.isActive);
  const classes = getDb().classes.filter((room) => subjects.some((subject) => subject.id === room.subjectId));
  const enrollments = getDb().enrollments.filter((enrollment) => classes.some((room) => room.id === enrollment.classId));
  const students = new Set(enrollments.map((enrollment) => enrollment.studentId));
  const works = subjects.reduce((sum, subject) => sum + leavesFor(subject.id).length, 0);
  let missing = 0;
  const percents = [];
  const bandCount = { support: 0, developing: 0, proficient: 0, advanced: 0, wait: 0 };
  enrollments.forEach((enrollment) => {
    const room = classes.find((item) => item.id === enrollment.classId);
    const summary = summarizeEnrollment(room.subjectId, enrollment.id);
    if (summary.percent != null) percents.push(summary.percent);
    bandCount[masteryBand(summary.percent).id] += 1;
    summary.categories.forEach((category) => category.items.forEach((item) => { if (item.pending) missing += 1; }));
  });
  const soon = subjects.flatMap((subject) => leavesFor(subject.id).filter((item) => {
    const left = daysLeft(item.dueAt);
    return left != null && left <= 7;
  }).map((item) => ({ item, subject }))).slice(0, 6);
  const recent = getDb().audit.filter((entry) => subjects.some((subject) => subject.id === entry.subjectId)).slice(-6).reverse();
  const subjectBars = subjects.map((subject, index) => {
    const values = enrollments.filter((enrollment) => classes.find((room) => room.id === enrollment.classId)?.subjectId === subject.id).map((enrollment) => summarizeEnrollment(subject.id, enrollment.id).percent);
    const value = average(values);
    return { label: subject.code || subject.name, value: value || 0, valueLabel: value == null ? "—" : String(value), color: COLORS[index % COLORS.length] };
  });
  const classBars = classes.map((room, index) => {
    const value = average(enrollmentsOfClass(room.id).map((enrollment) => summarizeEnrollment(room.subjectId, enrollment.id).percent));
    return { label: room.name, value: value || 0, valueLabel: value == null ? "—" : String(value), color: COLORS[index % COLORS.length] };
  });
  const buckets = percents.length ? distribution(percents).map((bucket, index) => ({ label: bucket.label, value: bucket.count, valueLabel: String(bucket.count), color: COLORS[index % COLORS.length] })) : [];
  const trendSubject = subjects.map((subject) => ({ subject, count: leavesFor(subject.id).length })).sort((a, b) => b.count - a.count)[0]?.subject;
  const trend = trendSubject ? buildTrend(trendSubject, enrollmentsOfSubject(trendSubject.id)) : [];
  return `<div class="page-head"><div><h2>ภาพรวม</h2><p class="muted">${esc(getDb().settings.schoolName)} · ${esc(user.fullName)}</p></div>
    <a class="btn primary" href="#/t/subjects">${iconPlus()}สร้างรายวิชา</a></div>
    <section class="stat-grid">
      ${stat("รายวิชา", subjects.length)}
      ${stat("ห้องเรียน", classes.length)}
      ${stat("นักเรียน", students.size)}
      ${stat("รายการงาน", works)}
      ${stat("ยังไม่กรอก", missing)}
      ${stat("คะแนนเฉลี่ย", percents.length ? `${average(percents)}%` : "—")}
    </section>
    <article class="card">
      <h3>กลุ่มตามระดับความเชี่ยวชาญ</h3>
      <p class="hint">แบ่งจากร้อยละของส่วนที่ประเมินแล้ว เพื่อดูว่าควรช่วยเหลือแบบใด ทั้งห้อง ไม่ได้เรียงอันดับนักเรียน</p>
      <div class="band-grid">
        ${bandCard("support", "ต้องช่วยเหลือ", bandCount.support, "เริ่มจากงานสั้นที่ทำสำเร็จได้")}
        ${bandCard("developing", "กำลังพัฒนา", bandCount.developing, "ฝึกทีละชุดเล็กจนกว่าจะถึง 70")}
        ${bandCard("proficient", "คล่องแคล่ว", bandCount.proficient, "ทบทวนจุดที่ยังพลาดให้คงทน")}
        ${bandCard("advanced", "เชี่ยวชาญ", bandCount.advanced, "คงจังหวะนี้และต่อยอดงานยากขึ้น")}
      </div>
    </article>
    <div class="grid-2">
      ${chartCard("คะแนนเฉลี่ยแต่ละวิชา", barChart(subjectBars))}
      ${chartCard("เปรียบเทียบแต่ละห้อง", barChart(classBars))}
      ${chartCard("การกระจายของคะแนน", barChart(buckets))}
      ${chartCard("พัฒนาการตามลำดับงาน", lineChart(trend))}
    </div>
    <div class="grid-2">
      <article class="card"><h3>งานที่ใกล้ถึงกำหนด</h3>${soon.length ? soon.map(({ item, subject }) => `<a class="list-row" href="#/t/subjects/${subject.id}/grades"><span>${esc(subject.name)} · ${esc(item.name)}</span><span class="${daysLeft(item.dueAt) < 0 ? "danger-text" : "muted"}">${fmtDate(item.dueAt)}</span></a>`).join("") : `<p class="muted">ไม่มีงานใน 7 วันนี้</p>`}</article>
      <article class="card"><h3>คะแนนที่แก้ล่าสุด</h3>${recent.length ? recent.map((entry) => `<p class="list-row"><span>${esc(userById(entry.actorId)?.fullName || "ครู")} แก้ ${esc(String(entry.oldValue ?? "ว่าง"))} เป็น ${esc(String(entry.newValue ?? "ว่าง"))}</span><span class="muted">${fmtWhen(entry.createdAt)}</span></p>`).join("") : `<p class="muted">ยังไม่มีการแก้คะแนน</p>`}</article>
    </div>`;
}

function buildTrend(subject, enrollments) {
  const leaves = leavesFor(subject.id);
  return leaves.map((leaf, index) => {
    const subset = leaves.slice(0, index + 1);
    const value = average(enrollments.map((enrollment) => summarizeStudent(categoriesOf(subject.id), subset, getDb().scores, enrollment.id, scalesOf(subject.id)).percent));
    return { label: leaf.name.slice(0, 8), value: value || 0 };
  }).filter((point) => point.value);
}

function stat(label, value) {
  return `<article class="stat"><span>${label}</span><strong>${esc(value)}</strong></article>`;
}

function bandCard(id, label, count, hint) {
  return `<section class="band ${id}"><strong>${esc(count)}</strong><span>${label}</span><small>${hint}</small></section>`;
}

function chartCard(title, body) {
  return `<article class="card"><h3>${title}</h3>${body}</article>`;
}

function iconPlus() {
  return "";
}

export function renderSubjects(user) {
  const subjects = subjectsOf(user);
  const list = subjects.length
    ? `<div class="card-grid">${subjects.map((subject) => {
        const count = enrollmentsOfSubject(subject.id).length;
        return `<a class="subject-card" href="#/t/subjects/${subject.id}/overview">
          <div class="cluster spread"><strong>${esc(subject.name)}</strong><span class="badge ${subject.isActive ? "ok" : "muted"}">${subject.isActive ? "เปิดใช้งาน" : "ปิดอยู่"}</span></div>
          <p class="muted">${esc(subject.code)} · ${esc(subject.gradeLevel || "ไม่ระบุชั้น")} · ${subject.year}/${subject.semester}</p>
          <p>${count} คน · ${classesOf(subject.id).length} ห้อง · ${subject.credits} หน่วยกิต</p>
        </a>`;
      }).join("")}</div>`
    : `<div class="empty">ยังไม่มีรายวิชา กดสร้างรายวิชาเพื่อเริ่มตั้งหมวดคะแนน</div>`;
  return `<div class="page-head"><div><h2>รายวิชา</h2><p class="muted">ครูหนึ่งคนสร้างได้หลายวิชา หลายห้อง และหลายภาคเรียน</p></div>
    <button type="button" class="btn primary" data-action="open-subject">สร้างรายวิชา</button></div>${list}`;
}

function subjectForm(user, sourceChoices) {
  const now = term();
  return `<form class="stack" data-action="create-subject">
    <div class="form-grid">
      ${field("ชื่อรายวิชา", "name", "", { required: true })}
      ${field("รหัสวิชา", "code", "", { required: true })}
      ${field("ชื่อครูผู้สอน", "teacherName", user.fullName, { required: true })}
      ${field("ระดับชั้น", "gradeLevel", "", { placeholder: "เช่น ม.4" })}
      ${field("ห้องเรียนแรก", "room", "", { placeholder: "เช่น ม.4/1" })}
      ${field("ปีการศึกษา", "year", now.year, { type: "number", required: true })}
      ${field("ภาคเรียน", "semester", now.semester, { type: "number", min: 1, required: true })}
      ${field("หน่วยกิต", "credits", 1, { type: "number", step: "0.5", min: 0 })}
      ${field("คะแนนเต็มทั้งรายวิชา", "maxScore", 100, { type: "number", step: "0.5", min: 1 })}
    </div>
    ${field("รายละเอียด", "description", "", { kind: "textarea" })}
    ${field("คัดลอกโครงสร้างจาก", "copyFrom", "", { kind: "select", options: [{ value: "", label: "ไม่คัดลอก ใช้ 5 หมวดมาตรฐาน" }, ...sourceChoices] })}
    <div class="row-end"><button class="btn ghost" type="button" data-action="close-modal">ยกเลิก</button><button class="btn primary" type="submit">สร้างรายวิชา</button></div>
  </form>`;
}

export function renderSubject(user, subjectId, tab = "overview") {
  const subject = ownedSubject(user, subjectId);
  if (!subject) return `<div class="empty">ไม่พบรายวิชา หรือคุณไม่ได้เป็นผู้สอน</div>`;
  const tabs = [["overview", "ภาพรวม"], ["learn", "การเรียนรู้"], ["people", "ห้องและนักเรียน"], ["categories", "หมวดคะแนน"], ["grades", "กรอกคะแนน"], ["analytics", "วิเคราะห์"], ["announcements", "ประกาศ"], ["scale", "เกณฑ์เกรด"]];
  const nav = `<nav class="tabs">${tabs.map(([id, label]) => `<a class="${tab === id ? "active" : ""}" href="#/t/subjects/${subject.id}/${id}">${label}</a>`).join("")}</nav>`;
  const pages = { overview: overviewTab, learn: learningTab, people: peopleTab, categories: categoriesTab, grades: gradesTab, analytics: analyticsTab, announcements: announcementsTab, scale: scaleTab };
  return `<div class="page-head"><div><p class="eyebrow">${esc(subject.code)} · ${subject.year}/${subject.semester}</p><h2>${esc(subject.name)}</h2></div>
    <a class="btn ghost" href="#/t/reports">ส่งออกรายงาน</a></div>${nav}<div class="tab-body">${(pages[tab] || overviewTab)(subject, user)}</div>`;
}

function overviewTab(subject) {
  const weight = categoriesOf(subject.id).reduce((sum, category) => sum + Number(category.weight), 0);
  return `<div class="grid-2">
    <form class="card stack" data-action="save-subject">
      <input type="hidden" name="id" value="${subject.id}">
      <div class="form-grid">
        ${field("ชื่อรายวิชา", "name", subject.name, { required: true })}
        ${field("รหัสวิชา", "code", subject.code, { required: true })}
        ${field("ครูผู้สอน", "teacherName", subject.teacherName)}
        ${field("ระดับชั้น", "gradeLevel", subject.gradeLevel || "")}
        ${field("ปีการศึกษา", "year", subject.year, { type: "number" })}
        ${field("ภาคเรียน", "semester", subject.semester, { type: "number" })}
        ${field("หน่วยกิต", "credits", subject.credits, { type: "number", step: "0.5" })}
        ${field("คะแนนเต็ม", "maxScore", subject.maxScore, { type: "number", step: "0.5" })}
      </div>
      ${field("รายละเอียด", "description", subject.description || "", { kind: "textarea" })}
      <div class="cluster">
        <button class="btn primary" type="submit">บันทึกรายวิชา</button>
        <button class="btn ghost" type="button" data-action="toggle-subject" data-id="${subject.id}">${subject.isActive ? "ปิดการใช้งาน" : "เปิดการใช้งาน"}</button>
        <button class="btn ghost" type="button" data-action="open-copy" data-id="${subject.id}">คัดลอกไปภาคเรียนใหม่</button>
        <button class="btn danger" type="button" data-action="delete-subject" data-id="${subject.id}">ลบรายวิชา</button>
      </div>
    </form>
    <article class="card stack">
      <h3>สถานะ</h3>
      <p><span class="badge ${subject.isActive ? "ok" : "muted"}">${subject.isActive ? "เปิดใช้งาน" : "ปิดอยู่ นักเรียนใหม่เข้าร่วมไม่ได้"}</span></p>
      <p>นักเรียน ${enrollmentsOfSubject(subject.id).length} คน ใน ${classesOf(subject.id).length} ห้อง</p>
      <p>สัดส่วนหมวดรวม ${formatScore(weight)} จากคะแนนเต็มรายวิชา ${formatScore(subject.maxScore)}</p>
      ${Math.abs(weight - Number(subject.maxScore)) > 0.01 ? `<p class="hint">สัดส่วนหมวดยังไม่เท่าคะแนนเต็มรายวิชา ปรับได้ที่แท็บหมวดคะแนน</p>` : ""}
      <h3>รหัสห้อง</h3>
      ${classesOf(subject.id).map((room) => `<p class="list-row"><span>${esc(room.name)}</span><code>${esc(room.classCode)}</code></p>`).join("") || `<p class="muted">ยังไม่มีห้องเรียน</p>`}
    </article>
  </div>`;
}

function pathwayCard(path = {}) {
  return `<article class="card stack pathway">
    <div class="form-grid">
      ${field("มหาวิทยาลัย", "university", path.university || "", { placeholder: "ชื่อมหาวิทยาลัยจริงของเส้นทางนี้" })}
      ${field("คณะ", "faculty", path.faculty || "")}
      ${field("สาขา", "major", path.major || "")}
    </div>
    ${field("เกรดและคะแนนวิชานี้จำเป็นอย่างไร", "why", path.why || "", { kind: "textarea" })}
    ${field("ต้องเรียนรู้อย่างไร", "learnHow", path.learnHow || "", { kind: "textarea" })}
    ${field("ต้องเรียนอะไร", "studyWhat", path.studyWhat || "", { kind: "textarea" })}
    ${field("ปรับปรุงตนเองอย่างไร", "improve", path.improve || "", { kind: "textarea" })}
    <button type="button" class="btn ghost small" data-action="remove-pathway">เอาเส้นทางนี้ออก</button>
  </article>`;
}

function domainFields(phase, bag) {
  return LEARNING_DOMAINS.map((domain) => field(domain.label, `${phase}_${domain.id}`, bag?.[domain.id] || "", { kind: "textarea" })).join("");
}

function learningTab(subject) {
  const learning = subject.learning || blankLearning();
  const paths = learning.pathways.length ? learning.pathways.map(pathwayCard).join("") : pathwayCard();
  const notes = getDb().journals.filter((item) => item.subjectId === subject.id);
  const written = notes.map((journal) => {
    const student = userById(getDb().enrollments.find((item) => item.id === journal.enrollmentId)?.studentId);
    const item = getDb().items.find((row) => row.id === journal.itemId);
    const body = JOURNAL_FOCI.map((focus) => {
      const part = journal.parts?.[focus.id] || {};
      const text = [part.label, part.aware, part.thought, part.event, part.feeling].filter(Boolean).join(" · ");
      return text ? `<p><strong>${focus.label}</strong> ${esc(text)}</p>` : "";
    }).join("");
    if (!body) return "";
    return `<article class="card"><h3>${esc(student?.fullName || "นักเรียน")} · ${esc(item?.name || "ช่องคะแนน")}</h3>${body}</article>`;
  }).filter(Boolean).join("");
  return `<form class="stack" data-action="save-learning">
    <input type="hidden" name="subjectId" value="${subject.id}">
    <article class="card stack">
      <h3>ความสำคัญและจำเป็นของสิ่งที่เรียน</h3>
      <p class="hint">นักเรียนจะเห็นข้อความนี้คู่กับคะแนนของตนเอง เขียนเฉพาะสิ่งที่วิชานี้ต้องการจริง</p>
      ${field("ความสำคัญ", "importance", learning.importance, { kind: "textarea" })}
      ${field("ความจำเป็น", "necessity", learning.necessity, { kind: "textarea" })}
    </article>
    <article class="card stack">
      <h3>ความรู้พื้นฐานก่อนเรียน</h3>
      ${domainFields("before", learning.before)}
    </article>
    <article class="card stack">
      <h3>สิ่งที่ควรรู้เมื่อเรียนแล้ว</h3>
      ${domainFields("after", learning.after)}
    </article>
    <section class="stack" id="pathway-rows">
      <div class="cluster spread"><h3>เส้นทางคณะ สาขา และมหาวิทยาลัย</h3><button type="button" class="btn ghost" data-action="add-pathway">เพิ่มเส้นทาง</button></div>
      <p class="hint">ระบบไม่ใส่คะแนนขั้นต่ำของมหาวิทยาลัยให้เอง ครูระบุว่าเกรดวิชานี้สัมพันธ์กับเส้นทางนั้นอย่างไร นักเรียนจะเห็นคู่กับแนวโน้มเกรดของตนเอง</p>
      ${paths}
    </section>
    <button class="btn primary" type="submit">บันทึกข้อมูลการเรียนรู้</button>
  </form>
  <section class="stack"><h3>อนุทินที่นักเรียนบันทึก</h3>${written || `<div class="empty">ยังไม่มีอนุทิน</div>`}</section>`;
}

function peopleTab(subject) {
  const students = getDb().users.filter((user) => user.role === "student");
  const rooms = classesOf(subject.id).map((room) => {
    const rows = enrollmentsOfClass(room.id).map((enrollment) => {
      const student = userById(enrollment.studentId);
      return `<tr><td>${esc(enrollment.seatNo)}</td><td>${esc(student?.fullName)}</td><td>${esc(student?.studentCode || "—")}</td><td>${esc(student?.email || "")}</td>
        <td><button type="button" class="btn ghost small" data-action="remove-student" data-id="${enrollment.id}">นำออก</button></td></tr>`;
    }).join("");
    return `<article class="card stack">
      <div class="cluster spread"><h3>${esc(room.name)} · ห้อง ${esc(room.room)}</h3><code>${esc(room.classCode)}</code></div>
      <div class="cluster">
        <button type="button" class="btn ghost small" data-action="copy-code" data-code="${esc(room.classCode)}">คัดลอกรหัส</button>
        <button type="button" class="btn ghost small" data-action="regen-code" data-id="${room.id}">สร้างรหัสใหม่</button>
        <button type="button" class="btn danger small" data-action="delete-class" data-id="${room.id}">ลบห้อง</button>
        <button type="button" class="btn ghost small" data-action="student-template">แบบไฟล์ CSV</button>
        <label class="btn ghost small">นำเข้า CSV<input hidden type="file" accept=".csv,text/csv" data-action="import-students" data-class="${room.id}"></label>
      </div>
      <div class="table-wrap"><table class="data"><thead><tr><th>เลขที่</th><th>ชื่อ</th><th>รหัส</th><th>อีเมล</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="5">ยังไม่มีนักเรียน</td></tr>`}</tbody></table></div>
      <form class="form-grid" data-action="add-student">
        <input type="hidden" name="classId" value="${room.id}">
        ${field("นักเรียนที่มีบัญชี", "existingId", "", { kind: "select", options: [{ value: "", label: "หรือสร้างคนใหม่ด้านล่าง" }, ...students.map((student) => ({ value: student.id, label: `${student.fullName} (${student.username})` }))] })}
        ${field("ชื่อนักเรียนใหม่", "fullName", "")}
        ${field("รหัสนักเรียน", "studentCode", "")}
        ${field("เลขที่", "seatNo", nextSeat(getDb(), room.id), { type: "number", min: 1 })}
        <p class="hint">อีเมลถูกตั้งเป็น รหัสนักเรียน@banphai.ac.th อัตโนมัติ</p>
        <button class="btn primary" type="submit">เพิ่มนักเรียน</button>
      </form>
    </article>`;
  }).join("");
  return `<form class="card cluster" data-action="add-class">
      <input type="hidden" name="subjectId" value="${subject.id}">
      ${field("ชื่อห้อง", "name", "", { required: true, placeholder: "ม.4/2" })}
      ${field("ห้องเรียน", "room", "", { placeholder: "ห้อง 401" })}
      <button class="btn primary" type="submit">เพิ่มห้อง</button>
    </form>${rooms || `<div class="empty">เพิ่มห้องเรียนเพื่อรับนักเรียน</div>`}`;
}

function categoriesTab(subject) {
  const items = itemsOf(subject.id);
  const blocks = categoriesOf(subject.id).map((category, index) => {
    const tree = renderTree(items, category.id, null, 0);
    return `<article class="card stack">
      <header class="cluster spread">
        <h3><i class="swatch" style="background:${COLORS[index % COLORS.length]}"></i>${esc(category.name)}</h3>
        <label class="inline">สัดส่วน <input data-action="save-weight" data-id="${category.id}" type="number" min="0" step="0.5" value="${esc(category.weight)}"></label>
      </header>
      <div class="cluster">
        <button type="button" class="btn ghost small" data-action="open-category" data-id="${category.id}" data-subject="${subject.id}">แก้ชื่อ</button>
        <button type="button" class="btn ghost small" data-action="open-item" data-subject="${subject.id}" data-category="${category.id}">เพิ่มงาน</button>
        <button type="button" class="btn danger small" data-action="delete-category" data-id="${category.id}">ลบหมวด</button>
      </div>
      ${tree || `<p class="muted">ยังไม่มีรายการย่อย</p>`}
    </article>`;
  }).join("");
  return `<div class="cluster">
      <button type="button" class="btn primary" data-action="open-category" data-subject="${subject.id}">เพิ่มหมวด</button>
      <button type="button" class="btn ghost" data-action="open-item" data-subject="${subject.id}">เพิ่มรายการงาน</button>
    </div>${blocks || `<div class="empty">ยังไม่มีหมวดคะแนน</div>`}`;
}

function renderTree(items, categoryId, parentId, depth) {
  const rows = items.filter((item) => item.categoryId === categoryId && (item.parentId || null) === parentId).sort((a, b) => a.sortOrder - b.sortOrder);
  if (!rows.length) return "";
  return `<ul class="tree">${rows.map((item) => {
    const children = renderTree(items, categoryId, item.id, depth + 1);
    const collapsed = ui.collapsed[item.id];
    return `<li>
      <div class="tree-row">
        ${children ? `<button type="button" class="icon-btn" data-action="toggle-folder" data-id="${item.id}">${collapsed ? "▸" : "▾"}</button>` : `<span class="tree-gap"></span>`}
        <div><strong>${esc(item.name)}</strong><p class="muted">เต็ม ${formatScore(item.maxScore)} · ${esc(workLabel(item.workType))} · ส่ง ${fmtDate(item.dueAt)}${item.note ? ` · ${esc(item.note)}` : ""}</p></div>
        <div class="cluster">
          <button type="button" class="btn ghost small" data-action="move-item" data-id="${item.id}" data-dir="-1">ขึ้น</button>
          <button type="button" class="btn ghost small" data-action="move-item" data-id="${item.id}" data-dir="1">ลง</button>
          <button type="button" class="btn ghost small" data-action="open-item" data-id="${item.id}">แก้ไข</button>
          <button type="button" class="btn ghost small" data-action="copy-item" data-id="${item.id}">คัดลอก</button>
          <button type="button" class="btn ghost small" data-action="open-item" data-parent="${item.id}" data-category="${item.categoryId}" data-subject="${item.subjectId}">เพิ่มย่อย</button>
          <button type="button" class="btn danger small" data-action="delete-item" data-id="${item.id}">ลบ</button>
        </div>
      </div>
      ${collapsed ? "" : children}
    </li>`;
  }).join("")}</ul>`;
}

function workLabel(type) {
  return { individual: "เดี่ยว", group: "กลุ่ม", exam: "สอบ" }[type] || "เดี่ยว";
}

function gradesTab(subject) {
  const rooms = classesOf(subject.id);
  if (!rooms.length) return `<div class="empty">เพิ่มห้องเรียนและนักเรียนก่อนกรอกคะแนน</div>`;
  if (ui.sheet.subjectId !== subject.id) {
    ui.sheet = { ...ui.sheet, subjectId: subject.id, classId: rooms[0].id, itemId: "" };
  }
  if (!rooms.some((room) => room.id === ui.sheet.classId)) ui.sheet.classId = rooms[0].id;
  const leaves = leavesFor(subject.id);
  if (!leaves.length) return `<div class="empty">เพิ่มรายการงานในแท็บหมวดคะแนนก่อน แล้วกลับมากรอกคะแนน</div>`;
  const item = leaves.find((leaf) => leaf.id === ui.sheet.itemId) || null;
  const itemOptions = leaves.map((leaf) => {
    const category = categoriesOf(subject.id).find((row) => row.id === leaf.categoryId);
    return `<option value="${leaf.id}" ${item?.id === leaf.id ? "selected" : ""}>${esc(category?.name || "หมวด")} · ${esc(leaf.name)} (${esc(workLabel(leaf.workType))})</option>`;
  }).join("");
  const tools = `<div class="sheet-tools">
      <label>ห้อง <select data-action="sheet-class">${rooms.map((room) => `<option value="${room.id}" ${room.id === ui.sheet.classId ? "selected" : ""}>${esc(room.name)}</option>`).join("")}</select></label>
      <label>ช่องคะแนน <select data-action="sheet-item"><option value="">เลือกช่องคะแนน</option>${itemOptions}</select></label>
      ${item ? `<label>สถานะ <select data-action="sheet-filter">${[{ id: "all", label: "ทั้งหมด" }, ...SCORE_STATUSES].map((status) => `<option value="${status.id}" ${ui.sheet.filter === status.id ? "selected" : ""}>${status.label}</option>`).join("")}</select></label>
      <label>ค้นหา <input data-action="sheet-query" value="${esc(ui.sheet.q)}" placeholder="ชื่อหรือรหัสนักเรียน"></label>
      <label>เรียง <select data-action="sheet-sort">
        <option value="seat" ${ui.sheet.sort === "seat" ? "selected" : ""}>เลขที่</option>
        <option value="name" ${ui.sheet.sort === "name" ? "selected" : ""}>ชื่อ</option>
        <option value="total" ${ui.sheet.sort === "total" ? "selected" : ""}>คะแนน</option>
      </select></label>
      <button type="button" class="btn ghost" data-action="undo">ย้อนกลับ</button>
      <button type="button" class="btn ghost" data-action="publish-column" data-subject="${subject.id}" data-item="${item.id}">ประกาศช่องนี้</button>
      <button type="button" class="btn ghost" data-action="publish-all" data-subject="${subject.id}">ประกาศคะแนนที่กรอกแล้ว</button>
      <label class="btn ghost">วางจากไฟล์ CSV<input hidden type="file" accept=".csv,text/csv" data-action="import-scores" data-subject="${subject.id}"></label>` : ""}
      <strong id="save-state" class="save-state">${esc(ui.saveText)}</strong>
    </div>`;
  if (!item) return `${tools}<div class="empty">เลือกช่องคะแนนก่อน แล้วจึงกำหนดสถานะและกรอกคะแนน</div>`;
  const body = (item.workType || "individual") === "group" ? groupEntry(subject, item) : individualEntry(subject, item);
  return `${tools}${body}<div class="legend">${SCORE_STATUSES.map((status) => `<span class="pill status-${status.id}">${status.label}</span>`).join("")}</div>`;
}

function individualEntry(subject, item) {
  const enrollments = enrollmentsOfClass(ui.sheet.classId).filter((enrollment) => rowMatches(enrollment, [item]));
  const sorted = enrollments.map((enrollment) => ({ enrollment, student: userById(enrollment.studentId), summary: summarizeEnrollment(subject.id, enrollment.id) }));
  sorted.sort((a, b) => {
    if (ui.sheet.sort === "name") return a.student.fullName.localeCompare(b.student.fullName, "th") * ui.sheet.dir;
    if (ui.sheet.sort === "total") return ((a.summary.percent || -1) - (b.summary.percent || -1)) * ui.sheet.dir;
    return (Number(a.enrollment.seatNo) - Number(b.enrollment.seatNo)) * ui.sheet.dir;
  });
  const body = sorted.map(({ enrollment, student, summary }) => `<tr data-subject="${subject.id}" data-enroll="${enrollment.id}">
      <td>${esc(enrollment.seatNo)}</td>
      <td><strong>${esc(student?.fullName || "")}</strong><br><small>${esc(student?.studentCode || "")}</small></td>
      ${scoreCell(subject.id, enrollment.id, item)}
      <td class="row-total">${summary.total == null ? "—" : `${formatScore(summary.total)}/100${summary.temporary ? " *" : ""}`}</td>
      <td class="row-grade">${esc(summary.grade || "—")}</td>
    </tr>`).join("");
  const hint = `กรอกได้ไม่เกินคะแนนเต็มตามสถานะ · ช้าครั้งที่ 1 เหลือ 90% · ช้าครั้งที่ 2 เหลือ 80% · ช้าครั้งที่ 3 เหลือ 70% · ติดตามทวงถาม เหลือ 60% · ข้อเสนอแนะในแต่ละช่องแสดงให้นักเรียนคนนั้นเห็นเมื่อประกาศคะแนน`;
  return `<p class="hint">${hint}</p>
    <p class="hint">คะแนนดิบที่เกินสัดส่วนหมวดจะถูกคำนวณรวมอัตโนมัติให้เต็ม 100 · Enter ลงแถวถัดไป · ช่องว่างไม่ถูกคิดเป็น 0 · * คือยังประเมินไม่ครบ</p>
    <div class="sheet-wrap"><table class="sheet"><thead><tr><th>เลขที่</th><th>ชื่อ</th><th>${esc(item.name)}</th><th>รวม/100</th><th>เกรด</th></tr></thead>
    <tbody>${body || `<tr><td colspan="5">ไม่พบนักเรียนตามตัวกรอง</td></tr>`}</tbody></table></div>`;
}

function groupEntry(subject, item) {
  const classId = ui.sheet.classId;
  const groups = getDb().groups.filter((group) => group.itemId === item.id && group.classId === classId);
  const roster = enrollmentsOfClass(classId)
    .map((enrollment) => ({ enrollment, student: userById(enrollment.studentId) }))
    .sort((a, b) => Number(a.enrollment.seatNo) - Number(b.enrollment.seatNo));
  const taken = new Map();
  groups.forEach((group) => group.memberIds.forEach((id) => taken.set(id, group.id)));
  const cards = groups.map((group) => groupForm(subject, item, group, roster, taken)).join("");
  return `<p class="hint">งานกลุ่มใช้เพดานตามสถานะเช่นเดียวกับงานเดี่ยว · ติ๊กชื่อ หรือค้นเลขที่แล้วกดเลือก ได้ไม่เกิน 10 คน · คะแนนรวมคิดเข้าสัดส่วนเต็ม 100 · คอมเมนต์งานกลุ่มสมาชิกทุกคนเห็น · ข้อเสนอแนะรายคนแสดงเฉพาะนักเรียนคนนั้น</p>
    <div class="group-board">${cards}${groupForm(subject, item, null, roster, taken)}</div>`;
}

function groupForm(subject, item, group, roster, taken) {
  const members = new Set(group?.memberIds || []);
  const adjustments = new Map((group?.adjustments || []).map((row) => [row.enrollmentId, row]));
  const status = group?.status || "empty";
  const cap = scoreCap(item.maxScore, status);
  const options = SCORE_STATUSES.map((choice) => `<option value="${choice.id}" ${choice.id === status ? "selected" : ""}>${choice.label}</option>`).join("");
  const rows = roster.map(({ enrollment, student }) => {
    const owner = taken.get(enrollment.id);
    if (owner && owner !== group?.id) return "";
    const adj = adjustments.get(enrollment.id);
    const saved = findScore(getDb().scores, enrollment.id, item.id);
    const comment = saved?.groupId && saved.groupId === group?.id ? saved.comment || "" : "";
    return `<div class="member-row" data-find="${esc(`${enrollment.seatNo} ${student?.fullName || ""} ${student?.studentCode || ""}`.toLowerCase())}">
      <label class="check"><input type="checkbox" name="member" value="${esc(enrollment.id)}" data-action="limit-member" ${members.has(enrollment.id) ? "checked" : ""}> เลขที่ ${esc(enrollment.seatNo)} · ${esc(student?.fullName || "")}</label>
      <button type="button" class="btn ghost small" data-action="pick-member">เลือก</button>
      <div class="member-extra">
        <input name="adj_${esc(enrollment.id)}" inputmode="decimal" value="${adj ? esc(adj.rawScore) : ""}" placeholder="คะแนนรายคน ถ้าว่างใช้คะแนนกลุ่ม">
        <input name="why_${esc(enrollment.id)}" value="${esc(adj?.reason || "")}" placeholder="สาเหตุถ้าหักคนนี้">
        <textarea name="note_${esc(enrollment.id)}" placeholder="ข้อเสนอแนะถึงคนนี้เท่านั้น">${esc(comment)}</textarea>
      </div>
    </div>`;
  }).join("");
  return `<form class="card stack" data-action="save-group" data-full="${esc(item.maxScore)}">
    <input type="hidden" name="subjectId" value="${esc(subject.id)}">
    <input type="hidden" name="classId" value="${esc(ui.sheet.classId)}">
    <input type="hidden" name="itemId" value="${esc(item.id)}">
    <input type="hidden" name="groupId" value="${esc(group?.id || "")}">
    <div class="cluster spread"><h3>${group ? `กลุ่ม ${group.memberIds.length} คน` : "เพิ่มกลุ่ม"}</h3>${group ? `<button type="button" class="btn danger small" data-action="delete-group" data-id="${esc(group.id)}">ลบกลุ่ม</button>` : ""}</div>
    <label class="field"><span>สถานะ</span><select name="status" data-action="group-status">${options}</select></label>
    <label class="field"><span>คะแนนกลุ่ม</span><input name="rawScore" inputmode="decimal" value="${group?.rawScore ?? ""}" placeholder="กรอกได้ไม่เกิน ${formatScore(cap)}"></label>
    <small class="cap-note">${capText(item.maxScore, cap)}</small>
    <label class="field"><span>สาเหตุที่ถูกหักคะแนนกลุ่ม</span><textarea name="reason" placeholder="พิมพ์เมื่อคะแนนกลุ่มน้อยกว่าคะแนนเต็มตามสถานะ">${esc(group?.reason || "")}</textarea></label>
    <label class="field"><span>คอมเมนต์งานกลุ่ม</span><textarea name="groupComment" placeholder="สมาชิกทุกคนในกลุ่มเห็นข้อความนี้">${esc(group?.comment || "")}</textarea></label>
    <div class="member-picker">
      <label class="field"><span>ค้นจากเลขที่หรือชื่อ</span><input class="member-search" placeholder="พิมพ์เลขที่ แล้วกดเลือก"></label>
      <p class="pick-count">เลือกแล้ว ${members.size}/10</p>
      <div class="member-list">${rows || `<p class="muted">ไม่มีรายชื่อที่เลือกได้</p>`}</div>
    </div>
    <button class="btn primary" type="submit">บันทึกกลุ่ม</button>
  </form>`;
}

function capText(full, cap) {
  const fullText = formatScore(full);
  const capShown = formatScore(cap);
  if (!(Number(full) > 0) || capShown === fullText) return `เต็ม ${fullText} (100%)`;
  const pct = Math.round((Number(cap) / Number(full)) * 100);
  return `เต็ม ${capShown} (${pct}% ของ ${fullText})`;
}

function syncPickCount(picker) {
  const count = picker.querySelectorAll('input[name="member"]:checked').length;
  const node = picker.querySelector(".pick-count");
  if (node) node.textContent = `เลือกแล้ว ${count}/10`;
  return count;
}

function rowMatches(enrollment, leaves) {
  const student = userById(enrollment.studentId);
  const q = ui.sheet.q.trim().toLowerCase();
  if (q && !`${student?.fullName} ${student?.studentCode} ${student?.username}`.toLowerCase().includes(q)) return false;
  if (ui.sheet.filter === "all") return true;
  return leaves.some((item) => (findScore(getDb().scores, enrollment.id, item.id)?.status || "empty") === ui.sheet.filter);
}

function scoreCell(subjectId, enrollmentId, item) {
  const score = findScore(getDb().scores, enrollmentId, item.id);
  const raw = score?.rawScore;
  const status = score?.status || "empty";
  const work = item.workType || "individual";
  const cap = scoreCap(item.maxScore, status, work);
  const draft = score && !score.published && (raw != null || status !== "empty");
  const options = SCORE_STATUSES.map((choice) => `<option value="${choice.id}" ${choice.id === status ? "selected" : ""}>${choice.label}</option>`).join("");
  return `<td class="sheet-cell status-${status}" data-subject="${subjectId}" data-enroll="${enrollmentId}" data-item="${item.id}" data-work="${esc(work)}" data-full="${item.maxScore}" data-max="${cap}" data-raw="${raw ?? ""}" data-label="${esc(item.name)}">
    ${draft ? `<i class="draft" title="ยังไม่ประกาศ"></i>` : ""}
    <select class="status-select" data-action="score-status">${options}</select>
    <input class="score-input" inputmode="decimal" autocomplete="off" value="${raw ?? ""}" placeholder="0–${formatScore(cap)}" aria-label="${esc(item.name)}">
    <small class="cap-note">${capText(item.maxScore, cap)}</small>
    <textarea class="score-comment" placeholder="ข้อเสนอแนะถึงนักเรียนคนนี้">${esc(score?.comment || "")}</textarea>
  </td>`;
}

function peopleOf(subject, classId = "") {
  const rooms = classesOf(subject.id).filter((room) => !classId || room.id === classId);
  return rooms.flatMap((room) => enrollmentsOfClass(room.id).map((enrollment) => {
    const summary = summarizeEnrollment(subject.id, enrollment.id);
    const items = summary.categories.flatMap((category) => category.items);
    const weak = categoryRates(summary.categories).filter((item) => item.rate != null).sort((a, b) => a.rate - b.rate)[0] || null;
    return {
      seat: enrollment.seatNo,
      name: userById(enrollment.studentId)?.fullName || "",
      room: room.name,
      percent: summary.percent,
      grade: summary.grade || "",
      summary,
      weak,
      habit: habitFromItems(items),
      band: masteryBand(summary.percent),
    };
  }));
}

function portraitOf(subject, classId = "") {
  const people = peopleOf(subject, classId);
  const spread = spreadOf(people.map((person) => person.percent));
  const habitTotal = people.reduce((sum, person) => sum + person.habit.total, 0);
  const onTime = people.reduce((sum, person) => sum + person.habit.onTime, 0);
  const late = people.reduce((sum, person) => sum + person.habit.late, 0);
  const gap = people.reduce((sum, person) => sum + person.habit.gap, 0);
  const names = new Map();
  people.forEach((person) => {
    categoryRates(person.summary.categories).forEach((rate) => {
      if (rate.rate == null) return;
      const bucket = names.get(rate.name) || [];
      bucket.push(rate.rate);
      names.set(rate.name, bucket);
    });
  });
  const categoryMeans = [...names.entries()].map(([name, values]) => ({ name, rate: average(values) })).sort((a, b) => a.rate - b.rate);
  const groups = [
    ["support", 0],
    ["developing", 55],
    ["proficient", 72],
    ["advanced", 85],
    ["wait", null],
  ].map(([id, sample]) => ({ ...masteryBand(sample), id, people: people.filter((person) => person.band.id === id) }));
  const skew = !spread
    ? "ยังไม่มีคะแนนพอสำหรับอ่านภาพรวมห้อง"
    : spread.mean - spread.median >= 8
      ? "ค่าเฉลี่ยสูงกว่าค่ากลางชัดเจน กลุ่มที่ตามไม่ทันถูกค่าเฉลี่ยบังไว้ จึงควรเปิดรายชื่อกลุ่มต้องช่วยเหลือก่อน"
      : spread.median - spread.mean >= 8
        ? "ค่ากลางสูงกว่าค่าเฉลี่ย บางคนห่างจากห้องมาก การดูแลรายคนสำคัญกว่าการดูแค่ค่าเฉลี่ย"
        : "ค่าเฉลี่ยและค่ากลางใกล้กัน ภาพรวมห้องค่อนข้างสม่ำเสมอ";
  return {
    people,
    spread,
    onTimeRate: habitTotal ? round2((onTime / habitTotal) * 100) : null,
    late,
    gap,
    categoryMeans,
    groups,
    skew,
  };
}

function planLine(person) {
  const parts = [person.band.hint];
  if (person.weak) parts.push(`ซ่อมเสริมหมวด${person.weak.name} ซึ่งอยู่ที่ ${person.weak.rate}%`);
  if (person.habit.gap) parts.push("ติดตามงานที่ยังไม่ส่งหรือขาดสอบก่อนเปิดเนื้อหาใหม่");
  else if (person.habit.late) parts.push("ช่วยแบ่งกำหนดส่งเป็นช่วงสั้น เพราะมีงานที่ส่งช้า");
  return parts.join(" ");
}

function analyticsTab(subject) {
  const enrollments = enrollmentsOfSubject(subject.id);
  const portrait = portraitOf(subject);
  const summaries = portrait.people;
  const cats = portrait.categoryMeans.map((category, index) => ({
    label: category.name,
    value: category.rate || 0,
    valueLabel: category.rate == null ? "—" : String(category.rate),
    color: COLORS[index % COLORS.length],
  }));
  const rooms = classesOf(subject.id).map((room, index) => {
    const value = average(summaries.filter((row) => row.room === room.name).map((row) => row.percent));
    return { label: room.name, value: value || 0, valueLabel: value == null ? "—" : String(value), color: COLORS[index % COLORS.length] };
  });
  const percents = summaries.map((row) => row.percent);
  const buckets = percents.length ? distribution(percents).map((bucket, index) => ({ label: bucket.label, value: bucket.count, valueLabel: String(bucket.count), color: COLORS[index % COLORS.length] })) : [];
  const passed = percents.filter((value) => value != null && value >= ui.riskBelow).length;
  const failed = percents.filter((value) => value != null && value < ui.riskBelow).length;
  const focus = portrait.categoryMeans[0];
  const spread = portrait.spread;
  const groups = portrait.groups.map((group) => `<section class="band ${group.id}"><strong>${group.people.length}</strong><span>${group.label}</span><small>${group.hint}</small>${group.people.length ? `<p>${group.people.map((person) => esc(person.name)).join(" · ")}</p>` : ""}</section>`).join("");
  const watch = portrait.groups.find((group) => group.id === "support")?.people || [];
  const roster = summaries.map((row) => `<tr><td>${esc(row.seat)}</td><td>${esc(row.name)}</td><td>${esc(row.room)}</td><td>${row.percent ?? "—"}</td><td>${esc(row.grade || "—")}</td><td>${esc(row.band.label)}</td><td>${esc(row.weak?.name || "—")}</td><td>${row.habit.rate == null ? "—" : `${row.habit.rate}%`}</td></tr>`).join("");
  return `<div class="cluster">
      <label class="field slim">เกณฑ์เฝ้าระวังต่ำกว่า <input data-action="risk-below" type="number" min="0" max="100" value="${ui.riskBelow}"> %</label>
      <span class="badge ok">ถึงเกณฑ์ ${passed}</span><span class="badge danger">ต่ำกว่าเกณฑ์ ${failed}</span>
      <button type="button" class="btn primary" data-action="export-xls" data-subject="${subject.id}" data-room="">ชีต</button>
      <button type="button" class="btn primary" data-action="export-doc" data-subject="${subject.id}" data-room="">Word</button>
      <button type="button" class="btn ghost" data-action="print-report" data-subject="${subject.id}" data-room="">PDF</button>
    </div>
    <section class="stat-grid">
      ${stat("ค่าเฉลี่ย", spread ? `${spread.mean}%` : "—")}
      ${stat("ค่ากลาง", spread ? `${spread.median}%` : "—")}
      ${stat("ช่วงคะแนน", spread ? `${spread.min}–${spread.max}` : "—")}
      ${stat("ส่งตรงเวลา", portrait.onTimeRate == null ? "—" : `${portrait.onTimeRate}%`)}
      ${stat("ส่งช้า", portrait.late)}
      ${stat("ยังไม่ส่งหรือขาด", portrait.gap)}
    </section>
    <article class="card">
      <h3>แผนจัดการชั้นเรียน</h3>
      <p class="hint">${esc(portrait.skew)} กลุ่มนี้ใช้เกณฑ์ความเชี่ยวชาญเพื่อช่วยเหลือต่างกัน ตามการประเมินเพื่อพัฒนา ไม่ได้จัดอันดับในห้อง</p>
      <p>${focus ? `ทั้งห้องทำหมวด ${esc(focus.name)} ได้ต่ำสุด เฉลี่ย ${esc(focus.rate)}% ควรวางกิจกรรมซ่อมเสริมหมวดนี้ก่อนการประเมินครั้งถัดไป` : "ยังไม่มีหมวดที่ประเมินแล้ว"}</p>
      <div class="band-grid">${groups}</div>
    </article>
    <div class="grid-2">
      ${chartCard("เฉลี่ยแต่ละหมวด", barChart(cats))}
      ${chartCard("เปรียบเทียบห้อง", barChart(rooms))}
      ${chartCard("การกระจายคะแนน", barChart(buckets))}
      ${chartCard("แนวโน้มทั้งห้อง", lineChart(buildTrend(subject, enrollments)))}
    </div>
    <article class="card"><h3>รายชื่อที่ควรช่วยเหลือก่อน</h3>${watch.length ? watch.map((row) => `<p class="list-row"><span>${esc(row.name)} · ${esc(row.room)} · ${row.percent}%</span><span>${esc(planLine(row))}</span></p>`).join("") : `<p class="muted">ยังไม่มีนักเรียนในกลุ่มต้องช่วยเหลือ</p>`}</article>
    <div class="table-wrap"><table class="data"><thead><tr><th>เลขที่</th><th>ชื่อ</th><th>ห้อง</th><th>ร้อยละ</th><th>เกรด</th><th>ระดับ</th><th>หมวดที่ควรฝึก</th><th>ส่งตรงเวลา</th></tr></thead><tbody>${roster || `<tr><td colspan="8">ยังไม่มีนักเรียน</td></tr>`}</tbody></table></div>`;
}

function announceCard(post, { roomName = "", removable = false } = {}) {
  const level = ANNOUNCE_LEVELS.find((item) => item.id === post.level) || ANNOUNCE_LEVELS[0];
  return `<article class="card announce ${esc(level.id)}">
    <div class="cluster spread"><h3>${esc(post.title)}</h3><span class="badge ${level.badge}">${level.label}</span></div>
    <p>${esc(post.body)}</p>
    <p class="muted">${roomName ? `${esc(roomName)} · ` : ""}${fmtWhen(post.createdAt)}</p>
    ${removable ? `<button type="button" class="btn ghost small" data-action="delete-announcement" data-id="${post.id}">ลบ</button>` : ""}
  </article>`;
}

function announcementsTab(subject) {
  const rooms = classesOf(subject.id);
  const rank = { critical: 0, urgent: 1, normal: 2 };
  const posts = getDb().announcements
    .filter((item) => item.subjectId === subject.id)
    .sort((a, b) => (rank[a.level] ?? 2) - (rank[b.level] ?? 2) || b.createdAt.localeCompare(a.createdAt));
  const mail = getDb().messages.filter((item) => item.subjectId === subject.id && item.toId === subject.teacherId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const inbox = mail.length
    ? mail.map((item) => `<article class="card stack">
        <div class="cluster spread"><strong>${esc(userById(item.fromId)?.fullName || "นักเรียน")}</strong><time class="muted">${fmtWhen(item.createdAt)}</time></div>
        <p>${esc(item.body)}</p>
        ${item.reply ? `<p class="hint">ตอบแล้ว: ${esc(item.reply)}</p>` : `<form class="cluster" data-action="reply-student"><input type="hidden" name="id" value="${esc(item.id)}"><input name="reply" placeholder="ตอบนักเรียนคนนี้" required><button class="btn primary" type="submit">ส่งคำตอบ</button></form>`}
      </article>`).join("")
    : `<p class="muted">ยังไม่มีข้อความจากนักเรียน</p>`;
  const form = rooms.length
    ? `<form class="card stack" data-action="save-announcement">
      <input type="hidden" name="subjectId" value="${subject.id}">
      <h3>ประกาศของชั้นเรียน</h3>
      ${field("ห้อง", "classId", rooms[0].id, { kind: "select", required: true, options: rooms.map((room) => ({ value: room.id, label: room.name })) })}
      ${field("สถานะ", "level", "normal", { kind: "select", required: true, options: ANNOUNCE_LEVELS.map((level) => ({ value: level.id, label: level.label })) })}
      ${field("หัวข้อ", "title", "", { required: true })}
      ${field("รายละเอียด", "body", "", { kind: "textarea", required: true })}
      <p class="hint">ปกติเป็นสีเขียว เร่งด่วนเป็นสีเหลือง ด่วนที่สุดเป็นสีแดง นักเรียนทั้งห้องเห็นประกาศนี้</p>
      <button class="btn primary" type="submit">ประกาศให้นักเรียนทั้งห้อง</button>
    </form>`
    : `<div class="empty">เพิ่มห้องเรียนก่อน จึงจะประกาศให้ทั้งห้องได้</div>`;
  const list = posts.map((post) => announceCard(post, { roomName: rooms.find((room) => room.id === post.classId)?.name || "ทุกห้อง", removable: true })).join("");
  return `${form}
    <article class="card stack"><h3>ข้อความจากนักเรียน</h3>${inbox}</article>
    <div class="stack">${list || `<div class="empty">ยังไม่มีประกาศ</div>`}</div>`;
}

function scaleTab(subject) {
  const scales = scalesOf(subject.id);
  return `<form class="card stack" data-action="save-scale">
    <input type="hidden" name="subjectId" value="${subject.id}">
    <p class="muted">ช่วงคะแนนคิดจากร้อยละของส่วนที่ประเมินแล้ว ช่วงเริ่มต้นคือ 80–100 = 4</p>
    <div class="scale-table" id="scale-rows">
      ${scales.map((band) => scaleRow(band.min, band.max, band.label)).join("")}
    </div>
    <div class="cluster"><button type="button" class="btn ghost" data-action="add-scale-row">เพิ่มช่วงคะแนน</button><button class="btn primary" type="submit">บันทึกเกณฑ์</button></div>
  </form>`;
}

function scaleRow(min, max, label) {
  return `<div class="scale-row"><input name="min" type="number" step="0.01" value="${esc(min)}" aria-label="ต่ำสุด"><span>ถึง</span><input name="max" type="number" step="0.01" value="${esc(max)}" aria-label="สูงสุด"><span>=</span><input name="label" value="${esc(label)}" aria-label="เกรด"></div>`;
}

export function renderReports(user) {
  const subjects = subjectsOf(user);
  if (!subjects.length) return `<div class="empty">สร้างรายวิชาก่อนจึงจะส่งออกรายงานได้</div>`;
  const current = subjects.find((subject) => subject.id === ui.reportSubject) || subjects[0];
  ui.reportSubject = current.id;
  const rooms = classesOf(current.id);
  return `<div class="page-head"><div><h2>รายงาน</h2><p class="muted">ทุกไฟล์มีคะแนน สถิติชั้นเรียน และแผนพัฒนารายคน ช่องที่ยังไม่กรอกจะว่างไว้</p></div></div>
    <div class="card stack">
      <div class="form-grid">
        <label class="field"><span>รายวิชา</span><select data-action="report-subject">${subjects.map((subject) => `<option value="${subject.id}" ${subject.id === current.id ? "selected" : ""}>${esc(subject.name)}</option>`).join("")}</select></label>
        <label class="field"><span>ห้อง</span><select data-action="report-class"><option value="">ทุกห้อง</option>${rooms.map((room) => `<option value="${room.id}" ${ui.reportClass === room.id ? "selected" : ""}>${esc(room.name)}</option>`).join("")}</select></label>
        <label class="field"><span>ตารางคะแนน</span><select data-action="report-mode">
          <option value="items" ${ui.reportMode === "items" ? "selected" : ""}>ทุกชิ้นงาน</option>
          <option value="categories" ${ui.reportMode === "categories" ? "selected" : ""}>แยกตามหมวด</option>
          <option value="final" ${ui.reportMode === "final" ? "selected" : ""}>ผลรวมและเกรด</option>
        </select></label>
      </div>
      <div class="cluster">
        <button type="button" class="btn primary" data-action="export-xls">ชีต Excel</button>
        <button type="button" class="btn primary" data-action="export-doc">Word</button>
        <button type="button" class="btn ghost" data-action="print-report">PDF</button>
        <button type="button" class="btn ghost" data-action="export-csv">CSV</button>
      </div>
      <p class="hint">ไฟล์ชีตมี 3 แผ่น คือ คะแนน สถิติ และแผนพัฒนา ไฟล์ Word มีครบในเอกสารเดียว ส่วน PDF ให้เลือกบันทึกเป็น PDF ในหน้าต่างพิมพ์</p>
    </div>`;
}

export function renderAudit(user) {
  const mine = new Set(subjectsOf(user).map((subject) => subject.id));
  const rows = getDb().audit.filter((entry) => mine.has(entry.subjectId)).slice().reverse().slice(0, 200);
  if (!rows.length) return `<div class="page-head"><div><h2>ประวัติการแก้ไข</h2></div></div><div class="empty">ยังไม่มีการแก้ไขคะแนน</div>`;
  const body = rows.map((entry) => {
    const student = userById(getDb().enrollments.find((item) => item.id === entry.enrollmentId)?.studentId);
    const item = getDb().items.find((row) => row.id === entry.itemId);
    return `<tr><td>${fmtWhen(entry.createdAt)}</td><td>${esc(userById(entry.actorId)?.fullName || "")}</td><td>${esc(student?.fullName || "—")}</td><td>${esc(item?.name || entry.entity)}</td><td>${esc(String(entry.oldValue ?? "ว่าง"))} (${esc(statusText(entry.oldStatus))})</td><td>${esc(String(entry.newValue ?? "ว่าง"))} (${esc(statusText(entry.newStatus))})</td></tr>`;
  }).join("");
  return `<div class="page-head"><div><h2>ประวัติการแก้ไข</h2><p class="muted">บันทึกว่าใครแก้คะแนน เมื่อไร จากค่าใดเป็นค่าใด</p></div></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>เวลา</th><th>ผู้แก้</th><th>นักเรียน</th><th>รายการ</th><th>ค่าเดิม</th><th>ค่าใหม่</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function statusText(id) {
  return SCORE_STATUSES.find((status) => status.id === id)?.label || "—";
}

function reportRows(subject, classId, mode) {
  const rooms = classesOf(subject.id).filter((room) => !classId || room.id === classId);
  const cats = categoriesOf(subject.id);
  const leaves = leavesFor(subject.id);
  const header = ["เลขที่", "ชื่อ", "รหัสนักเรียน", "ห้อง"];
  if (mode === "items") leaves.forEach((item) => header.push(item.name));
  else if (mode === "categories") cats.forEach((category) => header.push(category.name));
  header.push("รวม", "ฐานที่ประเมินแล้ว", "ร้อยละ", "เกรด", "สถานะคะแนน");
  const rows = [[subject.name, subject.code, `${subject.year}/${subject.semester}`], header];
  rooms.forEach((room) => {
    enrollmentsOfClass(room.id).forEach((enrollment) => {
      const student = userById(enrollment.studentId);
      const summary = summarizeEnrollment(subject.id, enrollment.id);
      const row = [enrollment.seatNo, student?.fullName || "", student?.studentCode || "", room.name];
      if (mode === "items") {
        const views = new Map(summary.categories.flatMap((category) => category.items.map((item) => [item.id, item])));
        leaves.forEach((item) => {
          const view = views.get(item.id);
          if (!view || view.excused) row.push(view?.excused ? "ยกเว้น" : "");
          else row.push(view.entered ? view.raw : "");
        });
      } else if (mode === "categories") summary.categories.forEach((category) => row.push(category.currentMax ? category.current : ""));
      row.push(summary.currentMax ? summary.current : "", summary.currentMax || "", summary.percent ?? "", summary.grade ?? "", summary.temporary ? "ชั่วคราว" : summary.currentMax ? "ประเมินแล้วบางส่วนหรือครบ" : "ยังไม่มีคะแนน");
      rows.push(row);
    });
  });
  return rows;
}

function tableHtml(rows) {
  if (!rows?.length) return "";
  const [head, ...body] = rows;
  return `<table><thead><tr>${head.map((cell) => `<th>${esc(cell)}</th>`).join("")}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

function reportBundle(user) {
  const subject = ownedSubject(user, ui.reportSubject) || subjectsOf(user)[0];
  if (!subject) return null;
  const classId = ui.reportClass || "";
  const scoreRows = reportRows(subject, classId, ui.reportMode || "items");
  const portrait = portraitOf(subject, classId);
  const roomName = classId ? (classesOf(subject.id).find((room) => room.id === classId)?.name || "") : "ทุกห้อง";
  const focus = portrait.categoryMeans[0];
  const statRows = [
    ["ตัวชี้วัด", "ค่า", "การใช้วางแผน"],
    ["จำนวนที่มีคะแนน", portrait.spread?.n ?? 0, "นับเฉพาะคนที่ประเมินแล้ว"],
    ["ค่าเฉลี่ย", portrait.spread?.mean ?? "", "ดูภาพรวมห้อง"],
    ["ค่ากลาง", portrait.spread?.median ?? "", "กันค่าเฉลี่ยถูกดึงโดยคนที่ห่างจากกลุ่ม"],
    ["ต่ำสุด", portrait.spread?.min ?? "", "จุดที่ต้องดูแลรายคน"],
    ["สูงสุด", portrait.spread?.max ?? "", "ระดับที่ห้องทำได้ตอนนี้"],
    ["ส่งตรงเวลา", portrait.onTimeRate == null ? "" : `${portrait.onTimeRate}%`, "นิสัยการส่งงาน"],
    ["จำนวนครั้งที่ส่งช้า", portrait.late, "ช้าครั้งที่ 1 ถึง 3 และติดตามทวงถาม"],
    ["ยังไม่ส่งหรือขาด", portrait.gap, "ยังไม่มีผลงานให้ประเมิน"],
    ["หมวดที่ทั้งห้องต่ำสุด", focus?.name || "", focus ? `เฉลี่ย ${focus.rate}%` : ""],
    ["การอ่านภาพรวม", portrait.skew, ""],
  ];
  const planRows = [
    ["เลขที่", "ชื่อ", "ห้อง", "ร้อยละ", "เกรด", "ระดับ", "หมวดที่ควรฝึก", "ส่งตรงเวลา", "แนวทาง"],
    ...portrait.people.map((person) => [
      person.seat,
      person.name,
      person.room,
      person.percent ?? "",
      person.grade,
      person.band.label,
      person.weak ? `${person.weak.name} ${person.weak.rate}%` : "",
      person.habit.rate == null ? "" : `${person.habit.rate}%`,
      planLine(person),
    ]),
  ];
  const heading = `${subject.name} ${subject.code || ""} ${roomName}`.trim();
  const html = `<h1>${esc(heading)}</h1><p>${esc(getDb().settings.schoolName)} · ${fmtDate(new Date().toISOString())} · ${esc(roomName)}</p>
    <h2>คะแนน</h2>${tableHtml(scoreRows.slice(1))}
    <h2>สถิติสำหรับวางแผนชั้นเรียน</h2>${tableHtml(statRows)}
    <h2>แผนพัฒนารายคน</h2>${tableHtml(planRows)}
    <p>บันทึกเป็น PDF ได้จากหน้าต่างพิมพ์ โดยเลือกเครื่องพิมพ์เป็นบันทึกเป็น PDF</p>`;
  return { subject, scoreRows, statRows, planRows, html, heading };
}

function pinReport(button) {
  if (!button?.dataset?.subject) return;
  ui.reportSubject = button.dataset.subject;
  ui.reportClass = button.dataset.room || "";
}

function csvText(sections) {
  return `\uFEFF${sections.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n")}`;
}

function parseRaw(value) {
  const text = String(value ?? "").trim().replace(",", ".");
  if (!text) return null;
  const number = Number(text);
  return Number.isNaN(number) ? undefined : number;
}

function setSave(text) {
  ui.saveText = text;
  const node = document.getElementById("save-state");
  if (node) node.textContent = text;
}

function refreshRow(tr) {
  const summary = summarizeEnrollment(tr.dataset.subject, tr.dataset.enroll);
  tr.querySelector(".row-total").textContent = summary.total == null ? "—" : `${formatScore(summary.total)}/100${summary.temporary ? " *" : ""}`;
  tr.querySelector(".row-grade").textContent = summary.grade || "—";
}

export function markSaving() {
  setSave("กำลังบันทึก...");
}

export function commitScoreInput(input) {
  const user = currentUser();
  const cell = input.closest("td");
  if (!cell || !user) return false;
  const raw = parseRaw(input.value);
  const cap = Number(cell.dataset.max);
  const full = Number(cell.dataset.full || cap);
  if (raw === undefined || raw < 0 || raw > cap) {
    input.classList.add("invalid");
    const limit = cap < full ? `คะแนนเต็มสถานะนี้เหลือ ${formatScore(cap)} จาก ${formatScore(full)}` : `คะแนนต้องไม่เกิน ${formatScore(cap)} และต้องไม่ติดลบ`;
    toast(raw === undefined ? "ใส่ได้เฉพาะตัวเลข" : limit, "bad");
    input.value = cell.dataset.raw;
    setSave("บันทึกไม่สำเร็จ");
    return false;
  }
  input.classList.remove("invalid");
  const select = cell.querySelector(".status-select");
  let status = select.value;
  if (raw == null && (status === "scored" || status === "empty")) status = "empty";
  if (raw != null && status === "empty") status = "scored";
  select.value = status;
  saveScore(cell, raw, status, undefined, user);
  return true;
}

function saveScore(cell, raw, status, published, user) {
  let prev = null;
  const comment = cell.querySelector(".score-comment")?.value.trim();
  update((db) => {
    const result = upsertScore(db, {
      enrollmentId: cell.dataset.enroll,
      itemId: cell.dataset.item,
      subjectId: cell.dataset.subject,
      actorId: user.id,
      rawScore: raw,
      status,
      published,
      comment,
    });
    prev = result.changed ? result.prev : null;
  }, { silent: true });
  if (prev) ui.undo.push({ batch: [{ ...prev, enrollmentId: cell.dataset.enroll, itemId: cell.dataset.item, subjectId: cell.dataset.subject }] });
  cell.dataset.raw = raw == null ? "" : String(raw);
  cell.className = `sheet-cell status-${status}`;
  refreshRow(cell.parentElement);
  setSave("บันทึกแล้ว");
}

export function commitStatus(select) {
  const user = currentUser();
  const cell = select.closest("td");
  const input = cell.querySelector(".score-input");
  let raw = parseRaw(input.value);
  if (raw === undefined) {
    toast("แก้คะแนนให้ถูกต้องก่อนเปลี่ยนสถานะ", "bad");
    return;
  }
  const status = select.value;
  const full = Number(cell.dataset.full || cell.dataset.max);
  const cap = scoreCap(full, status, cell.dataset.work);
  cell.dataset.max = String(cap);
  const note = cell.querySelector(".cap-note");
  if (note) note.textContent = capText(full, cap);
  input.placeholder = `0–${formatScore(cap)}`;
  if (raw != null && raw > cap) {
    raw = cap;
    input.value = String(cap);
    toast(`สถานะนี้คะแนนเต็มเหลือ ${formatScore(cap)}`);
  }
  input.classList.remove("invalid");
  saveScore(cell, raw, status, undefined, user);
}

export function moveScore(input, rowDelta) {
  commitScoreInput(input);
  const row = input.closest("tr");
  const rows = [...row.parentElement.querySelectorAll("tr")];
  const nextRow = rows[rows.indexOf(row) + rowDelta];
  const index = [...row.querySelectorAll(".score-input")].indexOf(input);
  nextRow?.querySelectorAll(".score-input")[index]?.focus();
}

export function moveTab(input, backwards) {
  commitScoreInput(input);
  const row = input.closest("tr");
  const rows = [...row.parentElement.querySelectorAll("tr")];
  const inputs = [...row.querySelectorAll(".score-input")];
  let rowIndex = rows.indexOf(row);
  let column = inputs.indexOf(input) + (backwards ? -1 : 1);
  if (column >= inputs.length) {
    column = 0;
    rowIndex += 1;
  }
  if (column < 0) {
    rowIndex -= 1;
    column = inputs.length - 1;
  }
  rows[rowIndex]?.querySelectorAll(".score-input")[column]?.focus();
}

export function pasteScores(input, text) {
  const lines = text.replace(/\r/g, "").split("\n").filter((line) => line.length);
  if (!lines.length || (lines.length === 1 && !lines[0].includes("\t"))) return false;
  const matrix = lines.map((line) => line.split("\t"));
  const row = input.closest("tr");
  const rows = [...row.parentElement.querySelectorAll("tr")];
  const startRow = rows.indexOf(row);
  const startCol = [...row.querySelectorAll(".score-input")].indexOf(input);
  const user = currentUser();
  const batch = [];
  let rejected = 0;
  update((db) => {
    matrix.forEach((cols, rowOffset) => {
      const target = rows[startRow + rowOffset];
      if (!target) return;
      const cells = [...target.querySelectorAll("td[data-item]")];
      cols.forEach((value, colOffset) => {
        const cell = cells[startCol + colOffset];
        if (!cell) return;
        const raw = parseRaw(value);
        const max = Number(cell.dataset.full || cell.dataset.max);
        if (raw === undefined || raw < 0 || raw > max) {
          rejected += 1;
          return;
        }
        const status = raw == null ? "empty" : "scored";
        const result = upsertScore(db, {
          enrollmentId: cell.dataset.enroll,
          itemId: cell.dataset.item,
          subjectId: cell.dataset.subject,
          actorId: user.id,
          rawScore: raw,
          status,
        });
        if (result.changed) batch.push({ ...result.prev, enrollmentId: cell.dataset.enroll, itemId: cell.dataset.item, subjectId: cell.dataset.subject });
        const box = cell.querySelector(".score-input");
        box.value = raw ?? "";
        cell.dataset.raw = raw ?? "";
        cell.dataset.max = String(max);
        cell.querySelector(".status-select").value = status;
        const note = cell.querySelector(".cap-note");
        if (note) note.textContent = capText(max, max);
        cell.className = `sheet-cell status-${status}`;
      });
    });
  }, { silent: true });
  if (batch.length) ui.undo.push({ batch });
  new Set(rows.slice(startRow, startRow + matrix.length)).forEach((target) => target && refreshRow(target));
  setSave("บันทึกแล้ว");
  toast(rejected ? `วางคะแนนแล้ว มี ${rejected} ช่องที่ไม่ถูกต้อง` : "วางคะแนนและบันทึกแล้ว");
  return true;
}

export function undoScores() {
  const entry = ui.undo.pop();
  if (!entry) {
    toast("ไม่มีรายการให้ย้อนกลับ", "bad");
    return;
  }
  const user = currentUser();
  update((db) => {
    entry.batch.forEach((prev) => {
      upsertScore(db, { ...prev, actorId: user.id, rawScore: prev.rawScore, status: prev.status, published: prev.published });
    });
    entry.groups?.forEach((snap) => {
      const index = db.groups.findIndex((group) => group.id === snap.id);
      if (!snap.data) {
        if (index >= 0) db.groups.splice(index, 1);
      } else if (index >= 0) db.groups[index] = JSON.parse(JSON.stringify(snap.data));
      else db.groups.push(JSON.parse(JSON.stringify(snap.data)));
    });
  }, { silent: true });
  setSave("ย้อนกลับแล้ว");
  toast("ย้อนกลับการแก้ไขล่าสุดแล้ว");
  bus.render();
}

function itemForm(subjectId, item, extras = {}) {
  const cats = categoriesOf(subjectId);
  const parents = itemsOf(subjectId).filter((row) => row.id !== item?.id);
  return `<form class="stack" data-action="save-item">
    <input type="hidden" name="subjectId" value="${subjectId}">
    <input type="hidden" name="id" value="${item?.id || ""}">
    ${field("ชื่อชิ้นงาน", "name", item?.name || "", { required: true })}
    ${field("รายละเอียดงาน", "description", item?.description || "", { kind: "textarea" })}
    ${field("หมวดคะแนน", "categoryId", extras.categoryId || item?.categoryId || cats[0]?.id || "", { kind: "select", options: cats.map((category) => ({ value: category.id, label: category.name })) })}
    ${field("อยู่ภายใต้รายการ", "parentId", extras.parentId || item?.parentId || "", { kind: "select", options: [{ value: "", label: "อยู่ในหมวดโดยตรง" }, ...parents.map((parent) => ({ value: parent.id, label: parent.name }))] })}
    ${field("คะแนนเต็ม", "maxScore", item?.maxScore ?? 10, { type: "number", min: 0, step: "0.5", required: true })}
    ${field("วันที่มอบหมาย", "assignedAt", (item?.assignedAt || "").slice(0, 10), { type: "date" })}
    ${field("วันกำหนดส่ง", "dueAt", (item?.dueAt || "").slice(0, 10), { type: "date" })}
    ${field("รูปแบบงาน", "workType", item?.workType || "individual", { kind: "select", options: [{ value: "individual", label: "เดี่ยว" }, { value: "group", label: "กลุ่ม" }, { value: "exam", label: "สอบ" }] })}
    ${field("สถานะงาน", "workStatus", item?.workStatus || "open", { kind: "select", options: [{ value: "open", label: "เปิดมอบหมาย" }, { value: "closed", label: "ปิดรับงาน" }] })}
    ${field("ลิงก์ประกอบ", "resourceUrl", item?.resourceUrl || "", { placeholder: "https://" })}
    ${field("หมายเหตุ", "note", item?.note || "", { kind: "textarea" })}
    <div class="row-end"><button class="btn primary" type="submit">บันทึกงาน</button></div>
  </form>`;
}

async function createStudent(data) {
  const studentCode = data.studentCode?.trim() || "";
  const email = (studentEmail(studentCode) || `${uid("s")}@banphai.ac.th`).trim().toLowerCase();
  const existing = getDb().users.find((user) => user.email === email || (studentCode && user.studentCode === studentCode));
  if (existing) return existing.role === "student" ? existing : null;
  const secret = await hashPassword("Student@1234");
  const user = {
    id: uid("usr"),
    role: "student",
    username: (studentCode || email.split("@")[0]).toLowerCase(),
    email,
    fullName: data.fullName.trim(),
    avatar: "",
    status: "active",
    studentCode,
    gradeLevel: data.gradeLevel?.trim() || "",
    school: "",
    createdAt: new Date().toISOString(),
    ...secret,
  };
  let unique = user.username;
  let n = 1;
  while (getDb().users.some((item) => item.username.toLowerCase() === unique)) unique = `${user.username}${n++}`;
  user.username = unique;
  return user;
}

export const teacherActions = {
  "open-subject"() {
    const user = currentUser();
    const choices = subjectsOf(user).map((subject) => ({ value: subject.id, label: `${subject.name} (${subject.year}/${subject.semester})` }));
    openModal("สร้างรายวิชา", subjectForm(user, choices), { wide: true });
  },
  "create-subject"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    if (!data.name.trim() || !data.code.trim()) return toast("กรอกชื่อวิชาและรหัสวิชา", "bad");
    let id = "";
    update((db) => {
      id = uid("sub");
      db.subjects.push({
        id,
        teacherId: user.id,
        name: data.name.trim(),
        code: data.code.trim(),
        teacherName: data.teacherName.trim() || user.fullName,
        gradeLevel: data.gradeLevel.trim(),
        year: Number(data.year),
        semester: Number(data.semester),
        credits: Number(data.credits || 0),
        maxScore: Number(data.maxScore || 100),
        description: data.description.trim(),
        learning: blankLearning(),
        isActive: true,
        createdAt: new Date().toISOString(),
      });
      const source = db.subjects.find((subject) => subject.id === data.copyFrom && subject.teacherId === user.id);
      seedSubjectParts(db, id, source || null);
      if (data.room.trim()) addClass(db, id, data.room.trim(), data.room.trim());
      writeAudit(db, { actorId: user.id, subjectId: id, entity: "subject", entityId: id, field: "create", oldValue: "", newValue: data.name.trim() });
    });
    closeModal();
    toast("สร้างรายวิชาแล้ว");
    bus.go(`#/t/subjects/${id}/categories`);
  },
  "save-subject"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    if (!ownedSubject(user, data.id)) return;
    update((db) => {
      const subject = db.subjects.find((item) => item.id === data.id);
      Object.assign(subject, {
        name: data.name.trim(),
        code: data.code.trim(),
        teacherName: data.teacherName.trim(),
        gradeLevel: data.gradeLevel.trim(),
        year: Number(data.year),
        semester: Number(data.semester),
        credits: Number(data.credits),
        maxScore: Number(data.maxScore),
        description: data.description.trim(),
      });
    });
    toast("บันทึกรายวิชาแล้ว");
    bus.render();
  },
  "toggle-subject"(button) {
    const user = currentUser();
    const subject = ownedSubject(user, button.dataset.id);
    if (!subject) return;
    update((db) => { db.subjects.find((item) => item.id === subject.id).isActive = !subject.isActive; });
    toast(subject.isActive ? "ปิดรายวิชาแล้ว" : "เปิดรายวิชาแล้ว");
    bus.render();
  },
  "open-copy"(button) {
    const now = term();
    openModal("คัดลอกโครงสร้างรายวิชา", `<form class="stack" data-action="copy-subject">
      <input type="hidden" name="id" value="${esc(button.dataset.id)}">
      ${field("ชื่อรายวิชาใหม่", "name", "")}
      ${field("ปีการศึกษา", "year", now.year, { type: "number", required: true })}
      ${field("ภาคเรียน", "semester", now.semester === 1 ? 2 : 1, { type: "number", required: true })}
      <p class="hint">คัดลอกหมวด งาน และเกณฑ์ โดยไม่คัดลอกนักเรียนหรือคะแนน และออกรหัสห้องใหม่</p>
      <button class="btn primary" type="submit">คัดลอก</button>
    </form>`);
  },
  "copy-subject"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    const source = ownedSubject(user, data.id);
    if (!source) return;
    let id = "";
    update((db) => {
      id = uid("sub");
      const learning = source.learning ? JSON.parse(JSON.stringify(source.learning)) : blankLearning();
      db.subjects.push({ ...source, id, learning, name: data.name.trim() || `${source.name} (สำเนา)`, year: Number(data.year), semester: Number(data.semester), createdAt: new Date().toISOString(), isActive: true });
      seedSubjectParts(db, id, source);
      classesOf(source.id).forEach((room) => addClass(db, id, room.name, room.room));
    });
    closeModal();
    toast("คัดลอกรายวิชาแล้ว");
    bus.go(`#/t/subjects/${id}/overview`);
  },
  async "delete-subject"(button) {
    const user = currentUser();
    const subject = ownedSubject(user, button.dataset.id);
    if (!subject || !(await ask(`ลบรายวิชา ${subject.name} พร้อมห้อง งาน และคะแนนทั้งหมด?`))) return;
    update((db) => {
      const classIds = new Set(db.classes.filter((item) => item.subjectId === subject.id).map((item) => item.id));
      const enrollIds = new Set(db.enrollments.filter((item) => classIds.has(item.classId)).map((item) => item.id));
      const itemIds = new Set(db.items.filter((item) => item.subjectId === subject.id).map((item) => item.id));
      db.subjects = db.subjects.filter((item) => item.id !== subject.id);
      db.classes = db.classes.filter((item) => item.subjectId !== subject.id);
      db.enrollments = db.enrollments.filter((item) => !classIds.has(item.classId));
      db.categories = db.categories.filter((item) => item.subjectId !== subject.id);
      db.items = db.items.filter((item) => item.subjectId !== subject.id);
      db.scores = db.scores.filter((item) => !enrollIds.has(item.enrollmentId) && !itemIds.has(item.itemId));
      db.groups = db.groups.filter((item) => item.subjectId !== subject.id);
      db.announcements = db.announcements.filter((item) => item.subjectId !== subject.id);
      db.messages = db.messages.filter((item) => item.subjectId !== subject.id);
      db.scales = db.scales.filter((item) => item.subjectId !== subject.id);
      db.journals = db.journals.filter((item) => item.subjectId !== subject.id);
      db.checks = db.checks.filter((item) => item.subjectId !== subject.id);
    });
    toast("ลบรายวิชาแล้ว");
    bus.go("#/t/subjects");
  },
  "add-class"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    if (!ownedSubject(user, data.subjectId) || !data.name.trim()) return;
    update((db) => addClass(db, data.subjectId, data.name, data.room || data.name));
    toast("เพิ่มห้องแล้ว");
    bus.render();
  },
  async "delete-class"(button) {
    if (!(await ask("ลบห้องนี้ พร้อมนักเรียนในห้องและคะแนนของห้อง?"))) return;
    update((db) => {
      const enrollIds = new Set(db.enrollments.filter((item) => item.classId === button.dataset.id).map((item) => item.id));
      db.classes = db.classes.filter((item) => item.id !== button.dataset.id);
      db.enrollments = db.enrollments.filter((item) => item.classId !== button.dataset.id);
      db.scores = db.scores.filter((item) => !enrollIds.has(item.enrollmentId));
      db.groups = db.groups.filter((item) => item.classId !== button.dataset.id);
    });
    toast("ลบห้องแล้ว");
    bus.render();
  },
  async "copy-code"(button) {
    try {
      await navigator.clipboard.writeText(button.dataset.code);
      toast("คัดลอกรหัสห้องแล้ว");
    } catch {
      toast(`รหัสห้อง ${button.dataset.code}`);
    }
  },
  "regen-code"(button) {
    update((db) => {
      const room = db.classes.find((item) => item.id === button.dataset.id);
      const codes = new Set(db.classes.map((item) => item.classCode));
      codes.delete(room.classCode);
      room.classCode = makeClassCode(codes);
    });
    toast("สร้างรหัสห้องใหม่แล้ว");
    bus.render();
  },
  async "add-student"(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const room = getDb().classes.find((item) => item.id === data.classId);
    const subject = ownedSubject(currentUser(), room?.subjectId);
    if (!subject) return;
    let student = data.existingId ? userById(data.existingId) : null;
    let created = null;
    if (!student) {
      if (!data.fullName.trim()) return toast("เลือกนักเรียนเดิมหรือกรอกชื่อคนใหม่", "bad");
      student = await createStudent(data);
      if (!student) return toast("อีเมลนี้เป็นบัญชีครู ใช้เพิ่มนักเรียนไม่ได้", "bad");
      created = !getDb().users.some((user) => user.id === student.id);
    }
    if (enrollmentsOfSubject(subject.id).some((item) => item.studentId === student.id)) return toast("นักเรียนอยู่ในวิชานี้แล้ว", "bad");
    update((db) => {
      if (created) db.users.push(student);
      db.enrollments.push({ id: uid("en"), classId: room.id, studentId: student.id, seatNo: Number(data.seatNo) || nextSeat(db, room.id), status: "active", createdAt: new Date().toISOString() });
    });
    toast(created ? `เพิ่มนักเรียนแล้ว รหัสผ่านเริ่มต้น Student@1234 ชื่อผู้ใช้ ${student.username}` : "เพิ่มนักเรียนเข้าห้องแล้ว");
    bus.render();
  },
  async "remove-student"(button) {
    if (!(await ask("นำนักเรียนออกจากห้อง? คะแนนในห้องนี้จะถูกลบด้วย"))) return;
    update((db) => {
      db.enrollments = db.enrollments.filter((item) => item.id !== button.dataset.id);
      db.scores = db.scores.filter((item) => item.enrollmentId !== button.dataset.id);
      db.groups.forEach((group) => {
        group.memberIds = group.memberIds.filter((id) => id !== button.dataset.id);
        group.adjustments = (group.adjustments || []).filter((row) => row.enrollmentId !== button.dataset.id);
      });
      db.groups = db.groups.filter((group) => group.memberIds.length);
    });
    toast("นำนักเรียนออกแล้ว");
    bus.render();
  },
  "student-template"() {
    download("students-template.csv", "\uFEFFเลขที่,ชื่อ,รหัสนักเรียน,ระดับชั้น\n1,สมชาย ใจดี,69001,ม.4\n", "text/csv;charset=utf-8");
  },
  async "import-students"(input) {
    const file = input.files?.[0];
    input.value = "";
    const room = getDb().classes.find((item) => item.id === input.dataset.class);
    const subject = ownedSubject(currentUser(), room?.subjectId);
    if (!file || !subject) return;
    const table = parseCsv(await file.text());
    if (table.length < 2) return toast("ไฟล์ไม่มีข้อมูล", "bad");
    const keys = table[0].map((cell) => ({ เลขที่: "seat", seat: "seat", ชื่อ: "name", ชื่อนักเรียน: "name", name: "name", รหัสนักเรียน: "code", รหัส: "code", code: "code", อีเมล: "email", email: "email", ระดับชั้น: "level", level: "level" }[cell.trim().toLowerCase()] || cell.trim().toLowerCase()));
    const made = [];
    for (const cells of table.slice(1)) {
      const record = Object.fromEntries(keys.map((key, index) => [key, cells[index] || ""]));
      if (!record.name) continue;
      const student = await createStudent({ fullName: record.name, studentCode: record.code, email: record.email, gradeLevel: record.level });
      if (!student || enrollmentsOfSubject(subject.id).some((item) => item.studentId === student.id)) continue;
      const created = !getDb().users.some((user) => user.id === student.id);
      update((db) => {
        if (created) db.users.push(student);
        db.enrollments.push({ id: uid("en"), classId: room.id, studentId: student.id, seatNo: Number(record.seat) || nextSeat(db, room.id), status: "active", createdAt: new Date().toISOString() });
      });
      if (created) made.push(`${student.fullName} · ผู้ใช้ ${student.username} · รหัส Student@1234`);
    }
    openModal("ผลการนำเข้า", `<p>นำเข้าเสร็จแล้ว</p>${made.length ? `<p class="hint">บัญชีใหม่ใช้รหัสผ่าน Student@1234</p><ul>${made.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : `<p class="muted">ไม่มีบัญชีใหม่ นักเรียนเดิมถูกเข้าห้องถ้ายังไม่อยู่ในวิชา</p>`}<button type="button" class="btn primary" data-action="close-modal">ปิด</button>`);
    bus.render();
  },
  "open-category"(button) {
    const existing = getDb().categories.find((item) => item.id === button.dataset.id);
    openModal(existing ? "แก้ไขหมวดคะแนน" : "เพิ่มหมวดคะแนน", `<form class="stack" data-action="save-category">
      <input type="hidden" name="subjectId" value="${esc(button.dataset.subject || existing?.subjectId || "")}">
      <input type="hidden" name="id" value="${esc(existing?.id || "")}">
      ${field("ชื่อหมวด", "name", existing?.name || "", { required: true })}
      ${field("สัดส่วนคะแนน", "weight", existing?.weight ?? 10, { type: "number", min: 0, step: "0.5", required: true })}
      <button class="btn primary" type="submit">บันทึก</button>
    </form>`);
  },
  "save-category"(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    if (!ownedSubject(currentUser(), data.subjectId)) return;
    update((db) => {
      if (data.id) {
        const category = db.categories.find((item) => item.id === data.id);
        category.name = data.name.trim();
        category.weight = Number(data.weight);
      } else {
        const order = db.categories.filter((item) => item.subjectId === data.subjectId).length + 1;
        db.categories.push({ id: uid("cat"), subjectId: data.subjectId, name: data.name.trim(), weight: Number(data.weight), sortOrder: order });
      }
    });
    closeModal();
    toast("บันทึกหมวดแล้ว");
    bus.render();
  },
  "save-weight"(input) {
    update((db) => { db.categories.find((item) => item.id === input.dataset.id).weight = Number(input.value || 0); }, { silent: true });
    setSave("บันทึกสัดส่วนแล้ว");
    toast("บันทึกสัดส่วนแล้ว");
  },
  async "delete-category"(button) {
    if (!(await ask("ลบหมวดนี้ พร้อมงานย่อยและคะแนนในหมวด?"))) return;
    update((db) => {
      const itemIds = new Set(db.items.filter((item) => item.categoryId === button.dataset.id).map((item) => item.id));
      db.categories = db.categories.filter((item) => item.id !== button.dataset.id);
      db.items = db.items.filter((item) => item.categoryId !== button.dataset.id);
      db.scores = db.scores.filter((item) => !itemIds.has(item.itemId));
      db.groups = db.groups.filter((item) => !itemIds.has(item.itemId));
    });
    toast("ลบหมวดแล้ว");
    bus.render();
  },
  "open-item"(button) {
    const item = getDb().items.find((row) => row.id === button.dataset.id);
    const subjectId = button.dataset.subject || item?.subjectId;
    if (!ownedSubject(currentUser(), subjectId)) return;
    openModal(item ? "แก้ไขรายการงาน" : "เพิ่มรายการงาน", itemForm(subjectId, item, { categoryId: button.dataset.category, parentId: button.dataset.parent }), { wide: true });
  },
  "save-item"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    const subject = ownedSubject(user, data.subjectId);
    if (!subject || !data.name.trim()) return toast("กรอกชื่อชิ้นงาน", "bad");
    const parent = data.parentId ? getDb().items.find((item) => item.id === data.parentId) : null;
    if (parent && parent.categoryId !== data.categoryId) return toast("รายการหลักต้องอยู่ในหมวดเดียวกัน", "bad");
    update((db) => {
      const previous = db.items.find((item) => item.id === data.id);
      const oldDue = previous?.dueAt || "";
      const payload = {
        name: data.name.trim(),
        description: data.description.trim(),
        categoryId: data.categoryId,
        parentId: data.parentId || null,
        maxScore: Number(data.maxScore),
        assignedAt: data.assignedAt,
        dueAt: data.dueAt,
        workType: data.workType,
        workStatus: data.workStatus,
        resourceUrl: data.resourceUrl.trim(),
        note: data.note.trim(),
      };
      let itemId = data.id;
      if (previous) Object.assign(previous, payload);
      else {
        itemId = uid("item");
        const siblings = db.items.filter((item) => item.subjectId === subject.id && item.categoryId === data.categoryId && (item.parentId || null) === (data.parentId || null));
        db.items.push({ id: itemId, subjectId: subject.id, sortOrder: siblings.length + 1, ...payload });
        db.enrollments.filter((enrollment) => db.classes.some((room) => room.id === enrollment.classId && room.subjectId === subject.id)).forEach((enrollment) => {
          notify(db, enrollment.studentId, { type: "work", title: "มีงานใหม่", body: `${subject.name}: ${payload.name}`, subjectId: subject.id });
        });
      }
      if (previous && oldDue !== data.dueAt) {
        db.enrollments.filter((enrollment) => db.classes.some((room) => room.id === enrollment.classId && room.subjectId === subject.id)).forEach((enrollment) => {
          notify(db, enrollment.studentId, { type: "due", title: "กำหนดส่งเปลี่ยน", body: `${payload.name} ส่งภายใน ${data.dueAt || "ไม่กำหนด"}`, subjectId: subject.id });
        });
      }
    });
    closeModal();
    toast("บันทึกงานแล้ว");
    bus.render();
  },
  "copy-item"(button) {
    update((db) => {
      const item = db.items.find((row) => row.id === button.dataset.id);
      const siblings = db.items.filter((row) => row.categoryId === item.categoryId && (row.parentId || null) === (item.parentId || null));
      db.items.push({ ...item, id: uid("item"), name: `${item.name} (สำเนา)`, sortOrder: siblings.length + 1 });
    });
    toast("คัดลอกงานแล้ว");
    bus.render();
  },
  "move-item"(button) {
    update((db) => {
      const item = db.items.find((row) => row.id === button.dataset.id);
      const siblings = db.items.filter((row) => row.categoryId === item.categoryId && (row.parentId || null) === (item.parentId || null)).sort((a, b) => a.sortOrder - b.sortOrder);
      const index = siblings.findIndex((row) => row.id === item.id);
      const target = index + Number(button.dataset.dir);
      if (target < 0 || target >= siblings.length) return;
      const [moved] = siblings.splice(index, 1);
      siblings.splice(target, 0, moved);
      siblings.forEach((row, order) => { row.sortOrder = order + 1; });
    });
    bus.render();
  },
  "toggle-folder"(button) {
    ui.collapsed[button.dataset.id] = !ui.collapsed[button.dataset.id];
    bus.render();
  },
  async "delete-item"(button) {
    if (!(await ask("ลบรายการงานนี้และคะแนนที่เกี่ยวข้อง?"))) return;
    update((db) => {
      const ids = new Set([button.dataset.id]);
      let grew = true;
      while (grew) {
        grew = false;
        db.items.forEach((item) => { if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) { ids.add(item.id); grew = true; } });
      }
      db.items = db.items.filter((item) => !ids.has(item.id));
      db.scores = db.scores.filter((item) => !ids.has(item.itemId));
      db.groups = db.groups.filter((item) => !ids.has(item.itemId));
    });
    toast("ลบงานแล้ว");
    bus.render();
  },
  "score-status"(select) { commitStatus(select); },
  "sheet-class"(select) { ui.sheet.classId = select.value; bus.render(); },
  "sheet-item"(select) { ui.sheet.itemId = select.value; bus.render(); },
  "save-group"(form) { saveGroup(form); },
  "group-status"(select) {
    const form = select.closest("form");
    const full = Number(form.dataset.full);
    const cap = scoreCap(full, select.value);
    const note = form.querySelector(".cap-note");
    if (note) note.textContent = capText(full, cap);
    const score = form.querySelector("[name=rawScore]");
    if (score) {
      score.placeholder = `กรอกได้ไม่เกิน ${formatScore(cap)}`;
      const raw = parseRaw(score.value);
      if (raw != null && raw > cap) {
        score.value = String(cap);
        toast(`สถานะนี้กรอกได้ไม่เกิน ${formatScore(cap)}`);
      }
    }
  },
  "limit-member"(box) {
    const picker = box.closest(".member-picker");
    if (box.checked && picker.querySelectorAll('input[name="member"]:checked').length > 10) {
      box.checked = false;
      toast("เลือกได้ไม่เกิน 10 คน", "bad");
    }
    syncPickCount(picker);
  },
  "pick-member"(button) {
    const picker = button.closest(".member-picker");
    const box = button.closest(".member-row").querySelector('input[name="member"]');
    if (!box.checked && picker.querySelectorAll('input[name="member"]:checked').length >= 10) return toast("เลือกได้ไม่เกิน 10 คน", "bad");
    box.checked = !box.checked;
    syncPickCount(picker);
  },
  "reply-student"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    const text = data.reply.trim();
    if (text.length < 2) return toast("พิมพ์คำตอบก่อนส่ง", "bad");
    const message = getDb().messages.find((item) => item.id === data.id && item.toId === user.id);
    if (!message) return;
    update((db) => {
      const row = db.messages.find((item) => item.id === message.id);
      row.reply = text;
      notify(db, message.fromId, { type: "message", title: "ครูตอบข้อความแล้ว", body: text, subjectId: message.subjectId });
    });
    toast("ส่งคำตอบให้นักเรียนแล้ว");
    bus.render();
  },
  async "delete-group"(button) {
    if (!(await ask("ลบกลุ่มนี้และคะแนนของสมาชิกในงานนี้?"))) return;
    const user = currentUser();
    update((db) => {
      const group = db.groups.find((item) => item.id === button.dataset.id);
      if (!group) return;
      group.memberIds.forEach((enrollmentId) => {
        upsertScore(db, { enrollmentId, itemId: group.itemId, subjectId: group.subjectId, actorId: user.id, rawScore: null, status: "empty", reason: "", comment: "", groupId: "" });
      });
      db.groups = db.groups.filter((item) => item.id !== group.id);
    });
    toast("ลบกลุ่มแล้ว");
    bus.render();
  },
  "sheet-sort"(select) { ui.sheet.sort = select.value; bus.render(); },
  "sheet-filter"(select) { ui.sheet.filter = select.value; bus.render(); },
  "sheet-query"(input) { ui.sheet.q = input.value; },
  undo() { undoScores(); },
  "publish-column"(button) { publishScores(button.dataset.subject, button.dataset.item); },
  "publish-all"(button) { publishScores(button.dataset.subject, ""); },
  async "import-scores"(input) {
    const file = input.files?.[0];
    input.value = "";
    const subject = ownedSubject(currentUser(), input.dataset.subject);
    if (!file || !subject) return;
    const table = parseCsv(await file.text());
    if (table.length < 2) return toast("ไฟล์ไม่มีข้อมูล", "bad");
    const leaves = leavesFor(subject.id);
    const header = table[0];
    const user = currentUser();
    update((db) => {
      table.slice(1).forEach((cells) => {
        const seat = cells[0];
        const roomName = cells[3] || "";
        const enrollment = enrollmentsOfSubject(subject.id).find((item) => {
          const room = db.classes.find((row) => row.id === item.classId);
          return String(item.seatNo) === String(seat) && (!roomName || room?.name === roomName);
        });
        if (!enrollment) return;
        header.forEach((name, index) => {
          if (index < 4) return;
          const item = leaves.find((leaf) => leaf.name === name);
          const raw = parseRaw(cells[index]);
          if (!item || raw === undefined || raw < 0 || raw > Number(item.maxScore)) return;
          upsertScore(db, { enrollmentId: enrollment.id, itemId: item.id, subjectId: subject.id, actorId: user.id, rawScore: raw, status: raw == null ? "empty" : "scored" });
        });
      });
    });
    toast("นำเข้าคะแนนแล้ว");
    bus.render();
  },
  "save-announcement"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    const subject = ownedSubject(user, data.subjectId);
    if (!subject || !data.title.trim()) return toast("เลือกห้องและกรอกหัวข้อประกาศ", "bad");
    const room = getDb().classes.find((item) => item.id === data.classId && item.subjectId === subject.id);
    const level = ANNOUNCE_LEVELS.find((item) => item.id === data.level) || ANNOUNCE_LEVELS[0];
    if (!room) return toast("เลือกห้องและกรอกหัวข้อประกาศ", "bad");
    update((db) => {
      db.announcements.push({ id: uid("an"), subjectId: subject.id, classId: room.id, level: level.id, title: data.title.trim(), body: data.body.trim(), createdAt: new Date().toISOString(), authorId: user.id });
      db.enrollments.filter((enrollment) => enrollment.classId === room.id).forEach((enrollment) => {
        notify(db, enrollment.studentId, { type: "announce", title: `ประกาศ${level.label}`, body: `${room.name}: ${data.title.trim()}`, subjectId: subject.id });
      });
    });
    toast("ประกาศแล้ว");
    bus.render();
  },
  async "delete-announcement"(button) {
    if (!(await ask("ลบประกาศนี้?"))) return;
    update((db) => { db.announcements = db.announcements.filter((item) => item.id !== button.dataset.id); });
    bus.render();
  },
  "add-pathway"() {
    document.getElementById("pathway-rows")?.insertAdjacentHTML("beforeend", pathwayCard());
  },
  "remove-pathway"(button) {
    button.closest(".pathway")?.remove();
  },
  "save-learning"(form) {
    const data = new FormData(form);
    const subject = ownedSubject(currentUser(), data.get("subjectId"));
    if (!subject) return;
    const universities = data.getAll("university");
    const faculties = data.getAll("faculty");
    const majors = data.getAll("major");
    const whys = data.getAll("why");
    const learnHows = data.getAll("learnHow");
    const studyWhats = data.getAll("studyWhat");
    const improves = data.getAll("improve");
    const side = (phase) => Object.fromEntries(LEARNING_DOMAINS.map((domain) => [domain.id, String(data.get(`${phase}_${domain.id}`) || "").trim()]));
    const pathways = universities.map((university, index) => ({
      university: String(university || "").trim(),
      faculty: String(faculties[index] || "").trim(),
      major: String(majors[index] || "").trim(),
      why: String(whys[index] || "").trim(),
      learnHow: String(learnHows[index] || "").trim(),
      studyWhat: String(studyWhats[index] || "").trim(),
      improve: String(improves[index] || "").trim(),
    })).filter((path) => Object.values(path).some(Boolean));
    update((db) => {
      const row = db.subjects.find((item) => item.id === subject.id);
      row.learning = { importance: String(data.get("importance") || "").trim(), necessity: String(data.get("necessity") || "").trim(), before: side("before"), after: side("after"), pathways };
    });
    toast("บันทึกข้อมูลการเรียนรู้แล้ว");
    bus.render();
  },
  "add-scale-row"() {
    document.getElementById("scale-rows")?.insertAdjacentHTML("beforeend", scaleRow(0, 0, ""));
  },
  "save-scale"(form) {
    const data = new FormData(form);
    const subjectId = data.get("subjectId");
    if (!ownedSubject(currentUser(), subjectId)) return;
    const mins = data.getAll("min");
    const maxs = data.getAll("max");
    const labels = data.getAll("label");
    update((db) => {
      db.scales = db.scales.filter((item) => item.subjectId !== subjectId);
      labels.forEach((label, index) => {
        if (!String(label).trim()) return;
        db.scales.push({ id: uid("sc"), subjectId, min: Number(mins[index]), max: Number(maxs[index]), label: String(label).trim() });
      });
    });
    toast("บันทึกเกณฑ์เกรดแล้ว");
    bus.render();
  },
  "risk-below"(input) {
    ui.riskBelow = Number(input.value || 0);
    bus.render();
  },
  "report-subject"(select) { ui.reportSubject = select.value; ui.reportClass = ""; bus.render(); },
  "report-class"(select) { ui.reportClass = select.value; bus.render(); },
  "report-mode"(select) { ui.reportMode = select.value; },
  "export-csv"(button) {
    pinReport(button);
    const report = reportBundle(currentUser());
    if (!report) return;
    download(`${report.subject.code || "scores"}.csv`, csvText([["คะแนน"], ...report.scoreRows, [], ["สถิติ"], ...report.statRows, [], ["แผนพัฒนา"], ...report.planRows]), "text/csv;charset=utf-8");
  },
  "export-xls"(button) {
    pinReport(button);
    const report = reportBundle(currentUser());
    if (!report) return;
    download(`${report.subject.code || "scores"}.xls`, workbookXml([
      { name: "คะแนน", rows: report.scoreRows },
      { name: "สถิติ", rows: report.statRows },
      { name: "แผนพัฒนา", rows: report.planRows },
    ]), "application/vnd.ms-excel");
  },
  "export-doc"(button) {
    pinReport(button);
    const report = reportBundle(currentUser());
    if (!report) return;
    downloadWord(`${report.subject.code || "scores"}.doc`, report.heading, report.html);
  },
  "print-report"(button) {
    pinReport(button);
    const report = reportBundle(currentUser());
    if (!report) return;
    printHtml(report.heading, report.html);
  },
};

function saveGroup(form) {
  const data = new FormData(form);
  const user = currentUser();
  const subjectId = String(data.get("subjectId") || "");
  const classId = String(data.get("classId") || "");
  const itemId = String(data.get("itemId") || "");
  const subject = ownedSubject(user, subjectId);
  const item = getDb().items.find((row) => row.id === itemId && row.subjectId === subjectId);
  if (!subject || !item) return;
  const memberIds = data.getAll("member").map(String);
  if (!memberIds.length) return toast("เลือกสมาชิกอย่างน้อย 1 คน", "bad");
  if (memberIds.length > 10) return toast("สมาชิกในกลุ่มได้ไม่เกิน 10 คน", "bad");
  const groupId = String(data.get("groupId") || "") || uid("grp");
  const clash = getDb().groups.some((group) => group.itemId === itemId && group.classId === classId && group.id !== groupId && group.memberIds.some((id) => memberIds.includes(id)));
  if (clash) return toast("มีสมาชิกอยู่ในกลุ่มอื่นของงานนี้แล้ว", "bad");
  const max = Number(item.maxScore);
  let status = String(data.get("status") || "empty");
  const raw = parseRaw(data.get("rawScore"));
  if (raw != null && status === "empty") status = "scored";
  if (raw == null && (status === "scored" || status === "empty")) status = "empty";
  const cap = scoreCap(max, status);
  if (raw === undefined || raw < 0 || raw > cap) return toast(`สถานะนี้กรอกคะแนนกลุ่มได้ไม่เกิน ${formatScore(cap)} (${capText(max, cap)})`, "bad");
  const reason = String(data.get("reason") || "").trim();
  if (raw != null && raw < cap && !reason) return toast("พิมพ์สาเหตุที่ถูกหักคะแนนกลุ่ม", "bad");
  const adjustments = [];
  const notes = new Map();
  for (const enrollmentId of memberIds) {
    notes.set(enrollmentId, String(data.get(`note_${enrollmentId}`) || "").trim());
    const text = String(data.get(`adj_${enrollmentId}`) || "").trim();
    if (!text) continue;
    if (raw == null) return toast("กรอกคะแนนกลุ่มก่อนแก้ไขคะแนนรายคน", "bad");
    const score = parseRaw(text);
    const who = userById(getDb().enrollments.find((row) => row.id === enrollmentId)?.studentId)?.fullName || "สมาชิก";
    if (score === undefined || score < 0 || score > cap) return toast(`คะแนนของ ${who} ต้องไม่เกิน ${formatScore(cap)}`, "bad");
    if (score > raw) return toast(`คะแนนของ ${who} ต้องไม่เกินคะแนนกลุ่ม`, "bad");
    const why = String(data.get(`why_${enrollmentId}`) || "").trim();
    if (score < raw && !why) return toast(`พิมพ์สาเหตุที่หักคะแนนของ ${who}`, "bad");
    if (score !== raw) adjustments.push({ enrollmentId, rawScore: score, reason: why });
  }
  const prevGroup = getDb().groups.find((group) => group.id === groupId) || null;
  const prevSnapshot = prevGroup ? JSON.parse(JSON.stringify(prevGroup)) : null;
  const batch = [];
  update((db) => {
    const removed = (prevGroup?.memberIds || []).filter((id) => !memberIds.includes(id));
    removed.forEach((enrollmentId) => {
      const result = upsertScore(db, { enrollmentId, itemId, subjectId, actorId: user.id, rawScore: null, status: "empty", reason: "", comment: "", groupId: "" });
      if (result.changed) batch.push({ ...result.prev, enrollmentId, itemId, subjectId });
    });
    let row = db.groups.find((group) => group.id === groupId);
    if (!row) {
      row = { id: groupId };
      db.groups.push(row);
    }
    Object.assign(row, { subjectId, classId, itemId, memberIds, rawScore: raw, status, reason, comment: String(data.get("groupComment") || "").trim(), adjustments, updatedAt: new Date().toISOString() });
    memberIds.forEach((enrollmentId) => {
      const adj = adjustments.find((entry) => entry.enrollmentId === enrollmentId);
      const result = upsertScore(db, {
        enrollmentId,
        itemId,
        subjectId,
        actorId: user.id,
        rawScore: adj ? adj.rawScore : raw,
        status,
        reason: adj?.reason || reason,
        comment: notes.get(enrollmentId) || "",
        groupId,
      });
      if (result.changed) batch.push({ ...result.prev, enrollmentId, itemId, subjectId });
    });
  }, { silent: true });
  if (batch.length || prevSnapshot || !prevGroup) ui.undo.push({ batch, groups: [{ id: groupId, data: prevSnapshot }] });
  toast("บันทึกกลุ่มแล้ว");
  bus.render();
}

function publishScores(subjectId, itemId) {
  const user = currentUser();
  const subject = ownedSubject(user, subjectId);
  if (!subject) return;
  let count = 0;
  update((db) => {
    const items = itemId ? db.items.filter((item) => item.id === itemId) : leavesFor(subjectId);
    db.enrollments.filter((enrollment) => db.classes.some((room) => room.id === enrollment.classId && room.subjectId === subjectId)).forEach((enrollment) => {
      items.forEach((item) => {
        const existing = db.scores.find((score) => score.enrollmentId === enrollment.id && score.itemId === item.id);
        if (!existing || existing.published || (existing.rawScore == null && existing.status === "empty")) return;
        upsertScore(db, { enrollmentId: enrollment.id, itemId: item.id, subjectId, actorId: user.id, published: true });
        notify(db, enrollment.studentId, { type: "score", title: "ครูประกาศคะแนนแล้ว", body: `${subject.name}: ${item.name}`, subjectId });
        count += 1;
      });
    });
  });
  toast(count ? `ประกาศ ${count} ช่องแล้ว` : "ไม่มีคะแนนใหม่ให้ประกาศ");
  bus.render();
}

ui.reportMode = ui.reportMode || "items";
ui.reportSubject = ui.reportSubject || "";
ui.reportClass = ui.reportClass || "";
