"use client";
import * as React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowPathIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import {
  getAllDevices,
  getDeviceMonitoring,
  type DeviceHealth,
  type DeviceMonitoringResponse,
  type DeviceMonitoringRow,
} from "@/src/lib/monitoringApiHandler";
import { ExportButton } from "../dashboard/export/ExportButton";
import type { ExportColumn } from "../dashboard/export/DashboardExcelExporter";

/**
 * Device Monitoring (CHX-14).
 *
 * One screen to answer "are punches reaching Chronexa?": every biometric
 * device's last contact, last punch received and last successful sync, plus
 * the ingestion jobs. Devices are flagged stale / offline from thresholds the
 * backend returns. Refreshes every minute.
 *
 * Needs GET /device/monitoring (docs/BACKEND_CHANGES_CHX.md, CHX-14). Until
 * that ships, the page lists the registered devices and says so.
 */

const REFRESH_MS = 60_000;

const HEALTH: Record<DeviceHealth, { label: string; color: string; bg: string; rank: number }> = {
  offline: { label: "Offline", color: "#B91C1C", bg: "#FEE2E2", rank: 0 },
  stale: { label: "Stale", color: "#B45309", bg: "#FEF3C7", rank: 1 },
  online: { label: "Online", color: "#047857", bg: "#D1FAE5", rank: 2 },
  disabled: { label: "Disabled", color: "#475569", bg: "#F1F5F9", rank: 3 },
};

