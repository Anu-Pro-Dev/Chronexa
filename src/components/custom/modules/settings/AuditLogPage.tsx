"use client";
import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { ChevronDownIcon, ChevronRightIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { getAuditLogs, type AuditLogEntry } from "@/src/lib/monitoringApiHandler";
import { ExportButton } from "../dashboard/export/ExportButton";
import type { ExportColumn } from "../dashboard/export/DashboardExcelExporter";

/**
 * Audit History (CHX-21).
 *
 * Shows who did what and when, and, for data changes, which employee was
 * affected, the previous and new values and the reason. The change fields
 * appear once the backend records them (docs/BACKEND_CHANGES_CHX.md,
 * CHX-21); until then each row shows the request the user made.
 */

const PAGE_SIZE = 50;

type Preset = "today" | "7d" | "30d" | "custom";

function isoDay(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

function presetRange(p: Preset): { from: string; to: string } {
  const today = new Date();
  const back = (n: number) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n));
  if (p === "today") return { from: isoDay(today), to: isoDay(today) };
  if (p === "30d") return { from: back(29), to: isoDay(today) };
  return { from: back(6), to: isoDay(today) };
}

const fmtTime = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s);
  return isNaN(d.getTime())
    ? s
    : d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
};

function parseValues(v: AuditLogEntry["old_values"]): Record<string, unknown> | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "object") return v as Record<string, unknown>;
  try {
    const o = JSON.parse(String(v));
    return o && typeof o === "object" ? o : { value: o };
  } catch {
    return { value: v };
  }
}

const show = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

