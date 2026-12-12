"use client";
import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/src/components/ui/select";
import { Calendar1Icon } from "@/src/icons/icons";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { useDashboardStore } from "@/src/store/useDashboardStore";
import { getTeamLeaves } from "@/src/lib/dashboardApiHandler";
import { ExportButton } from "../export/ExportButton";
import type { ExportColumn } from "../export/DashboardExcelExporter";

/**
 * Team Leave widget (Team Attendance page).
 *
 * Lists the leave requests of the manager's team for a date window: who, what
 * leave type, which dates, when it was applied and whether it is pending,
 * approved or rejected. Read-only — approvals stay on the Team Request page.
 *
 * Source: Chronexa leave requests (GET /employeeLeave/team/all). CHX-07 asks
 * whether this should come from SuccessFactors instead; if PCP approves that,
 * only the data source changes, not this widget.
 */

type StatusKey = "pending" | "approved" | "rejected";
type RangeKey = "next30" | "next90" | "thisMonth" | "last30";

const STATUS: Record<StatusKey, { label: string; color: string; bg: string }> = {
  pending: { label: "Pending", color: "#B45309", bg: "#FEF3C7" },
  approved: { label: "Approved", color: "#047857", bg: "#D1FAE5" },
  rejected: { label: "Rejected", color: "#B91C1C", bg: "#FEE2E2" },
};

const RANGES: Record<RangeKey, string> = {
  next30: "Next 30 days",
  next90: "Next 90 days",
  thisMonth: "This month",
  last30: "Last 30 days",
};

const DAY_MS = 86_400_000;

