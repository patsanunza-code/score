export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function formatScore(n) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  const r = round2(n);
  return Number.isInteger(r) ? String(r) : String(r);
}

const LATE_FACTORS = { late1: 0.9, late2: 0.8, late3: 0.7, follow: 0.6 };

export function scoreCap(maxScore, status) {
  const max = Number(maxScore) || 0;
  const factor = LATE_FACTORS[status];
  if (!factor) return round2(max);
  return round2(max * factor);
}

export function leavesOf(items, categoryId) {
  const list = items.filter((item) => item.categoryId === categoryId);
  const parentIds = new Set(list.map((item) => item.parentId).filter(Boolean));
  return list
    .filter((item) => !parentIds.has(item.id))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "th"));
}

export function findScore(scores, enrollmentId, itemId) {
  return scores.find((score) => score.enrollmentId === enrollmentId && score.itemId === itemId) || null;
}

function isNumber(value) {
  return typeof value === "number" && !Number.isNaN(value);
}

export function gradeFor(percent, scales) {
  if (percent == null || !scales?.length) return null;
  const score = round2(percent);
  const sorted = [...scales].sort((a, b) => Number(a.min) - Number(b.min));
  const exact = sorted.find((band) => score >= Number(band.min) && score <= Number(band.max));
  if (exact) return exact.label;
  const fallback = [...sorted].reverse().find((band) => score >= Number(band.min));
  return fallback ? fallback.label : sorted[0].label;
}

export function summarizeStudent(categories, items, scores, enrollmentId, scales, options = {}) {
  const publishedOnly = Boolean(options.publishedOnly);
  let current = 0;
  let currentMax = 0;
  let remaining = 0;

  const categoryResults = [...categories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => {
      const active = leavesOf(items, category.id).map((item) => {
        const score = findScore(scores, enrollmentId, item.id);
        const status = score?.status || "empty";
        if (status === "excused") {
          return { item, score, status, excused: true, entered: false, published: Boolean(score?.published) };
        }
        const published = Boolean(score?.published);
        const hasRaw = isNumber(score?.rawScore);
        const visible = !publishedOnly || published;
        return {
          item,
          score,
          status,
          excused: false,
          entered: visible && hasRaw,
          published,
          hasRaw,
        };
      });

      const pool = active.filter((entry) => !entry.excused);
      const sumMax = pool.reduce((sum, entry) => sum + Number(entry.item.maxScore || 0), 0);
      let catCurrent = 0;
      let catMax = 0;
      let catRemain = 0;

      const itemViews = active.map((entry) => {
        const share =
          !entry.excused && sumMax > 0
            ? (Number(category.weight) * Number(entry.item.maxScore || 0)) / sumMax
            : 0;
        let points = null;
        if (entry.entered) {
          const max = Number(entry.item.maxScore || 0);
          const raw = Math.min(Number(entry.score.rawScore), max);
          points = max > 0 ? (raw / max) * share : 0;
          catCurrent += points;
          catMax += share;
        } else if (!entry.excused) {
          catRemain += share;
        }
        return {
          id: entry.item.id,
          name: entry.item.name,
          maxScore: Number(entry.item.maxScore || 0),
          raw: entry.entered ? entry.score.rawScore : null,
          hiddenRaw: !entry.entered && entry.hasRaw ? entry.score.rawScore : null,
          status: entry.status,
          published: entry.published,
          excused: entry.excused,
          entered: entry.entered,
          pending: !entry.excused && !entry.entered,
          share: round2(share),
          points: points == null ? null : round2(points),
          dueAt: entry.item.dueAt || "",
          workType: entry.item.workType || "individual",
          reason: entry.entered ? entry.score?.reason || "" : "",
          comment: entry.entered ? entry.score?.comment || "" : "",
          groupId: entry.entered ? entry.score?.groupId || "" : "",
        };
      });

      current += catCurrent;
      currentMax += catMax;
      remaining += catRemain;
      return {
        id: category.id,
        name: category.name,
        weight: Number(category.weight),
        current: round2(catCurrent),
        currentMax: round2(catMax),
        remaining: round2(catRemain),
        temporary: catRemain > 0.001,
        items: itemViews,
      };
    });

  const percent = currentMax > 0.001 ? (current / currentMax) * 100 : null;
  const weightSum = categoryResults.reduce((sum, category) => sum + Number(category.weight || 0), 0);
  const total = weightSum > 0 ? round2((current / weightSum) * 100) : null;
  return {
    categories: categoryResults,
    current: round2(current),
    currentMax: round2(currentMax),
    remaining: round2(remaining),
    percent: percent == null ? null : round2(percent),
    grade: percent == null ? null : gradeFor(percent, scales),
    temporary: remaining > 0.001,
    total,
    totalMax: 100,
    weightSum: round2(weightSum),
  };
}

