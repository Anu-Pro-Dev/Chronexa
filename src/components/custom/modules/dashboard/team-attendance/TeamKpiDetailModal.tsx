"use client";
import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/src/components/ui/responsive-modal";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { exportTeamAttendance } from "@/src/lib/dashboardApiHandler";
import { useDashboardStore } from "@/src/store/useDashboardStore";
import { ExportButton } from "../export/ExportButton";
import type { ExportColumn } from "../export/DashboardExcelExporter";

/**
 * KPI keys accepted by GET /dashboard/teamAttendance/export (see
 * TEAM_ATTENDANCE_KPI_KEYS in the backend's dashboard.schema.ts).
 */
export type TeamKpiKey =
  | "workforce"
  | "managers"
  | "checkedin"
  | "checkedout"
  | "leaves"
  | "absent"
  | "missedin"
  | "missedout"
  | "missedhrs"
  | "overtime";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kpi: TeamKpiKey;
  label: string;
  color: string;
  icon: React.ReactNode;
  /** The value shown on the tile, so the modal can show whether they agree. */
  tileValue: number | string;
  /** The dashboard's selected date. Drill-down rows are for this day. */
  date: Date;
}

type Column = { header: string; key: string; width: number; numeric?: boolean };

const BASE: Column[] = [
  { header: "Emp No", key: "EmployeeNo", width: 12 },
  { header: "Employee", key: "EmployeeName", width: 26 },
  { header: "Department", key: "Department", width: 22 },
  { header: "Reporting", key: "ReportingType", width: 24 },
];

const PUNCHES: Column[] = [
  { header: "Schedule", key: "Schedule", width: 16 },
  { header: "Check In", key: "PunchIn", width: 12, numeric: true },
  { header: "Check Out", key: "PunchOut", width: 12, numeric: true },
];

/** Per-KPI columns: the identity columns plus whatever explains the KPI. */
const COLUMNS: Record<TeamKpiKey, Column[]> = {
  workforce: [...BASE, { header: "Employee Type", key: "EmployeeType", width: 18 }, { header: "Manager", key: "ManagerName", width: 22 }],
  managers: [...BASE, { header: "Employee Type", key: "EmployeeType", width: 18 }, { header: "Manager", key: "ManagerName", width: 22 }],
  checkedin: [...BASE, ...PUNCHES, { header: "Location In", key: "LocationIn", width: 20 }],
  checkedout: [...BASE, ...PUNCHES, { header: "Location Out", key: "LocationOut", width: 20 }],
  leaves: [
    ...BASE,
    { header: "Leave Type", key: "LeaveType", width: 20 },
    { header: "From", key: "LeaveFrom", width: 14, numeric: true },
    { header: "To", key: "LeaveTo", width: 14, numeric: true },
  ],
  absent: [...BASE, { header: "Schedule", key: "Schedule", width: 16 }, { header: "Status", key: "DayStatus", width: 16 }],
  missedin: [...BASE, ...PUNCHES, { header: "Missed Punch", key: "MissedPunch", width: 14 }],
  missedout: [...BASE, ...PUNCHES, { header: "Missed Punch", key: "MissedPunch", width: 14 }],
  missedhrs: [...BASE, ...PUNCHES, { header: "Missed Hrs", key: "MissedHrs", width: 12, numeric: true }],
  overtime: [...BASE, ...PUNCHES, { header: "Overtime Hrs", key: "OvertimeHrs", width: 12, numeric: true }],
};