/** "POST /employeeManualTransaction/add" -> "Create · Manual Transaction". */
function describe(e: AuditLogEntry): { action: string; target: string } {
  if (e.action) return { action: e.action, target: e.entity ?? "" };
  const method = (e.http_method || e.event_type?.split(" ")[0] || "").toUpperCase();
  const verb =
    { GET: "View", POST: "Create", PUT: "Update", PATCH: "Update", DELETE: "Delete" }[method] || method || "Request";
  const path = (e.endpoint || e.event_type?.split(" ")[1] || "").split("?")[0];
  const resource = path.split("/").filter(Boolean)[0] || "";
  const pretty = resource.replace(/[-_]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  return { action: verb, target: pretty };
}

const ACTION_TONE: Record<string, { color: string; bg: string }> = {
  CREATE: { color: "#047857", bg: "#D1FAE5" },
  UPDATE: { color: "#1D4ED8", bg: "#DBEAFE" },
  DELETE: { color: "#B91C1C", bg: "#FEE2E2" },
  APPROVE: { color: "#047857", bg: "#D1FAE5" },
  REJECT: { color: "#B45309", bg: "#FEF3C7" },
  VIEW: { color: "#475569", bg: "#F1F5F9" },
};

export default function AuditLogPage() {
  const [preset, setPreset] = useState<Preset>("7d");
  const [from, setFrom] = useState(presetRange("7d").from);
  const [to, setTo] = useState(presetRange("7d").to);
  const [actor, setActor] = useState("");
  const [targetEmp, setTargetEmp] = useState("");
  const [changesOnly, setChangesOnly] = useState(true);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const [debouncedActor, setDebouncedActor] = useState("");
  const [debouncedTarget, setDebouncedTarget] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedActor(actor.trim());
      setDebouncedTarget(targetEmp.trim());
    }, 400);
    return () => clearTimeout(t);
  }, [actor, targetEmp]);

  useEffect(() => setPage(1), [from, to, debouncedActor, debouncedTarget, changesOnly]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res: any = await getAuditLogs({
          start_date: `${from}T00:00:00`,
          end_date: `${to}T23:59:59`,
          employee_id: debouncedActor || undefined,
          target_employee_id: debouncedTarget || undefined,
          changes_only: changesOnly || undefined,
          limit: PAGE_SIZE,
          page,
        });
        if (!cancelled) {
          setRows(Array.isArray(res?.data) ? res.data : []);
          setTotal(Number(res?.total ?? 0));
        }
      } catch (err) {
        console.error("Failed to load audit logs:", err);
        if (!cancelled) {
          setRows([]);
          setTotal(0);
          setError("Could not load the audit history. Try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [from, to, debouncedActor, debouncedTarget, changesOnly, page]);

  const visible = useMemo(
    () =>
      changesOnly
        ? rows.filter((r) => {
            const m = (r.http_method || "").toUpperCase();
            return r.action ? r.action.toUpperCase() !== "VIEW" : m !== "GET" && m !== "OPTIONS" && m !== "";
          })
        : rows,
    [rows, changesOnly]
  );

  const hasChangeFields = rows.some((r) => r.old_values || r.new_values || r.target_employee_id || r.reason);
  const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);

  const applyPreset = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") {
      const r = presetRange(p);
      setFrom(r.from);
      setTo(r.to);
    }
  };

  const exportColumns: ExportColumn[] = [
    { header: "When", key: "when", width: 22 },
    { header: "User", key: "user", width: 18 },
    { header: "Action", key: "action", width: 12 },
    { header: "Record", key: "target", width: 24 },
    { header: "Employee Affected", key: "employee", width: 22 },
    { header: "Previous Values", key: "old", width: 40 },
    { header: "New Values", key: "new", width: 40 },
    { header: "Reason", key: "reason", width: 30 },
    { header: "Result", key: "result", width: 10 },
    { header: "IP Address", key: "ip", width: 16 },
  ];
  const exportData = visible.map((r) => {
    const d = describe(r);
    return {
      when: fmtTime(r.created_at),
      user: r.actor_name ? `${r.actor_name} (${r.employee_id})` : r.employee_id,
      action: d.action,
      target: [d.target, r.record_id].filter(Boolean).join(" #"),
      employee: r.target_employee_name ?? show(r.target_employee_id),
      old: show(parseValues(r.old_values)),
      new: show(parseValues(r.new_values)),
      reason: show(r.reason),
      result: r.is_success === false ? `Failed (${r.response_status ?? ""})` : "OK",
      ip: show(r.ip_address),
    };
  });

  return (
    <div className="bg-accent rounded-[10px] shadow-card p-4 flex flex-col gap-4">
      {/* Title */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-1">
        <div>
          <h5 className="text-lg font-bold text-text-primary">Audit History</h5>
          <p className="text-xs text-text-secondary">
            Who changed what, when, and why: attendance records, approvals and admin changes.
          </p>
        </div>
        <ExportButton
          data={exportData}
          columns={exportColumns}
          meta={{ title: "Audit History", filters: { From: from, To: to, ...(debouncedActor && { User: debouncedActor }) } }}
        />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 px-1">
        <div role="group" aria-label="Date range" className="flex gap-1 rounded-full border border-border-grey p-1">
          {(["today", "7d", "30d", "custom"] as Preset[]).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={preset === p}
              onClick={() => applyPreset(p)}
              className={`h-7 px-3 rounded-full text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                preset === p ? "bg-primary text-white" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {{ today: "Today", "7d": "7 days", "30d": "30 days", custom: "Custom" }[p]}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="flex items-center gap-2 text-xs text-text-secondary">
            <label className="flex items-center gap-1">
              From
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)}
                className="h-9 rounded-lg border border-border-grey bg-transparent px-2 text-sm text-text-primary focus:outline-none focus:border-primary" />
            </label>
            <label className="flex items-center gap-1">
              To
              <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)}
                className="h-9 rounded-lg border border-border-grey bg-transparent px-2 text-sm text-text-primary focus:outline-none focus:border-primary" />
            </label>
          </div>
        )}
        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary pointer-events-none" />
          <input
            aria-label="Filter by user ID"
            placeholder="User ID who made the change"
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            className="h-9 w-56 rounded-full border border-border-grey bg-transparent pl-9 pr-4 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-primary"
          />
        </div>
        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary pointer-events-none" />
          <input
            aria-label="Filter by affected employee ID"
            placeholder="Affected employee ID"
            value={targetEmp}
            onChange={(e) => setTargetEmp(e.target.value)}
            className="h-9 w-52 rounded-full border border-border-grey bg-transparent pl-9 pr-4 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-primary"
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-text-secondary h-9 cursor-pointer">
          <input type="checkbox" checked={changesOnly} onChange={(e) => setChangesOnly(e.target.checked)} className="accent-primary" />
          Changes only (hide page views)
        </label>
      </div>

      {!loading && !error && rows.length > 0 && !hasChangeFields && (
        <p className="mx-1 rounded-lg bg-background px-3 py-2 text-xs text-text-secondary">
          The server records the request only, not the employee affected, the old and new values or the reason. Those
          columns fill in once the audit backend change (CHX-21) is deployed.
        </p>
      )}

      {/* Table */}
      <div className="overflow-auto max-h-[65vh] rounded-lg border border-border-accent scrollbar-hide">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
            <p className="text-sm text-text-secondary font-medium">Loading audit history…</p>
          </div>
        ) : error ? (
          <p className="py-16 text-center text-sm text-text-secondary">{error}</p>
        ) : visible.length === 0 ? (
          <p className="py-16 text-center text-sm text-text-secondary">No audit entries for these filters.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-accent z-10 border-b border-border-accent">
              <tr className="text-text-secondary text-[11px] uppercase tracking-wider font-semibold">
                <th className="w-8" aria-label="Expand" />
                <th className="px-3 py-3 text-left">When</th>
                <th className="px-3 py-3 text-left">User</th>
                <th className="px-3 py-3 text-left">Action</th>
                <th className="px-3 py-3 text-left">Record</th>
                <th className="px-3 py-3 text-left">Employee Affected</th>
                <th className="px-3 py-3 text-left">Reason</th>
                <th className="px-3 py-3 text-left">Result</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const d = describe(r);
                const tone = ACTION_TONE[d.action.toUpperCase()] ?? ACTION_TONE.VIEW;
                const oldV = parseValues(r.old_values);
                const newV = parseValues(r.new_values);
                const isOpen = expanded === r.id;
                const keys = Array.from(new Set([...Object.keys(oldV ?? {}), ...Object.keys(newV ?? {})]));
                return (
                  <React.Fragment key={r.id}>
                    <tr
                      className="border-b border-border-accent hover:bg-background transition-colors cursor-pointer"
                      onClick={() => setExpanded(isOpen ? null : r.id)}
                    >
                      <td className="pl-3 text-text-secondary">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-label={isOpen ? "Hide details" : "Show details"}
                          className="w-6 h-6 flex items-center justify-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpanded(isOpen ? null : r.id);
                          }}
                        >
                          {isOpen ? <ChevronDownIcon className="w-4 h-4" /> : <ChevronRightIcon className="w-4 h-4" />}
                        </button>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap tabular-nums text-text-primary">{fmtTime(r.created_at)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <p className="text-text-primary">{r.actor_name || r.employee_id}</p>
                        {r.actor_name && <p className="text-xs text-text-secondary tabular-nums">{r.employee_id}</p>}
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex h-6 items-center px-2.5 rounded-full text-xs font-semibold capitalize"
                          style={{ color: tone.color, backgroundColor: tone.bg }}>
                          {d.action.toLowerCase()}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-text-secondary capitalize">
                        {d.target || "—"}
                        {r.record_id && <span className="tabular-nums"> #{r.record_id}</span>}
                      </td>
                      <td className="px-3 py-3 text-text-secondary">
                        {r.target_employee_name ?? show(r.target_employee_id)}
                      </td>
                      <td className="px-3 py-3 text-text-secondary max-w-[220px] truncate" title={r.reason ?? ""}>
                        {show(r.reason)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {r.is_success === false ? (
                          <span className="text-xs font-semibold text-[#B91C1C]">Failed {r.response_status ?? ""}</span>
                        ) : (
                          <span className="text-xs text-text-secondary">OK</span>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-border-accent bg-background">
                        <td />
                        <td colSpan={7} className="px-3 py-3">
                          {keys.length > 0 ? (
                            <table className="text-xs w-full max-w-3xl">
                              <thead>
                                <tr className="text-text-secondary uppercase tracking-wider">
                                  <th className="text-left py-1 pr-4 font-semibold">Field</th>
                                  <th className="text-left py-1 pr-4 font-semibold">Previous</th>
                                  <th className="text-left py-1 font-semibold">New</th>
                                </tr>
                              </thead>
                              <tbody>
                                {keys.map((k) => {
                                  const before = show(oldV?.[k]);
                                  const after = show(newV?.[k]);
                                  const changed = before !== after;
                                  return (
                                    <tr key={k}>
                                      <td className="py-1 pr-4 text-text-secondary">{k}</td>
                                      <td className={`py-1 pr-4 ${changed ? "text-[#B91C1C] line-through" : "text-text-secondary"}`}>{before}</td>
                                      <td className={`py-1 ${changed ? "text-[#047857] font-semibold" : "text-text-secondary"}`}>{after}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          ) : (
                            <p className="text-xs text-text-secondary">No field-level changes recorded for this entry.</p>
                          )}
                          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-text-secondary">
                            <dt>Request</dt>
                            <dd className="break-all text-text-primary">{show(r.http_method)} {show(r.endpoint)}</dd>
                            <dt>IP address</dt>
                            <dd className="text-text-primary">{show(r.ip_address)}</dd>
                            <dt>Device</dt>
                            <dd className="break-all text-text-primary">{show(r.user_agent)}</dd>
                            {r.app_version_no && (
                              <>
                                <dt>App version</dt>
                                <dd className="text-text-primary">{r.app_version_no}</dd>
                              </>
                            )}
                          </dl>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {!loading && total > 0 && (
        <div className="flex items-center justify-between px-1 text-xs text-text-secondary">
          <p>
            <span className="font-semibold text-text-primary tabular-nums">{total.toLocaleString()}</span> entries · page{" "}
            {page} of {pages}
            {changesOnly && visible.length !== rows.length && <> · {rows.length - visible.length} page views hidden on this page</>}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="h-8 px-3 rounded-lg border border-border-grey font-semibold disabled:opacity-40 hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
              className="h-8 px-3 rounded-lg border border-border-grey font-semibold disabled:opacity-40 hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