export function pointsForTarget(summary, targetPercent) {
  const finalMax = summary.currentMax + summary.remaining;
  if (finalMax <= 0) return { need: 0, remaining: 0, possible: false, already: false, empty: true };
  const targetPoints = (Number(targetPercent) / 100) * finalMax;
  const need = round2(targetPoints - summary.current);
  return {
    need: Math.max(0, need),
    remaining: round2(summary.remaining),
    possible: need <= summary.remaining + 0.001,
    already: need <= 0,
    empty: false,
  };
}

export function average(numbers) {
  const list = numbers.filter((value) => value != null && !Number.isNaN(value));
  if (!list.length) return null;
  return round2(list.reduce((sum, value) => sum + value, 0) / list.length);
}

export function spreadOf(numbers) {
  const list = numbers.filter((value) => value != null && !Number.isNaN(Number(value))).map(Number).sort((a, b) => a - b);
  if (!list.length) return null;
  const at = (ratio) => {
    const index = (list.length - 1) * ratio;
    const low = Math.floor(index);
    const high = Math.ceil(index);
    return round2(list[low] + (list[high] - list[low]) * (index - low));
  };
  return { n: list.length, mean: average(list), median: at(0.5), min: round2(list[0]), max: round2(list[list.length - 1]) };
}

export function masteryBand(percent) {
  if (percent == null) return { id: "wait", label: "ยังประเมินไม่พอ", hint: "รอคะแนนที่ประกาศเพิ่ม แล้วค่อยวางแผนจากหลักฐานที่มี" };
  if (percent >= 80) return { id: "advanced", label: "เชี่ยวชาญ", hint: "คงจังหวะการเรียนนี้ไว้ และลองงานที่ยากขึ้นหนึ่งขั้น" };
  if (percent >= 70) return { id: "proficient", label: "คล่องแคล่ว", hint: "ทบทวนจุดที่ยังพลาดเป็นข้อสั้น ๆ เพื่อให้จำได้คงทน" };
  if (percent >= 50) return { id: "developing", label: "กำลังพัฒนา", hint: "ฝึกหมวดที่ยังไม่ถึง 70 ให้สำเร็จทีละชุดเล็ก ก่อนเพิ่มปริมาณ" };
  return { id: "support", label: "ต้องช่วยเหลือ", hint: "เริ่มจากงานสั้นที่ทำสำเร็จได้ แล้วค่อยเพิ่มความยากเมื่อทำได้จริง" };
}

export function habitFromItems(items) {
  const marked = (items || []).filter((item) => !item.excused && item.status && item.status !== "empty");
  const onTime = marked.filter((item) => item.status === "scored" || item.status === "submitted").length;
  const late = marked.filter((item) => ["late1", "late2", "late3", "follow"].includes(item.status)).length;
  const gap = marked.filter((item) => item.status === "missing" || item.status === "absent").length;
  const total = marked.length;
  return { total, onTime, late, gap, rate: total ? round2((onTime / total) * 100) : null };
}

export function categoryRates(categories) {
  return (categories || []).map((category) => ({
    id: category.id,
    name: category.name,
    rate: category.currentMax > 0 ? round2((category.current / category.currentMax) * 100) : null,
  }));
}

export function distribution(percents) {
  const buckets = [
    { label: "0–49", min: 0, max: 49, count: 0 },
    { label: "50–59", min: 50, max: 59, count: 0 },
    { label: "60–69", min: 60, max: 69, count: 0 },
    { label: "70–79", min: 70, max: 79, count: 0 },
    { label: "80–100", min: 80, max: 100, count: 0 },
  ];
  percents.forEach((percent) => {
    if (percent == null) return;
    const bucket = buckets.find((item) => percent >= item.min && percent <= item.max) || buckets[buckets.length - 1];
    bucket.count += 1;
  });
  return buckets;
}