function ago(iso: string | null | undefined, now: number): string {
  if (!iso) return "Never";
  const t = new Date(iso).getTime();
  if (isNaN(t)) return "—";
  const mins = Math.max(Math.round((now - t) / 60_000), 0);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h ${mins % 60} min ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days !== 1 ? "s" : ""} ago`;
}

const fmt = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";

export default function DeviceMonitoringPage() {
  const [data, setData] = useState<DeviceMonitoringResponse | null>(null);
  const [fallback, setFallback] = useState<DeviceMonitoringRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<DeviceHealth | "all">("all");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getDeviceMonitoring();
      setData(res);
      setFallback(null);
    } catch (err: any) {
      if (err?.response?.status === 404) {
        // Monitoring API not deployed yet: show the device register instead.
        try {
          const list: any = await getAllDevices();
          setFallback(
            (Array.isArray(list?.data) ? list.data : []).map((d: any) => ({
              device_id: d.device_id,
              device_no: String(d.device_no ?? ""),
              device_name: String(d.device_name ?? ""),
              device_status: Boolean(d.device_status),
              last_seen_at: null,
              last_punch_at: null,
              last_sync_at: null,
              punches_today: 0,
              health: d.device_status ? "online" : "disabled",
            }))
          );
          setData(null);
        } catch (e) {
          console.error("Failed to load devices:", e);
          setError("Could not load devices. Try again.");
        }
      } else {
        console.error("Failed to load device monitoring:", err);
        setError("Could not load device monitoring. Try again.");
      }
    } finally {
      setLoading(false);
      setNow(Date.now());
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const live = !!data;
  const devices = useMemo(() => data?.data ?? fallback ?? [], [data, fallback]);

  const summary = useMemo(() => {
    const s = { total: devices.length, online: 0, stale: 0, offline: 0, disabled: 0 };
    for (const d of devices) s[d.health]++;
    return s;
  }, [devices]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices
      .filter((d) => (filter === "all" || d.health === filter))
      .filter((d) => !q || [d.device_no, d.device_name, d.location ?? ""].some((v) => v.toLowerCase().includes(q)))
      // Problems first, then by name.
      .sort((a, b) => HEALTH[a.health].rank - HEALTH[b.health].rank || a.device_name.localeCompare(b.device_name));
  }, [devices, filter, search]);

  const exportColumns: ExportColumn[] = [
    { header: "Device No", key: "device_no", width: 12 },
    { header: "Device", key: "device_name", width: 26 },
    { header: "Location", key: "location", width: 22 },
    { header: "Health", key: "health", width: 10 },
    { header: "Last Seen", key: "last_seen", width: 18 },
    { header: "Last Punch", key: "last_punch", width: 18 },
    { header: "Last Sync", key: "last_sync", width: 18 },
    { header: "Punches Today", key: "punches_today", width: 14 },
    { header: "Last Error", key: "last_error", width: 40 },
  ];
  const exportData = visible.map((d) => ({
    device_no: d.device_no,
    device_name: d.device_name,
    location: d.location ?? "",
    health: HEALTH[d.health].label,
    last_seen: fmt(d.last_seen_at),
    last_punch: fmt(d.last_punch_at),
    last_sync: fmt(d.last_sync_at),
    punches_today: d.punches_today,
    last_error: d.last_error ?? "",
  }));

  const tiles: Array<{ key: DeviceHealth | "all"; label: string; value: number; color: string }> = [
    { key: "all", label: "Devices", value: summary.total, color: "#0078D4" },
    { key: "online", label: "Online", value: summary.online, color: HEALTH.online.color },
    { key: "stale", label: "Stale", value: summary.stale, color: HEALTH.stale.color },
    { key: "offline", label: "Offline", value: summary.offline, color: HEALTH.offline.color },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="bg-accent rounded-[10px] shadow-card p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3 px-1">
          <div>
            <h5 className="text-lg font-bold text-text-primary">Device Monitoring</h5>
            <p className="text-xs text-text-secondary">
              {live
                ? `Updated ${ago(data!.generated_at, now)} · stale after ${data!.stale_after_minutes} min, offline after ${data!.offline_after_minutes} min without contact`
                : "Biometric devices and punch sync to Chronexa"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="h-9 px-3 flex items-center gap-2 rounded-lg border border-border-accent shadow-button text-sm font-semibold text-text-secondary hover:text-text-primary disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowPathIcon className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <ExportButton data={exportData} columns={exportColumns} meta={{ title: "Device Monitoring", filters: {} }} />
          </div>
        </div>

        {!live && !loading && fallback && (
          <p className="mx-1 rounded-lg bg-[#FEF3C7] px-3 py-2 text-xs text-[#92400E]">
            Live health isn&apos;t available yet. The server doesn&apos;t record device contact or sync runs, so this list
            only shows each device&apos;s enabled/disabled setting. It will show online, stale and offline once the
            monitoring backend change (CHX-14) is deployed.
          </p>
        )}

        {/* Summary tiles double as filters */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {tiles.map((t) => {
            const active = filter === t.key;
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(active && t.key !== "all" ? "all" : t.key)}
                className={`text-left bg-background rounded-[10px] shadow-card p-3 flex flex-col gap-1 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active ? "ring-2 ring-offset-1" : "hover:brightness-95"
                }`}
                style={{ "--tw-ring-color": t.color } as React.CSSProperties}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: t.color }}>
                  {t.label}
                </span>
                <span className="text-2xl font-medium text-text-primary tabular-nums">
                  {live || t.key === "all" ? t.value : "—"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Jobs */}
      {live && data!.jobs && data!.jobs.length > 0 && (
        <div className="bg-accent rounded-[10px] shadow-card p-4 flex flex-col gap-3">
          <h6 className="text-sm font-bold text-text-primary px-1">Sync jobs</h6>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {data!.jobs.map((j) => {
              const failed = j.last_status === "failed";
              return (
                <div key={j.name} className="bg-background rounded-[10px] p-3 flex flex-col gap-1 border-l-4"
                  style={{ borderColor: failed ? HEALTH.offline.color : j.last_status === "running" ? "#0078D4" : HEALTH.online.color }}>
                  <p className="text-sm font-semibold text-text-primary">{j.name}</p>
                  <p className="text-xs text-text-secondary">
                    Last success: <span className="text-text-primary">{ago(j.last_success_at, now)}</span>
                    {" · "}last run {ago(j.last_run_at, now)}
                  </p>
                  {failed && j.last_error && (
                    <p className="text-xs text-[#B91C1C] break-words">{j.last_error}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Device list */}
      <div className="bg-accent rounded-[10px] shadow-card p-4 flex flex-col gap-3">
        <div className="relative w-full sm:w-72 px-1">
          <MagnifyingGlassIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary pointer-events-none" />
          <input
            aria-label="Search devices"
            placeholder="Search device or location…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-full border border-border-grey bg-transparent pl-9 pr-4 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-primary"
          />
        </div>
        <div className="overflow-auto max-h-[60vh] rounded-lg border border-border-accent scrollbar-hide">
          {loading && devices.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
              <p className="text-sm text-text-secondary font-medium">Loading devices…</p>
            </div>
          ) : error ? (
            <p className="py-16 text-center text-sm text-text-secondary">{error}</p>
          ) : visible.length === 0 ? (
            <p className="py-16 text-center text-sm text-text-secondary">No devices match these filters.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-accent z-10 border-b border-border-accent">
                <tr className="text-text-secondary text-[11px] uppercase tracking-wider font-semibold">
                  <th className="px-4 py-3 text-left">Device</th>
                  <th className="px-4 py-3 text-left">Health</th>
                  <th className="px-4 py-3 text-left">Last Seen</th>
                  <th className="px-4 py-3 text-left">Last Punch Received</th>
                  <th className="px-4 py-3 text-left">Last Sync</th>
                  <th className="px-4 py-3 text-right">Punches Today</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((d) => {
                  const h = HEALTH[d.health];
                  return (
                    <tr key={d.device_id} className="border-b border-border-accent last:border-b-0 hover:bg-background transition-colors align-top">
                      <td className="px-4 py-3">
                        <p className="font-medium text-text-primary">{d.device_name || "—"}</p>
                        <p className="text-xs text-text-secondary">
                          <span className="tabular-nums">{d.device_no}</span>
                          {d.location && <> · {d.location}</>}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex h-6 items-center px-2.5 rounded-full text-xs font-semibold"
                          style={{ color: h.color, backgroundColor: h.bg }}>
                          {live ? h.label : d.device_status ? "Enabled" : "Disabled"}
                        </span>
                        {d.last_error && (
                          <p className="mt-1 text-xs text-[#B91C1C] max-w-[260px] break-words">{d.last_error}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-text-secondary" title={fmt(d.last_seen_at)}>
                        {live ? ago(d.last_seen_at, now) : "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-text-secondary" title={fmt(d.last_punch_at)}>
                        {live ? ago(d.last_punch_at, now) : "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap" title={fmt(d.last_sync_at)}>
                        <span className={d.last_sync_status === "failed" ? "text-[#B91C1C] font-semibold" : "text-text-secondary"}>
                          {live ? ago(d.last_sync_at, now) : "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-text-primary">{live ? d.punches_today : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
