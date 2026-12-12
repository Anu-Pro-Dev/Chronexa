// ─────────────────────────────────────────────────────────────────────────────
// Late check-in / early check-out minutes for the attendance exporters
// (CSV, Excel, PDF).
//
// The database is the single source of truth: Populate_Employee_Daily_Report
// writes LateMinutes / EarlyOutMinutes onto every sp_employee_daily_report row
// using the agreed rules (late after 09:00, early before 16:00; 08:30 / 11:30
// for HQ staff on Friday). The exporters read those values instead of
// recalculating them, so a report always agrees with the dashboard and the
// scheduled email jobs. (CHX-09)
//
// The fallback below only runs for rows that do not carry the columns at all
// (an older API build). It mirrors the default thresholds in the procedure.
// ─────────────────────────────────────────────────────────────────────────────

const FALLBACK_LATE_AFTER_MIN = 9 * 60; // 09:00
const FALLBACK_EARLY_BEFORE_MIN = 16 * 60; // 16:00

function parseTimeHM(value: unknown): { h: number; m: number } | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) return { h: +m[1], m: +m[2] };
  const d = new Date(s);
  if (!isNaN(d.getTime())) return { h: d.getHours(), m: d.getMinutes() };
  return null;
}

/** "HH:MM" / "HH:MM:SS" duration -> minutes. Blank or unparsable -> 0. */
function durationToMinutes(value: unknown): number {
  const t = parseTimeHM(value);
  return t ? t.h * 60 + t.m : 0;
}

function hasColumn(row: Record<string, any>, key: string): boolean {
  return row != null && Object.prototype.hasOwnProperty.call(row, key);
}

/** Minutes late for one daily report row, per the database rule. */
export function getMinutesLate(row: Record<string, any>): number {
  if (hasColumn(row, "LateMinutes")) return durationToMinutes(row.LateMinutes);
  const t = parseTimeHM(row?.PunchIn);
  if (!t) return 0;
  return Math.max(t.h * 60 + t.m - FALLBACK_LATE_AFTER_MIN, 0);
}

/** Minutes left early for one daily report row, per the database rule. */
export function getMinutesEarly(row: Record<string, any>): number {
  if (hasColumn(row, "EarlyOutMinutes")) return durationToMinutes(row.EarlyOutMinutes);
  const t = parseTimeHM(row?.PunchOut);
  if (!t) return 0;
  return Math.max(FALLBACK_EARLY_BEFORE_MIN - (t.h * 60 + t.m), 0);
}

/**
 * Distinct employees in a set of report rows (CHX-11). Report rows are one per
 * employee per day, so rows.length overstates headcount for any range longer
 * than a day.
 */
export function countUniqueEmployees(rows: Record<string, any>[]): number {
  const ids = new Set<string>();
  for (const r of rows) {
    const id =
      r?.EmployeeID ?? r?.EmployeeId ?? r?.employee_id ?? r?.EmployeeNo ?? r?.emp_no;
    if (id !== null && id !== undefined && String(id).trim() !== "") {
      ids.add(String(id).trim());
    }
  }
  return ids.size;
}
