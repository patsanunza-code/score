import { bus } from "./bus.js";
import { categoryRates, formatScore, habitFromItems, leavesOf, masteryBand, pointsForTarget, round2, summarizeStudent } from "./calc.js";
import { barChart, daysLeft, download, downloadWord, esc, field, fmtDate, fmtWhen, lineChart, printHtml, toast, workbookXml } from "./dom.js";
import {
  categoriesOf,
  classesOf,
  currentUser,
  enrollmentsOfSubject,
  getDb,
  itemsOf,
  nextSeat,
  notify,
  scalesOf,
  ANNOUNCE_LEVELS,
  CHECK_LEVELS,
  JOURNAL_FOCI,
  LEARNING_DOMAINS,
  SCORE_STATUSES,
  ui,
  uid,
  update,
  userById,
} from "./store.js";

function mine(user) {
  const db = getDb();
  return db.enrollments
    .filter((enrollment) => enrollment.studentId === user.id)
    .map((enrollment) => {
      const room = db.classes.find((item) => item.id === enrollment.classId);
      const subject = room ? db.subjects.find((item) => item.id === room.subjectId) : null;
      return { enrollment, room, subject };
    })
    .filter((entry) => entry.subject);
}

function summaryFor(entry, publishedOnly = true) {
  return summarizeStudent(
    categoriesOf(entry.subject.id),
    itemsOf(entry.subject.id),
    getDb().scores,
    entry.enrollment.id,
    scalesOf(entry.subject.id),
    { publishedOnly }
  );
}

export function renderStudentHome(user) {
  const rows = mine(user);
  const summaries = rows.map((entry) => ({ entry, summary: summaryFor(entry) }));
  const graded = summaries.map((item) => item.summary.percent).filter((value) => value != null);
  const average = graded.length ? Math.round((graded.reduce((sum, value) => sum + value, 0) / graded.length) * 100) / 100 : null;
  const cards = summaries.length
    ? `<div class="card-grid">${summaries.map(({ entry, summary }) => `<a class="subject-card" href="#/s/subjects/${entry.subject.id}">
        <div class="cluster spread"><strong>${esc(entry.subject.name)}</strong><span class="badge ${entry.subject.isActive ? "ok" : "muted"}">${entry.subject.isActive ? "เปิดอยู่" : "ปิดรายวิชา"}</span></div>
        <p class="muted">${esc(entry.subject.code)} · ${esc(entry.room.name)}</p>
        <p class="score-line">${summary.total == null ? "ยังไม่มีคะแนน" : `${formatScore(summary.total)}/100`} ${summary.temporary ? '<span class="badge warn">ชั่วคราว</span>' : ""}</p>
        <p>เกรดปัจจุบัน <strong>${esc(summary.grade || "—")}</strong></p>
      </a>`).join("")}</div>`
    : `<div class="empty">ยังไม่ได้เข้ารายวิชา <a href="#/s/join">ใช้รหัสห้องเรียน</a></div>`;
  const tasks = upcoming(user).slice(0, 5);
  const news = classAnnouncements(rows).slice(0, 3);
  return `<div class="page-head"><div><h2>ภาพรวมของฉัน</h2><p class="muted">${esc(user.fullName)} · รหัส ${esc(user.studentCode || "—")}</p></div></div>
    <section class="stat-grid">
      ${stat("รายวิชา", rows.length)}
      ${stat("คะแนนเฉลี่ย", average == null ? "—" : `${average}%`)}
      ${stat("งานที่ยังไม่ส่ง", tasks.filter((task) => task.pending).length)}
      ${stat("ใกล้ถึงกำหนด", tasks.filter((task) => task.left != null && task.left >= 0 && task.left <= 7).length)}
    </section>
    <div class="grid-2">
      <section><h3>รายวิชา</h3>${cards}</section>
      <section class="stack">
        <article class="card"><h3>งานที่ต้องติดตาม</h3>${tasks.length ? tasks.map(taskLine).join("") : `<p class="muted">ไม่มีงานค้าง</p>`}</article>
        <article class="card"><h3>ประกาศของชั้นเรียน</h3>${news.length ? news.map((item) => announceCard(item.post, item.roomName)).join("") : `<p class="muted">ยังไม่มีประกาศ</p>`}</article>
      </section>
    </div>`;
}

function stat(label, value) {
  return `<article class="stat"><span>${label}</span><strong>${esc(value)}</strong></article>`;
}

function upcoming(user) {
  const tasks = [];
  mine(user).forEach((entry) => {
    const summary = summaryFor(entry);
    summary.categories.forEach((category) => {
      category.items.forEach((item) => {
        const source = itemsOf(entry.subject.id).find((row) => row.id === item.id);
        tasks.push({
          subject: entry.subject.name,
          subjectId: entry.subject.id,
          name: item.name,
          dueAt: source?.dueAt || "",
          left: daysLeft(source?.dueAt),
          pending: item.pending && !["submitted", "late", "late1", "late2", "late3", "follow"].includes(item.status),
          status: item.published || ["submitted", "missing", "late", "late1", "late2", "late3", "follow", "excused"].includes(item.status) ? item.status : "empty",
        });
      });
    });
  });
  return tasks.sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt)));
}

