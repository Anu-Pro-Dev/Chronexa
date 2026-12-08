"use client";
import * as React from "react";
import { useEffect, useState, useMemo } from "react";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/src/components/ui/responsive-modal";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { LateInIcon, EarlyOutIcon, MissedInIcon, MissedOutIcon } from "@/src/icons/icons";
import { useAuthGuard } from "@/src/hooks/useAuthGuard";
import { getReportAttendance, getTeamReportAttendance } from "@/src/lib/dashboardApiHandler";
import { useDashboardStore } from "@/src/store/useDashboardStore";
import { ExportButton } from "../export/ExportButton";
import type { ExportColumn } from "../export/DashboardExcelExporter";

export type TeamDiscrepancyFilter = "latein" | "earlyout" | "missedin" | "missedout";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filter: TeamDiscrepancyFilter;
  type: string;
  color: string;
  count: number;
  year: number;
  monthIndex?: number | null; // 0-11 if clicked on a specific month column
}

function toLocalDateStr(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

const raw = (val: unknown): string => {
  if (val === null || val === undefined) return "—";
  const s = String(val).trim();
  return s === "" ? "—" : s;
};

function nonZeroTime(v?: string | null): boolean {
  if (!v) return false;
  return /[1-9]/.test(String(v));
}

function matchesFilter(rec: any, filter: TeamDiscrepancyFilter): boolean {
  const mp = String(rec?.MissedPunch ?? "");
  switch (filter) {
    case "latein":
      return nonZeroTime(rec?.LateMinutes);
    case "earlyout":
      return nonZeroTime(rec?.EarlyOutMinutes);
    case "missedin":
      return /missed\s*in/i.test(mp);
    case "missedout":
      return /missed\s*out/i.test(mp);
    default:
      return false;
  }
}

function detailColumn(filter: TeamDiscrepancyFilter): { header: string; value: (rec: any) => string } {
  switch (filter) {
    case "latein":
      return { header: "Late By", value: (r) => raw(r?.LateMinutes) };
    case "earlyout":
      return { header: "Early By", value: (r) => raw(r?.EarlyOutMinutes) };
    case "missedin":
    case "missedout":
      return { header: "Status", value: (r) => raw(r?.MissedPunch ?? r?.AttendanceStatus) };
    default:
      return { header: "Detail", value: () => "—" };
  }
}

function iconFor(filter: TeamDiscrepancyFilter, color: string): React.ReactNode {
  switch (filter) {
    case "latein":
      return LateInIcon(color);
    case "earlyout":
      return EarlyOutIcon(color);
    case "missedin":
      return MissedInIcon(color);
    case "missedout":
      return MissedOutIcon(color);
    default:
      return null;
  }
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default function TeamDiscrepancyDetailModal({
  open,
  onOpenChange,
  filter,
  type,
  color,
  count,
  year,
  monthIndex,
}: Props) {
  const { employeeId } = useAuthGuard();
  const selectedTeamEmployee = useDashboardStore((s) => s.selectedTeamEmployee);

  const [selectedMonth, setSelectedMonth] = useState<number>(
    monthIndex !== null && monthIndex !== undefined ? monthIndex : new Date().getMonth()
  );
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) {
      setSearch("");
      if (monthIndex !== null && monthIndex !== undefined) {
        setSelectedMonth(monthIndex);
      } else if (year === new Date().getFullYear()) {
        setSelectedMonth(new Date().getMonth());
      } else {
        setSelectedMonth(0);
      }
    }
  }, [open, monthIndex, year]);

  const { from_date, to_date } = useMemo(() => {
    const start = new Date(year, selectedMonth, 1);
    const monthEnd = new Date(year, selectedMonth + 1, 0);
    const today = new Date();
    const effectiveEnd = monthEnd > today ? today : monthEnd;
    return {
      from_date: toLocalDateStr(start),
      to_date: toLocalDateStr(effectiveEnd < start ? start : effectiveEnd),
    };
  }, [year, selectedMonth]);

  useEffect(() => {
    if (!open || (!employeeId && !selectedTeamEmployee)) return;
    let cancelled = false;

    (async () => {
      setLoading(true);
      try {
        const res = selectedTeamEmployee
          ? await getReportAttendance({
              employee_ids: selectedTeamEmployee.employee_id,
              from_date,
              to_date,
              limit: 500,
              offset: 0,
            })
          : await getTeamReportAttendance({
              manager_id: employeeId!,
              from_date,
              to_date,
              limit: 5000,
              offset: 0,
            });
        if (!cancelled) {
          setRecords(Array.isArray(res?.data) ? res.data : []);
        }
      } catch (err) {
        console.error("Failed to load team discrepancy detail:", err);
        if (!cancelled) setRecords([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, employeeId, selectedTeamEmployee, from_date, to_date]);

  const detail = detailColumn(filter);

  const rows = useMemo(() => {
    return records
      .filter((rec) => matchesFilter(rec, filter))
      .map((rec) => {
        const d = rec?.WorkDate ? new Date(rec.WorkDate) : null;
        return {
          empNo: raw(rec?.EmployeeNo),
          empName: raw(rec?.Name),
          department: raw(rec?.Department),
          dateLabel: d ? d.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" }) : "—",
          checkIn: raw(rec?.PunchIn),
          checkOut: raw(rec?.PunchOut),
          detail: detail.value(rec),
          _sort: d ? d.getTime() : 0,
        };
      })
      .sort((a, b) => b._sort - a._sort);
  }, [records, filter, detail]);

  const filtered = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) =>
      [r.empNo, r.empName, r.department, r.dateLabel, r.detail].some((v) =>
        String(v).toLowerCase().includes(q)
      )
    );
  }, [rows, search]);

  const exportColumns: ExportColumn[] = [
    { header: "Employee ID", key: "empNo", width: 14 },
    { header: "Employee Name", key: "empName", width: 24 },
    { header: "Department", key: "department", width: 20 },
    { header: "Date", key: "dateLabel", width: 15 },
    { header: "Check In", key: "checkIn", width: 12 },
    { header: "Check Out", key: "checkOut", width: 12 },
    { header: detail.header, key: "detail", width: 14 },
  ];

  const exportData = filtered.map((r) => ({
    empNo: r.empNo,
    empName: r.empName,
    department: r.department,
    dateLabel: r.dateLabel,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    detail: r.detail,
  }));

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
              {iconFor(filter, color)}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <ResponsiveModalTitle className="text-left normal-case text-base">
                {type} — Affected Records
              </ResponsiveModalTitle>
              <p className="text-xs text-text-secondary mt-0.5 font-normal normal-case">
                <span className="font-semibold" style={{ color }}>
                  {count} total in {year}
                </span>
                {" · "}
                <span>
                  Showing {filtered.length} record{filtered.length !== 1 ? "s" : ""} for{" "}
                  {MONTH_NAMES[selectedMonth]} {year}
                </span>
                {selectedTeamEmployee && (
                  <span> · {selectedTeamEmployee.name}</span>
                )}
              </p>
            </div>
            <ExportButton
              data={exportData}
              columns={exportColumns}
              meta={{
                title: `${type} - ${MONTH_NAMES[selectedMonth]} ${year}`,
                filters: {
                  Month: `${MONTH_NAMES[selectedMonth]} ${year}`,
                  ...(selectedTeamEmployee ? { Employee: selectedTeamEmployee.name } : {}),
                },
              }}
            />
            <ResponsiveModalClose className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-text-secondary hover:bg-background hover:text-text-primary transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1">
              <XMarkIcon className="w-5 h-5" />
              <span className="sr-only">Close</span>
            </ResponsiveModalClose>
          </ResponsiveModalHeader>

          {/* Month Selector & Search */}
          <div className="flex flex-col sm:flex-row gap-3 mt-4">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              aria-label="Select month"
              className="h-10 rounded-full border border-border-grey bg-accent px-4 text-sm text-text-primary focus:outline-none focus:border-primary"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx}>
                  {m} {year}
                </option>
              ))}
            </select>
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary pointer-events-none" />
              <input
                type="text"
                placeholder="Search by employee name, ID, date…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex h-10 w-full rounded-full border border-border-grey bg-transparent pl-9 pr-4 text-sm font-normal text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-primary transition-colors"
              />
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto max-h-[60vh] scrollbar-hide">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
              <p className="text-sm text-text-secondary font-medium">Loading affected records…</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16">
              <p className="text-text-secondary text-sm text-center">
                No {type.toLowerCase()} records found for {MONTH_NAMES[selectedMonth]} {year}.
              </p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-accent z-10 border-b border-border-accent">
                <tr className="text-text-secondary text-[11px] uppercase tracking-wider font-semibold">
                  <th className="px-4 py-3 text-left">Employee ID</th>
                  <th className="px-4 py-3 text-left">Employee Name</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Check In</th>
                  <th className="px-4 py-3 text-left">Check Out</th>
                  <th className="px-4 py-3 text-left">{detail.header}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, idx) => (
                  <tr
                    key={`${row.empNo}-${row.dateLabel}-${idx}`}
                    className="border-b border-border-accent/60 hover:bg-background/60 transition-colors"
                  >
                    <td className="px-4 py-2.5 text-text-secondary tabular-nums">{row.empNo}</td>
                    <td className="px-4 py-2.5 font-medium text-text-primary">{row.empName}</td>
                    <td className="px-4 py-2.5 text-text-secondary whitespace-nowrap">{row.dateLabel}</td>
                    <td className="px-4 py-2.5 text-text-primary tabular-nums">{row.checkIn}</td>
                    <td className="px-4 py-2.5 text-text-primary tabular-nums">{row.checkOut}</td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums" style={{ color }}>
                      {row.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}