function toLocalDateStr(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

/** DIRECT / SELF as-is; INDIRECT also names the immediate manager it comes through. */
function reportingLabel(row: any): string {
  const type = String(row?.ReportingType ?? "").trim().toUpperCase();
  if (type === "DIRECT") return "Direct";
  if (type === "SELF") return "Self";
  if (type === "INDIRECT") {
    const via = String(row?.ReportingThroughName ?? "").trim();
    return via ? `Indirect · via ${via}` : "Indirect";
  }
  return "—";
}

function display(key: string, value: unknown, row?: any): string {
  if (key === "ReportingType") return reportingLabel(row);
  if (value === null || value === undefined) return "—";
  if (key === "LeaveFrom" || key === "LeaveTo") {
    const d = new Date(String(value));
    return isNaN(d.getTime())
      ? String(value)
      : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }
  const s = String(value).trim();
  return s === "" ? "—" : s;
}

export default function TeamKpiDetailModal({
  open,
  onOpenChange,
  kpi,
  label,
  color,
  icon,
  tileValue,
  date,
}: Props) {
  const selectedTeamEmployee = useDashboardStore((s) => s.selectedTeamEmployee);

  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const dateStr = useMemo(() => toLocalDateStr(date), [date]);
  const columns = COLUMNS[kpi];

  useEffect(() => {
    if (open) setSearch("");
  }, [open, kpi]);

  // Same team scope and filters as the tiles: the logged-in manager's team
  // (resolved server-side from the session), the selected date, and the
  // selected employee when one is picked.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res: any = await exportTeamAttendance(
          kpi,
          dateStr,
          "json",
          selectedTeamEmployee?.employee_id
        );
        if (!cancelled) setRecords(Array.isArray(res?.data) ? res.data : []);
      } catch (err) {
        console.error("Failed to load KPI drill-down:", err);
        if (!cancelled) {
          setRecords([]);
          setError("Could not load the records. Try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, kpi, dateStr, selectedTeamEmployee?.employee_id]);

  // The API does not apply employee_id yet (see backend notes, CHX-04), so the
  // selected employee is also enforced here. Harmless once the API filters.
  const scoped = useMemo(() => {
    if (!selectedTeamEmployee) return records;
    const empNo = selectedTeamEmployee.emp_no ? String(selectedTeamEmployee.emp_no).trim() : "";
    return records.filter((r) =>
      empNo
        ? String(r?.EmployeeNo ?? "").trim() === empNo
        : Number(r?.EmployeeID) === Number(selectedTeamEmployee.employee_id)
    );
  }, [records, selectedTeamEmployee]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter((r) =>
      columns.some((c) => display(c.key, r?.[c.key], r).toLowerCase().includes(q))
    );
  }, [scoped, search, columns]);

  // Distinct employees, for KPIs that count people (workforce, check-ins, ...).
  const employeeCount = useMemo(
    () => new Set(scoped.map((r) => String(r?.EmployeeNo ?? r?.EmployeeID ?? ""))).size,
    [scoped]
  );

  const exportColumns: ExportColumn[] = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
  }));
  const exportData = filtered.map((r) =>
    Object.fromEntries(columns.map((c) => [c.key, display(c.key, r?.[c.key], r)]))
  );

  const dateLabel = date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent size="extraLarge" className="gap-0 p-0 overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-border-accent">
          <ResponsiveModalHeader className="flex-row items-center gap-3 text-left">
            <div
              className="w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${color}18`, color }}
            >
              {icon}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <ResponsiveModalTitle className="text-left normal-case text-base">
                {label}
              </ResponsiveModalTitle>
              <p className="text-xs text-text-secondary mt-0.5 font-normal normal-case">
                <span className="font-semibold" style={{ color }}>
                  {tileValue}
                </span>{" "}
                &middot; {dateLabel}
                {selectedTeamEmployee && <> &middot; {selectedTeamEmployee.name}</>}
                {!loading && scoped.length > 0 && (
                  <> &middot; {employeeCount} employee{employeeCount !== 1 ? "s" : ""}</>
                )}
              </p>
            </div>
            <ExportButton
              data={exportData}
              columns={exportColumns}
              meta={{
                title: `${label} — ${dateLabel}`,
                filters: selectedTeamEmployee ? { Employee: selectedTeamEmployee.name } : {},
              }}
            />
            <ResponsiveModalClose className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-text-secondary hover:bg-background hover:text-text-primary transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1">
              <XMarkIcon className="w-5 h-5" />
              <span className="sr-only">Close</span>
            </ResponsiveModalClose>
          </ResponsiveModalHeader>
          <div className="relative mt-4">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary pointer-events-none" />
            <input
              type="text"
              placeholder="Search by employee, number or department…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex h-10 w-full rounded-full border border-border-grey bg-transparent pl-9 pr-4 text-sm font-normal text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-primary transition-colors"
            />
          </div>
        </div>

        {/* Body */}
        <div
          className="w-full min-w-0 overflow-x-auto overflow-y-auto max-h-[60vh] scrollbar-hide"
          onWheel={(e) => {
            // The modal's scroll lock swallows Shift+wheel, so scroll sideways manually.
            if (e.shiftKey) {
              e.currentTarget.scrollLeft += e.deltaY || e.deltaX;
            }
          }}
        >
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
              <p className="text-sm text-text-secondary font-medium">Loading records…</p>
            </div>
          ) : error ? (
            <p className="py-16 text-center text-sm text-text-secondary">{error}</p>
          ) : scoped.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-16">
              <div
                className="w-20 h-20 rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: `${color}15` }}
              >
                <p className="text-4xl font-bold" style={{ color }}>{tileValue}</p>
              </div>
              <p className="text-text-secondary text-sm text-center">
                No {label.toLowerCase()} records for {dateLabel}.
              </p>
            </div>
          ) : (
            <table className="w-full min-w-max text-sm">
              <thead className="sticky top-0 bg-accent z-10 border-b border-border-accent">
                <tr className="text-text-secondary text-[11px] uppercase tracking-wider font-semibold">
                  {columns.map((c) => (
                    <th key={c.key} className="px-4 py-3 text-left whitespace-nowrap">{c.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="py-16 text-center text-text-secondary text-sm">
                      No records match your search.
                    </td>
                  </tr>
                ) : (
                  filtered.map((r, idx) => (
                    <tr key={`${r?.EmployeeNo ?? idx}-${idx}`} className="border-b border-border-accent hover:bg-background transition-colors">
                      {columns.map((c, ci) => (
                        <td
                          key={c.key}
                          className={`py-3 px-4 whitespace-nowrap ${c.numeric ? "tabular-nums" : ""} ${
                            ci === 1 ? "text-text-primary font-medium" : "text-text-secondary"
                          }`}
                          style={ci === columns.length - 1 && c.numeric ? { color, fontWeight: 600 } : undefined}
                        >
                          {display(c.key, r?.[c.key], r)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        {!loading && scoped.length > 0 && (
          <div className="px-6 py-3 border-t border-border-accent bg-background flex items-center justify-between">
            <p className="text-xs text-text-secondary">
              Showing <span className="font-semibold text-text-primary">{filtered.length}</span>
              {search && (
                <> of <span className="font-semibold text-text-primary">{scoped.length}</span></>
              )}{" "}
              record{filtered.length !== 1 ? "s" : ""}
            </p>
          </div>
        )}
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}