function toLocalDateStr(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Leave dates are stored as calendar dates; read them without a timezone shift. */
function parseDateOnly(value: unknown): Date | null {
  if (!value) return null;
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(String(value));
  return isNaN(d.getTime()) ? null : startOfDay(d);
}

function rangeFor(key: RangeKey): { from: Date; to: Date } {
  const today = startOfDay(new Date());
  switch (key) {
    case "next90":
      return { from: today, to: new Date(today.getTime() + 90 * DAY_MS) };
    case "thisMonth":
      return {
        from: new Date(today.getFullYear(), today.getMonth(), 1),
        to: new Date(today.getFullYear(), today.getMonth() + 1, 0),
      };
    case "last30":
      return { from: new Date(today.getTime() - 30 * DAY_MS), to: today };
    case "next30":
    default:
      return { from: today, to: new Date(today.getTime() + 30 * DAY_MS) };
  }
}

function statusOf(flag: unknown): StatusKey {
  const n = Number(flag);
  if (n === 1) return "approved";
  if (n === 2) return "rejected";
  return "pending";
}

const fmt = (d: Date | null) =>
  d ? d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

/** "On leave now", "Starts tomorrow", "Starts in 5 days", "Ended 3 days ago". */
function timing(from: Date | null, to: Date | null): string {
  if (!from || !to) return "";
  const today = startOfDay(new Date()).getTime();
  if (from.getTime() <= today && to.getTime() >= today) return "On leave now";
  if (from.getTime() > today) {
    const days = Math.round((from.getTime() - today) / DAY_MS);
    return days === 1 ? "Starts tomorrow" : `Starts in ${days} days`;
  }
  const ago = Math.round((today - to.getTime()) / DAY_MS);
  return ago === 1 ? "Ended yesterday" : `Ended ${ago} days ago`;
}

interface Row {
  id: number;
  empNo: string;
  name: string;
  leaveType: string;
  from: Date | null;
  to: Date | null;
  days: number;
  applied: Date | null;
  status: StatusKey;
  remarks: string;
}

export default function TeamLeaveWidget() {
  const { language } = useLanguage();
  const isAr = language === "ar";
  const selectedTeamEmployee = useDashboardStore((s) => s.selectedTeamEmployee);

  const [range, setRange] = useState<RangeKey>("next30");
  const [status, setStatus] = useState<StatusKey | "all">("all");
  const [search, setSearch] = useState("");
  const [records, setRecords] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { from, to } = useMemo(() => rangeFor(range), [range]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res: any = await getTeamLeaves({
          from_date: toLocalDateStr(from),
          to_date: toLocalDateStr(to),
          employee_id: selectedTeamEmployee?.employee_id,
          limit: 500,
        });
        if (!cancelled) {
          setRecords(Array.isArray(res?.data) ? res.data : []);
          setTotal(Number(res?.total ?? 0));
        }
      } catch (err) {
        console.error("Failed to load team leaves:", err);
        if (!cancelled) {
          setRecords([]);
          setTotal(0);
          setError("Could not load team leave. Try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [from, to, selectedTeamEmployee?.employee_id]);

  const rows: Row[] = useMemo(() => {
    return records
      .map((l) => {
        const emp =
          l?.employee_master_employee_leaves_employee_idToemployee_master || l?.employee_master || {};
        const name = isAr
          ? `${emp.firstname_arb || ""} ${emp.lastname_arb || ""}`.trim()
          : `${emp.firstname_eng || ""} ${emp.lastname_eng || ""}`.trim();
        const fromD = parseDateOnly(l?.from_date);
        const toD = parseDateOnly(l?.to_date);
        const computedDays =
          fromD && toD ? Math.round((toD.getTime() - fromD.getTime()) / DAY_MS) + 1 : 0;
        return {
          id: Number(l?.employee_leave_id),
          empNo: String(emp.emp_no ?? l?.employee_id ?? "—"),
          name: name || `Employee ${l?.employee_id ?? ""}`.trim(),
          leaveType:
            (isAr ? l?.leave_types?.leave_type_arb : l?.leave_types?.leave_type_eng) ||
            l?.leave_types?.leave_type_eng ||
            "—",
          from: fromD,
          to: toD,
          days: Number(l?.number_of_leaves) > 0 ? Number(l.number_of_leaves) : computedDays,
          applied: l?.created_date ? new Date(l.created_date) : null,
          status: statusOf(l?.approve_reject_flag),
          remarks: String(l?.employee_remarks ?? "").trim(),
        };
      })
      // Soonest first: the widget answers "who is off next?"
      .sort((a, b) => (a.from?.getTime() ?? 0) - (b.from?.getTime() ?? 0));
  }, [records, isAr]);

  const counts = useMemo(() => {
    const c = { all: rows.length, pending: 0, approved: 0, rejected: 0 };
    for (const r of rows) c[r.status]++;
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (status === "all" || r.status === status) &&
        (!q || [r.name, r.empNo, r.leaveType].some((v) => v.toLowerCase().includes(q)))
    );
  }, [rows, status, search]);

  const exportColumns: ExportColumn[] = [
    { header: "Emp No", key: "empNo", width: 12 },
    { header: "Employee", key: "name", width: 26 },
    { header: "Leave Type", key: "leaveType", width: 22 },
    { header: "From", key: "from", width: 14 },
    { header: "To", key: "to", width: 14 },
    { header: "Days", key: "days", width: 8 },
    { header: "Applied On", key: "applied", width: 14 },
    { header: "Status", key: "status", width: 12 },
  ];
  const exportData = visible.map((r) => ({
    empNo: r.empNo,
    name: r.name,
    leaveType: r.leaveType,
    from: fmt(r.from),
    to: fmt(r.to),
    days: r.days,
    applied: fmt(r.applied),
    status: STATUS[r.status].label,
  }));

  const chips: Array<{ key: StatusKey | "all"; label: string }> = [
    { key: "all", label: "All" },
    { key: "pending", label: STATUS.pending.label },
    { key: "approved", label: STATUS.approved.label },
    { key: "rejected", label: STATUS.rejected.label },
  ];

  return (
    <div className="bg-accent rounded-[10px] shadow-card p-4 flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h5 className="text-lg font-bold text-text-primary">Team Leave</h5>
          <p className="text-xs text-text-secondary">
            {fmt(from)} – {fmt(to)}
            {selectedTeamEmployee && <> &middot; {selectedTeamEmployee.name}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
            <SelectTrigger
              aria-label="Date range"
              className="w-auto h-9 border pl-3 border-border-accent shadow-button rounded-lg text-text-secondary font-semibold text-sm flex gap-2"
            >
              <Calendar1Icon width="14" height="16" />
              <SelectValue>{RANGES[range]}</SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-accent rounded-md shadow-dropdown">
              {(Object.keys(RANGES) as RangeKey[]).map((k) => (
                <SelectItem key={k} value={k} className="text-text-primary bg-accent">
                  {RANGES[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ExportButton
            data={exportData}
            columns={exportColumns}
            meta={{
              title: `Team Leave — ${RANGES[range]}`,
              filters: {
                Range: `${fmt(from)} – ${fmt(to)}`,
                ...(status !== "all" && { Status: STATUS[status].label }),
                ...(selectedTeamEmployee && { Employee: selectedTeamEmployee.name }),
              },
            }}
          />
        </div>
      </div>

      {/* Status filter + search */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-2">
          {chips.map((c) => {
            const active = status === c.key;
            const tone = c.key === "all" ? null : STATUS[c.key];
            return (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatus(c.key)}
                className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? "border-primary bg-primary text-white"
                    : "border-border-grey text-text-secondary hover:text-text-primary hover:border-text-secondary"
                }`}
              >
                {tone && !active && (
                  <span
                    className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                    style={{ backgroundColor: tone.color }}
                  />
                )}
                {c.label}
                <span className="ml-1.5 tabular-nums opacity-80">{counts[c.key]}</span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary pointer-events-none" />
          <input
            type="text"
            aria-label="Search team leave"
            placeholder="Search employee or leave type…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex h-9 w-full rounded-full border border-border-grey bg-transparent pl-9 pr-4 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-primary transition-colors"
          />
        </div>
      </div>

      {/* List */}
      <div className="overflow-auto max-h-[360px] rounded-lg border border-border-accent scrollbar-hide">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
            <p className="text-sm text-text-secondary font-medium">Loading team leave…</p>
          </div>
        ) : error ? (
          <p className="py-12 text-center text-sm text-text-secondary">{error}</p>
        ) : visible.length === 0 ? (
          <p className="py-12 text-center text-sm text-text-secondary">
            {rows.length === 0
              ? `No leave requests from your team for ${RANGES[range].toLowerCase()}.`
              : "No leave requests match these filters."}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-accent z-10 border-b border-border-accent">
              <tr className="text-text-secondary text-[11px] uppercase tracking-wider font-semibold">
                <th className="px-4 py-3 text-left">Employee</th>
                <th className="px-4 py-3 text-left">Leave Type</th>
                <th className="px-4 py-3 text-left">Dates</th>
                <th className="px-4 py-3 text-right">Days</th>
                <th className="px-4 py-3 text-left">Applied On</th>
                <th className="px-4 py-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const tone = STATUS[r.status];
                return (
                  <tr key={r.id} className="border-b border-border-accent last:border-b-0 hover:bg-background transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary">{r.name}</p>
                      <p className="text-xs text-text-secondary tabular-nums">{r.empNo}</p>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">
                      {r.leaveType}
                      {r.remarks && (
                        <p className="text-xs text-text-secondary/80 truncate max-w-[220px]" title={r.remarks}>
                          {r.remarks}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="text-text-primary tabular-nums">
                        {fmt(r.from)} – {fmt(r.to)}
                      </p>
                      <p className="text-xs text-text-secondary">{timing(r.from, r.to)}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-text-primary">{r.days}</td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums text-text-secondary">{fmt(r.applied)}</td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex items-center h-6 px-2.5 rounded-full text-xs font-semibold"
                        style={{ color: tone.color, backgroundColor: tone.bg }}
                      >
                        {tone.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {!loading && !error && rows.length > 0 && (
        <p className="text-xs text-text-secondary px-1">
          Showing <span className="font-semibold text-text-primary">{visible.length}</span> of{" "}
          <span className="font-semibold text-text-primary">{rows.length}</span> requests
          {total > rows.length && <> (first {rows.length} of {total} loaded)</>}
        </p>
      )}
    </div>
  );
}