function taskLine(task) {
  const due = task.left == null ? "ไม่กำหนดส่ง" : task.left < 0 ? `เลยกำหนด ${Math.abs(task.left)} วัน` : task.left === 0 ? "กำหนดส่งวันนี้" : `อีก ${task.left} วัน`;
  return `<a class="list-row" href="#/s/subjects/${task.subjectId}"><span>${esc(task.subject)} · ${esc(task.name)}</span><span class="${task.left < 0 ? "danger-text" : "muted"}">${due}</span></a>`;
}

export function renderJoin() {
  return `<div class="page-head"><div><h2>เข้าร่วมรายวิชา</h2><p class="muted">นำรหัสห้องเรียนที่ครูสร้างให้มากรอกที่นี่</p></div></div>
    <form class="card stack narrow" data-action="join-class">
      ${field("รหัสห้องเรียน", "code", "", { required: true, placeholder: "เช่น AB23CD" })}
      <button class="btn primary" type="submit">เข้าร่วม</button>
    </form>`;
}

export function renderStudentSubject(user, subjectId) {
  const entry = mine(user).find((item) => item.subject.id === subjectId);
  if (!entry) return `<div class="empty">ไม่พบรายวิชานี้ในบัญชีของคุณ</div>`;
  const summary = summaryFor(entry);
  const blocks = summary.categories.map((category) => {
    const items = category.items.length
      ? category.items.map((item) => {
          let value = "ยังไม่มีคะแนน";
          if (item.excused) value = "ยกเว้นการประเมิน";
          else if (item.entered) {
            const label = item.status && !["scored", "empty"].includes(item.status) ? ` · ${statusLabel(item.status)}` : "";
            value = `${formatScore(item.raw)}/${formatScore(item.maxScore)}${label}`;
          }
          const notes = [];
          if (item.entered && item.reason) notes.push(`สาเหตุที่ถูกหัก: ${esc(item.reason)}`);
          const shared = getDb().groups.find((group) => group.itemId === item.id && group.memberIds.includes(entry.enrollment.id))?.comment;
          if (shared) notes.push(`คอมเมนต์งานกลุ่ม: ${esc(shared)}`);
          if (item.entered && item.comment) notes.push(`ข้อเสนอแนะถึงคุณ: ${esc(item.comment)}`);
          const extra = notes.length ? `<br><small class="muted">${notes.join("<br>")}</small>` : "";
          return `<li><div class="cluster spread"><span>${esc(item.name)}${extra}</span><strong>${value}</strong></div>${journalForm(entry, item)}</li>`;
        }).join("")
      : `<li><span>ยังไม่มีรายการในหมวดนี้</span><strong>—</strong></li>`;
    const head = category.items.length && category.currentMax
      ? `${formatScore(category.current)}/${formatScore(category.currentMax)}`
      : "ยังไม่มีคะแนน";
    return `<article class="card">
      <header class="cluster spread"><h3>${esc(category.name)}</h3><strong>${head}</strong></header>
      ${category.temporary ? `<p class="hint">ยังไม่ประเมินอีก ${formatScore(category.remaining)} คะแนนจากสัดส่วน ${formatScore(category.weight)}</p>` : ""}
      <ul class="score-list">${items}</ul>
    </article>`;
  }).join("");
  const view = learnerView(user, entry);
  const teacher = userById(entry.subject.teacherId);
  const sent = getDb().messages.filter((item) => item.subjectId === entry.subject.id && item.fromId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const mail = sent.length
    ? sent.map((item) => `<p><span>${esc(item.body)}</span><br><small class="muted">${item.reply ? `ครูตอบ: ${esc(item.reply)}` : "รอครูตอบ"}</small></p>`).join("")
    : `<p class="muted">ยังไม่ได้ส่งข้อความ</p>`;
  return `<div class="page-head"><div><p class="eyebrow">${esc(entry.subject.code)} · ${esc(entry.room.name)} · ครู ${esc(teacher?.fullName || entry.subject.teacherName || "")}</p><h2>${esc(entry.subject.name)}</h2>
    <p class="score-line">คะแนนตามสัดส่วน <strong>${summary.total == null ? "ยังไม่มีคะแนน" : `${formatScore(summary.total)}/100`}</strong>
    ${summary.temporary ? '<span class="badge warn">คะแนนชั่วคราว</span>' : ""} · เกรด <strong>${esc(summary.grade || "—")}</strong></p>
    <p class="muted">คะแนนถูกรวมตามสัดส่วนหมวดให้เต็ม 100 · ข้อเสนอแนะรายคนแสดงเฉพาะคุณเมื่อประกาศคะแนนแล้ว · คอมเมนต์งานกลุ่มสมาชิกในกลุ่มเห็นร่วมกัน</p></div></div>
    <div class="stack">${learningStory(entry, view)}
      ${selfManageCard(view, entry)}
      ${foundationBlock(entry, "before", "ตรวจความรู้พื้นฐานก่อนเรียน", "สำรวจสี่ด้านนี้ก่อนลงมือเรียนเรื่องถัดไป แล้วเลือกระดับของตนเอง")}
      ${foundationBlock(entry, "after", "ตรวจสิ่งที่ควรรู้เมื่อเรียนแล้ว", "เมื่อเรียนเรื่องนั้นแล้ว ตรวจว่าความรู้ ทักษะ เจตคติ และการใช้ในชีวิตจริงอยู่ระดับใด")}
      ${classBoard(entry)}
      ${blocks}
      <form class="card stack" data-action="send-teacher">
        <input type="hidden" name="subjectId" value="${esc(entry.subject.id)}">
        <h3>ติดต่อครู</h3>
        ${field("ข้อความถึงครูผู้สอน", "body", "", { kind: "textarea", required: true })}
        <button class="btn primary" type="submit">ส่งข้อความ</button>
        ${mail}
      </form>
    </div>`;
}

export function renderAssignments(user) {
  const tasks = upcoming(user);
  if (!tasks.length) return `<div class="page-head"><div><h2>งานของฉัน</h2></div></div><div class="empty">ยังไม่มีงานในรายวิชาที่ลงทะเบียน</div>`;
  return `<div class="page-head"><div><h2>งานของฉัน</h2><p class="muted">สถานะมาจากสิ่งที่ครูบันทึกไว้ และแสดงเฉพาะคะแนนที่ประกาศแล้ว</p></div></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>วิชา</th><th>งาน</th><th>กำหนดส่ง</th><th>เหลือเวลา</th><th>สถานะ</th></tr></thead>
    <tbody>${tasks.map((task) => `<tr><td>${esc(task.subject)}</td><td>${esc(task.name)}</td><td>${fmtDate(task.dueAt)}</td><td>${task.left == null ? "—" : task.left < 0 ? `เลย ${Math.abs(task.left)} วัน` : `${task.left} วัน`}</td><td>${esc(statusLabel(task.status))}</td></tr>`).join("")}</tbody></table></div>`;
}

function classAnnouncements(entries) {
  const rank = { critical: 0, urgent: 1, normal: 2 };
  return getDb().announcements
    .map((post) => {
      const entry = entries.find((item) => item.subject.id === post.subjectId && (!post.classId || post.classId === item.room.id));
      return entry ? { post, roomName: entry.room.name } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (rank[a.post.level] ?? 2) - (rank[b.post.level] ?? 2) || b.post.createdAt.localeCompare(a.post.createdAt));
}

function announceCard(post, roomName) {
  const level = ANNOUNCE_LEVELS.find((item) => item.id === post.level) || ANNOUNCE_LEVELS[0];
  return `<article class="card announce ${esc(level.id)}">
    <div class="cluster spread"><strong>${esc(post.title)}</strong><span class="badge ${level.badge}">${level.label}</span></div>
    <p>${esc(post.body)}</p>
    <p class="muted">${esc(roomName)} · ${fmtWhen(post.createdAt)}</p>
  </article>`;
}

function classBoard(entry) {
  const posts = classAnnouncements([entry]);
  return `<section class="stack"><h3>ประกาศของชั้นเรียน</h3>${posts.length ? posts.map((item) => announceCard(item.post, item.roomName)).join("") : `<article class="card"><p class="muted">ยังไม่มีประกาศในห้องนี้</p></article>`}</section>`;
}

function statusLabel(id) {
  return SCORE_STATUSES.find((status) => status.id === id)?.label || "ยังไม่มีคะแนน";
}

function journalRecord(enrollmentId, itemId) {
  return getDb().journals.find((item) => item.enrollmentId === enrollmentId && item.itemId === itemId) || null;
}

function journalFilled(journal) {
  if (!journal?.parts) return false;
  return JOURNAL_FOCI.some((focus) => {
    const part = journal.parts[focus.id] || {};
    return part.aware || part.thought || part.event || part.feeling;
  });
}

function journalForm(entry, item) {
  const parts = journalRecord(entry.enrollment.id, item.id)?.parts || {};
  const blocks = JOURNAL_FOCI.map((focus) => {
    const part = parts[focus.id] || {};
    const extra = focus.id === "other" ? field("เรื่องอื่นคือ", "other_label", part.label || "", { placeholder: "เช่น เพื่อน ครอบครัว งาน" }) : "";
    return `<fieldset class="stack">
      <legend>${focus.label}</legend>
      ${extra}
      ${field("สิ่งที่ตระหนักรู้", `${focus.id}_aware`, part.aware || "", { kind: "textarea" })}
      ${field("สิ่งที่คิด", `${focus.id}_thought`, part.thought || "", { kind: "textarea" })}
      ${field("สิ่งที่เกิดขึ้น", `${focus.id}_event`, part.event || "", { kind: "textarea" })}
      ${field("ความรู้สึก", `${focus.id}_feeling`, part.feeling || "", { kind: "textarea" })}
    </fieldset>`;
  }).join("");
  return `<details class="journal" ${ui.openJournal === item.id ? "open" : ""}>
    <summary>อนุทินช่อง ${esc(item.name)}</summary>
    <form class="stack" data-action="save-journal">
      <input type="hidden" name="subjectId" value="${esc(entry.subject.id)}">
      <input type="hidden" name="itemId" value="${esc(item.id)}">
      <p class="hint">เขียนสิ่งที่เกิดกับตนเองในช่องคะแนนนี้ เพื่อดูว่าวิธีเรียนนี้ใช้ได้หรือควรเปลี่ยน</p>
      ${blocks}
      <button class="btn primary" type="submit">บันทึกอนุทิน</button>
    </form>
  </details>`;
}

function checkLevel(enrollmentId, subjectId, key) {
  return getDb().checks.find((item) => item.enrollmentId === enrollmentId && item.subjectId === subjectId && item.key === key)?.level || "unknown";
}

function foundationBlock(entry, phase, title, lead) {
  const bag = entry.subject.learning?.[phase] || {};
  const rows = LEARNING_DOMAINS.map((domain) => {
    const key = `${phase}.${domain.id}`;
    const level = checkLevel(entry.enrollment.id, entry.subject.id, key);
    const options = CHECK_LEVELS.map((choice) => `<option value="${choice.id}" ${choice.id === level ? "selected" : ""}>${choice.label}</option>`).join("");
    const text = bag[domain.id] ? `<p>${esc(bag[domain.id])}</p>` : `<p class="muted">ครูยังไม่ได้เขียนรายละเอียดด้านนี้ ใช้ช่องด้านล่างสำรวจตนเองก่อน แล้วถามครูได้</p>`;
    return `<article class="card stack"><h3>${domain.label}</h3>${text}
      <label class="field"><span>ระดับของฉันตอนนี้</span>
        <select data-action="save-check" data-subject="${esc(entry.subject.id)}" data-enrollment="${esc(entry.enrollment.id)}" data-key="${key}">${options}</select>
      </label></article>`;
  }).join("");
  return `<section class="stack"><h3>${title}</h3><p class="hint">${lead}</p><div class="card-grid">${rows}</div></section>`;
}

function pathwayRead(view) {
  if (view.summary.percent == null) return "ยังไม่มีคะแนนที่ประกาศ ใช้เส้นทางนี้เป็นทิศทางระหว่างรอผล";
  if (view.band.id === "advanced" || view.band.id === "proficient") return `เกรดช่วง ${view.summary.grade || view.band.label} สอดคล้องกับความพร้อมที่เส้นทางนี้ใช้ ตามที่วิชากำหนด`;
  if (view.band.id === "developing") return "ยังไปได้ หากฝึกตามแนวปรับปรุงของเส้นทางนี้ทีละข้อ";
  return "ช่วงนี้ต่ำกว่าจังหวะที่เส้นทางนี้ใช้ เริ่มจากแนวปรับปรุงข้อแรกก่อนเพิ่มปริมาณงาน";
}

function learningStory(entry, view) {
  const learning = entry.subject.learning || { importance: "", necessity: "", pathways: [] };
  const paths = learning.pathways.length
    ? learning.pathways.map((path) => `<article class="card stack">
        <h3>${esc([path.university, path.faculty, path.major].filter(Boolean).join(" · ") || "เส้นทางเรียนต่อ")}</h3>
        <p>${esc(pathwayRead(view))}</p>
        ${path.why ? `<p><strong>จำเป็นอย่างไร</strong> ${esc(path.why)}</p>` : ""}
        ${path.learnHow ? `<p><strong>เรียนรู้อย่างไร</strong> ${esc(path.learnHow)}</p>` : ""}
        ${path.studyWhat ? `<p><strong>เรียนอะไร</strong> ${esc(path.studyWhat)}</p>` : ""}
        ${path.improve ? `<p><strong>ปรับปรุงตนเองอย่างไร</strong> ${esc(path.improve)}</p>` : ""}
      </article>`).join("")
    : `<article class="card"><p class="muted">ครูยังไม่ได้ระบุคณะ สาขา และมหาวิทยาลัยที่วิชานี้เชื่อมอยู่ เมื่อระบุแล้ว แนวโน้มเกรดจะถูกอ่านคู่กับเส้นทางนั้น</p></article>`;
  return `<section class="stack">
    <h3>ความสำคัญของสิ่งที่กำลังเรียน</h3>
    <article class="card stack">
      <p><strong>ความสำคัญ</strong> ${esc(learning.importance || "ครูยังไม่ได้เขียนความสำคัญของวิชานี้")}</p>
      <p><strong>ความจำเป็น</strong> ${esc(learning.necessity || "ครูยังไม่ได้เขียนว่าทำไมต้องเรียนวิชานี้")}</p>
      <p class="hint">เกรดเป็นหลักฐานความพร้อมในวิชานี้ การคัดเลือกเข้ามหาวิทยาลัยใช้เกณฑ์ของแต่ละแห่งในปีนั้น ระบบจึงไม่ใส่คะแนนขั้นต่ำให้เอง</p>
    </article>
    <h3>แนวโน้มเกรดกับเส้นทางเรียนต่อ</h3>
    <p>${esc(view.growth)} · เกรดปัจจุบัน ${esc(view.summary.grade || "ยังไม่มี")}</p>
    ${paths}
  </section>`;
}

function selfManageCard(view, entry) {
  const leaves = view.summary.categories.flatMap((category) => category.items);
  const filled = leaves.filter((item) => journalFilled(journalRecord(entry.enrollment.id, item.id))).length;
  const goal = view.goal.empty
    ? "ยังไม่มีฐานคะแนนสำหรับตั้งแผน"
    : view.goal.already
      ? `ส่วนที่ประกาศแล้วถึงเกรด ${view.target.label} แล้ว คงจังหวะนี้ไว้`
      : view.goal.possible
        ? `ตั้งเป้าเกรด ${view.target.label} ต้องได้อีก ${formatScore(view.goal.need)} จาก ${formatScore(view.goal.remaining)} ที่ยังไม่ประเมิน`
        : `เป้าเกรด ${view.target.label} สูงกว่าคะแนนที่เหลือ คุยกับครูเพื่อปรับเป้าให้ทำได้จริง`;
  const watch = view.habit.rate == null
    ? "ยังไม่มีสถานะงานที่ประกาศแล้ว จึงยังไม่เห็นจังหวะการส่ง"
    : `ส่งตรงเวลา ${view.habit.rate}% · ส่งช้า ${view.habit.late} ครั้ง · ยังไม่ส่งหรือขาด ${view.habit.gap} ครั้ง`;
  const pace = view.habit.late || view.habit.gap ? "แบ่งงานส่งเป็นส่วนก่อนวันกำหนด" : "จังหวะการส่งใช้ได้ ให้คงวิธีนี้ไว้";
  return `<article class="card stack">
    <h3>การจัดการตนเอง</h3>
    <p class="hint">วางแผนก่อนทำ กำกับตนเองขณะทำ แล้วสะท้อนหลังเห็นผล ใช้ปรับวิธีเรียนของตนเอง</p>
    <p><strong>วางแผนก่อนทำ</strong> ${esc(goal)}</p>
    <p><strong>กำกับขณะทำ</strong> ${esc(watch)} ${esc(view.habit.rate == null ? "" : pace)}</p>
    <p><strong>สะท้อนหลังได้ผล</strong> เขียนอนุทินแล้ว ${filled} จาก ${leaves.length} ช่องคะแนน ${esc(view.growth)}</p>
  </article>`;
}

function learnerView(user, entry) {
  const summary = summaryFor(entry);
  const rates = categoryRates(summary.categories).filter((item) => item.rate != null).sort((a, b) => a.rate - b.rate);
  const weak = rates[0] || null;
  const strong = rates.length ? rates[rates.length - 1] : null;
  const items = summary.categories.flatMap((category) => category.items).filter((item) => item.entered || item.published);
  const habit = habitFromItems(items);
  const band = masteryBand(summary.percent);
  const leaves = categoriesOf(entry.subject.id).flatMap((category) => leavesOf(itemsOf(entry.subject.id), category.id));
  const points = leaves.map((leaf, index) => {
    const subset = leaves.slice(0, index + 1);
    const part = summarizeStudent(categoriesOf(entry.subject.id), subset, getDb().scores, entry.enrollment.id, scalesOf(entry.subject.id), { publishedOnly: true });
    return { label: leaf.name.slice(0, 10), value: part.percent || 0 };
  }).filter((point) => point.value);
  const delta = points.length >= 2 ? round2(points[points.length - 1].value - points[0].value) : null;
  const scales = scalesOf(entry.subject.id);
  const target = scales.find((item) => item.label === ui.goalGrade) || scales.find((item) => item.label === "3") || { min: 70, label: "3" };
  const goal = pointsForTarget(summary, Number(target.min));
  const steps = [band.hint];
  if (weak && (!strong || weak.id !== strong.id)) steps.push(`ฝึกหมวด${weak.name} ซึ่งอยู่ที่ ${weak.rate}% ของส่วนที่ประกาศแล้ว`);
  if (habit.rate != null && habit.rate < 80) steps.push(`ส่งให้ตรงเวลาให้มากขึ้น ตอนนี้ส่งตรงเวลา ${habit.rate}%`);
  else if (habit.late) steps.push("แบ่งงานส่งเป็นส่วนก่อนวันกำหนด เพราะมีงานที่ส่งช้า");
  if (!goal.empty && !goal.already) {
    steps.push(goal.possible
      ? `อีก ${formatScore(goal.need)} คะแนนจากส่วนที่ยังไม่ประเมิน จะถึงเกรด ${target.label}`
      : `คะแนนที่เหลือทั้งก้อนยังไม่ถึงเกรด ${target.label} ให้ปรึกษาครูเพื่อปรับเป้าหมาย`);
  }
  const growth = delta == null
    ? "ยังมีคะแนนไม่พอให้ดูแนวโน้ม"
    : delta >= 5
      ? `ช่วงหลังสูงกว่าช่วงแรก ${delta} จุด แสดงว่าการฝึกมีผล`
      : delta <= -5
        ? `ช่วงหลังต่ำกว่าช่วงแรก ${Math.abs(delta)} จุด เหมาะกับการทบทวนวิธีทำก่อนเพิ่มปริมาณงาน`
        : "แนวโน้มทรงตัว รักษาจังหวะเดิมแล้วเพิ่มความแม่นในหมวดที่ยังไม่ถึง";
  return { entry, summary, rates, weak, strong, habit, band, points, goal, target, scales, steps, growth };
}

function learnerRows(view, user) {
  const { entry, summary, habit, band, weak, strong, steps, growth, goal, target } = view;
  const scoreRows = [
    ["หมวด", "ได้", "ฐานที่ประเมินแล้ว", "ร้อยละ"],
    ...summary.categories.map((category) => [
      category.name,
      category.currentMax ? category.current : "",
      category.currentMax || "",
      category.currentMax ? round2((category.current / category.currentMax) * 100) : "",
    ]),
  ];
  const statRows = [
    ["หัวข้อ", "ค่า"],
    ["ชื่อ", user.fullName],
    ["รหัส", user.studentCode || ""],
    ["วิชา", entry.subject.name],
    ["ห้อง", entry.room.name],
    ["คะแนนตามสัดส่วน", summary.total == null ? "" : `${summary.total}/100`],
    ["ร้อยละส่วนที่ประกาศแล้ว", summary.percent ?? ""],
    ["เกรด", summary.grade || ""],
    ["ระดับ", band.label],
    ["จุดแข็ง", strong?.name || ""],
    ["หมวดที่ควรฝึก", weak ? `${weak.name} ${weak.rate}%` : ""],
    ["ส่งตรงเวลา", habit.rate == null ? "" : `${habit.rate}%`],
    ["ส่งช้า", habit.late],
    ["ยังไม่ส่งหรือขาด", habit.gap],
    ["แนวโน้ม", growth],
    ["เกรดเป้าหมาย", target.label],
    ["คะแนนที่ต้องได้อีก", goal.empty || goal.already ? "" : goal.need],
  ];
  const planRows = [["ลำดับ", "สิ่งที่จะทำ"], ...steps.map((step, index) => [index + 1, step])];
  const heading = `แผนพัฒนา ${user.fullName} · ${entry.subject.name}`;
  const html = `<h1>${esc(heading)}</h1><p>${esc(entry.room.name)} · ${fmtDate(new Date().toISOString())}</p>
    <h2>คะแนนที่ประกาศแล้ว</h2>${scoreTable(scoreRows)}
    <h2>ภาพพัฒนาการ</h2>${scoreTable(statRows)}
    <h2>แผนพัฒนาตนเอง</h2><ol>${steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
    <p>${esc(growth)}</p>
    ${selfManageCard(view, entry)}
    ${learningStory(entry, view)}`;
  return { scoreRows, statRows, planRows, html, heading, code: entry.subject.code || "plan" };
}

function scoreTable(rows) {
  const [head, ...body] = rows;
  return `<table><thead><tr>${head.map((cell) => `<th>${esc(cell)}</th>`).join("")}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

export function renderStudentAnalytics(user) {
  const rows = mine(user);
  if (!rows.length) return `<div class="empty">เข้ารายวิชาก่อนเพื่อดูพัฒนาการ</div>`;
  const entry = rows.find((item) => item.subject.id === ui.studentSubject) || rows[0];
  ui.studentSubject = entry.subject.id;
  const view = learnerView(user, entry);
  const bars = view.summary.categories.map((category) => {
    const rate = category.currentMax ? Math.round((category.current / category.currentMax) * 100) : 0;
    return { label: category.name, value: rate, valueLabel: category.currentMax ? `${rate}%` : "—" };
  });
  const progress = view.summary.currentMax + view.summary.remaining
    ? `${Math.round((view.summary.currentMax / (view.summary.currentMax + view.summary.remaining)) * 100)}%`
    : "—";
  const choices = rows.length > 1
    ? `<label class="field slim">วิชา <select data-action="focus-subject">${rows.map((item) => `<option value="${item.subject.id}" ${item.subject.id === entry.subject.id ? "selected" : ""}>${esc(item.subject.name)}</option>`).join("")}</select></label>`
    : "";
  return `<div class="page-head"><div><h2>พัฒนาการของฉัน</h2><p class="muted">ใช้คะแนนที่ครูประกาศแล้วใน ${esc(entry.subject.name)} เพื่อวางแผนฝึกตนเอง</p></div>
    <div class="cluster">
      <button type="button" class="btn primary" data-action="export-my-xls">ชีต</button>
      <button type="button" class="btn primary" data-action="export-my-doc">Word</button>
      <button type="button" class="btn ghost" data-action="export-my-pdf">PDF</button>
    </div></div>
    ${choices}
    <section class="stat-grid">
      ${stat("ระดับตอนนี้", view.band.label)}
      ${stat("จุดแข็ง", view.strong?.name || "—")}
      ${stat("ควรฝึก", view.weak && view.rates.length > 1 ? view.weak.name : "—")}
      ${stat("ส่งตรงเวลา", view.habit.rate == null ? "—" : `${view.habit.rate}%`)}
      ${stat("ความคืบหน้า", progress)}
      ${stat("เกรดปัจจุบัน", view.summary.grade || "—")}
    </section>
    <article class="card">
      <h3>แผนพัฒนาตนเอง</h3>
      <p class="hint">${esc(view.band.hint)} แผนนี้ดูจากเกณฑ์ความเชี่ยวชาญและนิสัยการส่งงานของตนเอง ไม่ได้เทียบอันดับในห้อง</p>
      <ol class="plan-steps">${view.steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
      <p class="hint"><a href="#/s/subjects/${entry.subject.id}">ตรวจความรู้พื้นฐานและเขียนอนุทินได้ในหน้ารายวิชา</a></p>
    </article>
    ${selfManageCard(view, entry)}
    ${learningStory(entry, view)}
    <div class="grid-2">
      <article class="card"><h3>เทียบแต่ละหมวด</h3>${barChart(bars)}</article>
      <article class="card"><h3>แนวโน้มคะแนน</h3>${lineChart(view.points)}
        <p>${esc(view.growth)}</p>
        <label class="inline">เกรดเป้าหมาย <select data-action="goal-grade">${view.scales.map((band) => `<option value="${esc(band.label)}" ${band.label === view.target.label ? "selected" : ""}>${esc(band.label)} ตั้งแต่ ${esc(band.min)}</option>`).join("")}</select></label>
        <p class="hint">${view.goal.empty ? "ยังไม่มีฐานคะแนนให้คำนวณ" : view.goal.already ? `คะแนนส่วนที่ประกาศแล้วถึงเกรด ${esc(view.target.label)} แล้ว` : view.goal.possible ? `ต้องได้อีก ${formatScore(view.goal.need)} คะแนน จากคะแนนที่ยังไม่ประเมิน ${formatScore(view.goal.remaining)} เพื่อไปเกรด ${esc(view.target.label)}` : `แม้ได้คะแนนส่วนที่เหลือเต็ม ก็ยังไม่ถึงเกรด ${esc(view.target.label)}`}</p>
      </article>
    </div>`;
}

function myExport() {
  const user = currentUser();
  const rows = mine(user);
  const entry = rows.find((item) => item.subject.id === ui.studentSubject) || rows[0];
  if (!entry) return null;
  return learnerRows(learnerView(user, entry), user);
}

export const studentActions = {
  "goal-grade"(select) {
    ui.goalGrade = select.value;
    bus.render();
  },
  "focus-subject"(select) {
    ui.studentSubject = select.value;
    bus.render();
  },
  "export-my-xls"() {
    const pack = myExport();
    if (!pack) return;
    download(`${pack.code}.xls`, workbookXml([
      { name: "คะแนน", rows: pack.scoreRows },
      { name: "พัฒนาการ", rows: pack.statRows },
      { name: "แผนตนเอง", rows: pack.planRows },
    ]), "application/vnd.ms-excel");
  },
  "export-my-doc"() {
    const pack = myExport();
    if (!pack) return;
    downloadWord(`${pack.code}.doc`, pack.heading, pack.html);
  },
  "export-my-pdf"() {
    const pack = myExport();
    if (!pack) return;
    printHtml(pack.heading, pack.html);
  },
  "save-check"(select) {
    const user = currentUser();
    const entry = mine(user).find((item) => item.subject.id === select.dataset.subject && item.enrollment.id === select.dataset.enrollment);
    const level = CHECK_LEVELS.some((item) => item.id === select.value) ? select.value : "unknown";
    if (!entry || !select.dataset.key) return;
    update((db) => {
      const found = db.checks.find((item) => item.enrollmentId === entry.enrollment.id && item.subjectId === entry.subject.id && item.key === select.dataset.key);
      if (found) found.level = level;
      else db.checks.push({ id: uid("ck"), enrollmentId: entry.enrollment.id, subjectId: entry.subject.id, key: select.dataset.key, level, updatedAt: new Date().toISOString() });
    }, { silent: true });
    toast("บันทึกการตรวจความรู้แล้ว");
  },
  "save-journal"(form) {
    const user = currentUser();
    const data = new FormData(form);
    const entry = mine(user).find((item) => item.subject.id === data.get("subjectId"));
    const itemId = String(data.get("itemId") || "");
    const item = itemsOf(entry?.subject.id || "").find((row) => row.id === itemId);
    if (!entry || !item) return toast("ไม่พบช่องคะแนนนี้", "bad");
    const parts = Object.fromEntries(JOURNAL_FOCI.map((focus) => [focus.id, {
      label: focus.id === "other" ? String(data.get("other_label") || "").trim() : "",
      aware: String(data.get(`${focus.id}_aware`) || "").trim(),
      thought: String(data.get(`${focus.id}_thought`) || "").trim(),
      event: String(data.get(`${focus.id}_event`) || "").trim(),
      feeling: String(data.get(`${focus.id}_feeling`) || "").trim(),
    }]));
    update((db) => {
      const found = db.journals.find((row) => row.enrollmentId === entry.enrollment.id && row.itemId === item.id);
      if (found) Object.assign(found, { parts, updatedAt: new Date().toISOString() });
      else db.journals.push({ id: uid("jn"), enrollmentId: entry.enrollment.id, subjectId: entry.subject.id, itemId: item.id, parts, updatedAt: new Date().toISOString() });
    });
    ui.openJournal = item.id;
    toast("บันทึกอนุทินแล้ว");
    bus.render();
  },
  "join-class"(form) {
    const user = currentUser();
    const code = String(new FormData(form).get("code") || "").trim().toUpperCase();
    const db = getDb();
    const room = db.classes.find((item) => item.classCode.toUpperCase() === code);
    if (!room) {
      toast("ไม่พบรหัสห้องเรียน", "bad");
      return;
    }
    const subject = db.subjects.find((item) => item.id === room.subjectId);
    if (!subject?.isActive) {
      toast("รายวิชานี้ปิดรับแล้ว", "bad");
      return;
    }
    const classIds = new Set(classesOf(subject.id).map((item) => item.id));
    if (db.enrollments.some((item) => item.studentId === user.id && classIds.has(item.classId))) {
      toast("คุณอยู่ในรายวิชานี้แล้ว", "bad");
      return;
    }
    update((database) => {
      database.enrollments.push({
        id: uid("en"),
        classId: room.id,
        studentId: user.id,
        seatNo: nextSeat(database, room.id),
        status: "active",
        createdAt: new Date().toISOString(),
      });
      notify(database, subject.teacherId, {
        type: "join",
        title: "มีนักเรียนเข้าร่วม",
        body: `${user.fullName} เข้าร่วม ${subject.name} ห้อง ${room.name}`,
        subjectId: subject.id,
      });
    });
    toast(`เข้าร่วม ${subject.name} แล้ว`);
    bus.go(`#/s/subjects/${subject.id}`);
  },
  "send-teacher"(form) {
    const user = currentUser();
    const data = Object.fromEntries(new FormData(form).entries());
    const text = data.body.trim();
    const subject = getDb().subjects.find((item) => item.id === data.subjectId);
    const entry = mine(user).find((item) => item.subject.id === subject?.id);
    if (!entry || text.length < 2) return toast("พิมพ์ข้อความถึงครูก่อนส่ง", "bad");
    update((db) => {
      db.messages.push({
        id: uid("msg"),
        subjectId: subject.id,
        fromId: user.id,
        toId: subject.teacherId,
        body: text,
        reply: "",
        createdAt: new Date().toISOString(),
      });
      notify(db, subject.teacherId, { type: "message", title: `ข้อความจาก ${user.fullName}`, body: text, subjectId: subject.id });
    });
    toast("ส่งข้อความถึงครูแล้ว");
    bus.render();
  },
};

export function teacherName(subject) {
  return userById(subject.teacherId)?.fullName || subject.teacherName;
}

export function rosterCount(subjectId) {
  return enrollmentsOfSubject(subjectId).length;
}
