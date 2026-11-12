export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

export function escBr(value) {
  return esc(value).replace(/\n/g, "<br>");
}

export function fmtDate(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
}

export function fmtWhen(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function daysLeft(iso) {
  if (!iso) return null;
  const due = new Date(iso);
  const now = new Date();
  if (Number.isNaN(due.getTime())) return null;
  due.setHours(0, 0, 0, 0);
  now.setHours(0, 0, 0, 0);
  return Math.round((due - now) / 86400000);
}

export function field(label, name, value = "", options = {}) {
  const required = options.required ? "required" : "";
  const step = options.step ? `step="${options.step}"` : "";
  const min = options.min != null ? `min="${options.min}"` : "";
  const placeholder = options.placeholder ? `placeholder="${esc(options.placeholder)}"` : "";
  if (options.kind === "textarea") {
    return `<label class="field"><span>${label}</span><textarea name="${name}" ${required}>${esc(value)}</textarea></label>`;
  }
  if (options.kind === "select") {
    const choices = (options.options || [])
      .map((choice) => `<option value="${esc(choice.value)}" ${String(choice.value) === String(value) ? "selected" : ""}>${esc(choice.label)}</option>`)
      .join("");
    return `<label class="field"><span>${label}</span><select name="${name}" ${required}>${choices}</select></label>`;
  }
  const readonly = options.readonly ? "readonly" : "";
  return `<label class="field"><span>${label}</span><input name="${name}" type="${options.type || "text"}" value="${esc(value)}" ${required} ${step} ${min} ${placeholder} ${readonly}></label>`;
}

export function toast(message, type = "ok") {
  const root = document.getElementById("toast-root");
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = message;
  root.appendChild(item);
  setTimeout(() => item.remove(), 2800);
}

export function openModal(title, body, { wide = false } = {}) {
  document.getElementById("modal-root").innerHTML = `
    <div class="modal-back">
      <div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
        <header class="modal-head">
          <h3>${esc(title)}</h3>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="ปิด">${icon("x")}</button>
        </header>
        <div class="modal-body">${body}</div>
      </div>
    </div>`;
}

export function closeModal() {
  document.getElementById("modal-root").innerHTML = "";
}

let pendingConfirm = null;

export function ask(message) {
  return new Promise((resolve) => {
    pendingConfirm = resolve;
    openModal(
      "ยืนยันการทำรายการ",
      `<p class="confirm-copy">${esc(message)}</p>
       <div class="row-end">
         <button type="button" class="btn ghost" data-action="confirm-no">ยกเลิก</button>
         <button type="button" class="btn danger" data-action="confirm-yes">ยืนยัน</button>
       </div>`
    );
  });
}

export function resolveAsk(value) {
  const resolve = pendingConfirm;
  pendingConfirm = null;
  closeModal();
  if (resolve) resolve(value);
}

export function icon(name) {
  const paths = {
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="3"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21a2 2 0 0 0 4 0"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.65 1.65 0 0 0 15 19.4a1.65 1.65 0 0 0-1 .6 1.65 1.65 0 0 0-.33 1V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-.6-1 1.65 1.65 0 0 0-1-.33H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-.6 1.65 1.65 0 0 0 .33-1V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 .33 1 1.65 1.65 0 0 0 1 .6 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.26.3.45.64.6 1 .1.36.16.7.16 1.05V12c0 .35-.06.7-.16 1.05-.15.36-.34.7-.6 1z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3-3"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
  };
  return `<svg viewBox="0 0 24 24" class="ico" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ""}</svg>`;
}

export function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function barChart(rows) {
  if (!rows.length) return `<div class="empty tight">ยังไม่มีข้อมูลสำหรับกราฟ</div>`;
  const width = 640;
  const height = 220;
  const max = Math.max(...rows.map((row) => row.value), 1);
  const gap = 12;
  const barWidth = Math.min(48, (width - 48) / rows.length - gap);
  const bars = rows
    .map((row, index) => {
      const h = Math.max(2, (row.value / max) * 150);
      const x = 36 + index * ((width - 48) / rows.length);
      const y = 180 - h;
      return `<rect x="${x}" y="${y}" width="${barWidth}" height="${h}" rx="6" fill="${row.color || "#4f46e5"}"></rect>
        <text x="${x + barWidth / 2}" y="${y - 6}" text-anchor="middle" class="chart-value">${esc(row.valueLabel || row.value)}</text>
        <text x="${x + barWidth / 2}" y="204" text-anchor="middle" class="chart-label">${esc(row.label)}</text>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${width} ${height}" class="chart" role="img">${bars}</svg>`;
}

export function lineChart(points) {
  if (points.length < 2) return `<div class="empty tight">ต้องมีอย่างน้อย 2 รายการที่มีคะแนนจึงจะเห็นแนวโน้ม</div>`;
  const width = 640;
  const height = 220;
  const max = Math.max(...points.map((point) => point.value), 1);
  const step = (width - 56) / (points.length - 1);
  const coords = points.map((point, index) => {
    const x = 32 + index * step;
    const y = 170 - (point.value / max) * 140;
    return { x, y, ...point };
  });
  const d = coords.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ");
  const dots = coords
    .map((point) => `<circle cx="${point.x}" cy="${point.y}" r="3.5" fill="#0ea5e9"></circle><text x="${point.x}" y="206" text-anchor="middle" class="chart-label">${esc(point.label)}</text>`)
    .join("");
  return `<svg viewBox="0 0 ${width} ${height}" class="chart" role="img"><path d="${d}" fill="none" stroke="#4f46e5" stroke-width="2.5"></path>${dots}</svg>`;
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const source = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function sheetXml(name, rows) {
  const safe = String(name || "แผ่น").replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
  const body = rows
    .map(
      (row) =>
        `<Row>${row
          .map((cell) => {
            const text = cell ?? "";
            const numeric = text !== "" && !Number.isNaN(Number(text)) && String(text).trim() !== "";
            const type = numeric ? "Number" : "String";
            return `<Cell><Data ss:Type="${type}">${esc(text)}</Data></Cell>`;
          })
          .join("")}</Row>`
    )
    .join("");
  return `<Worksheet ss:Name="${esc(safe)}"><Table>${body}</Table></Worksheet>`;
}

export function spreadsheetXml(rows, sheetName = "คะแนน") {
  return workbookXml([{ name: sheetName, rows }]);
}

export function workbookXml(sheets) {
  const body = (sheets || []).map((sheet) => sheetXml(sheet.name, sheet.rows || [])).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${body}
</Workbook>`;
}

export function officeHtml(title, body) {
  return `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="th"><head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
    <title>${esc(title)}</title>
    <style>
      @page { size: A4; margin: 16mm; }
      body { font-family: "Leelawadee UI", "Angsana New", "Segoe UI", sans-serif; color: #111827; font-size: 16px; line-height: 1.55; }
      h1 { font-size: 22px; margin: 0 0 4px; }
      h2 { font-size: 18px; margin: 22px 0 8px; }
      p { margin: 0 0 8px; }
      table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 14px; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
      th { background: #eef2ff; }
      ol { margin: 8px 0 16px; }
    </style></head><body>${body}</body></html>`;
}

export function downloadWord(filename, title, body) {
  const name = filename.endsWith(".doc") ? filename : `${filename}.doc`;
  download(name, `\uFEFF${officeHtml(title, body)}`, "application/msword");
}

export function printHtml(title, body) {
  const frame = document.createElement("iframe");
  frame.className = "print-frame";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(officeHtml(title, body));
  doc.close();
  let printed = false;
  const run = () => {
    if (printed) return;
    printed = true;
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1200);
  };
  frame.onload = run;
  setTimeout(run, 400);
}
