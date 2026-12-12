import { apiRequest } from './apiHandler';

// ─────────────────────────────────────────────────────────────────────────────
// Audit history (CHX-21) and device monitoring (CHX-14).
// Contracts the backend must meet are documented in
// docs/BACKEND_CHANGES_CHX.md (sections CHX-21 and CHX-14).
// ─────────────────────────────────────────────────────────────────────────────

export interface AuditLogEntry {
  id: string;
  /** Who did it (the acting user). */
  employee_id: string;
  event_type: string;
  description: string | null;
  http_method: string | null;
  endpoint: string | null;
  response_status: number | null;
  ip_address: string | null;
  user_agent: string | null;
  is_success: boolean | null;
  created_at: string;
  app_version_no: string | null;
  // ── Added by the CHX-21 backend change. Optional until it ships. ──
  actor_name?: string | null;
  action?: string | null; // CREATE | UPDATE | DELETE | APPROVE | REJECT
  entity?: string | null; // e.g. employee_manual_transactions
  record_id?: string | null;
  target_employee_id?: number | null;
  target_employee_name?: string | null;
  old_values?: Record<string, unknown> | string | null;
  new_values?: Record<string, unknown> | string | null;
  reason?: string | null;
}

export interface AuditLogQuery {
  employee_id?: string;
  target_employee_id?: string;
  action?: string;
  entity?: string;
  /** Exclude read-only requests (GET/OPTIONS) server-side. */
  changes_only?: boolean;
  start_date?: string; // ISO
  end_date?: string; // ISO
  limit?: number;
  page?: number; // 1-based
}

export const getAuditLogs = async (q: AuditLogQuery) => {
  const params = new URLSearchParams();
  Object.entries({ ...q, offset: q.page ?? 1, page: undefined }).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') params.append(k, String(v));
  });
  return apiRequest(`/audit-log/all?${params.toString()}`, 'GET');
};

export type DeviceHealth = 'online' | 'stale' | 'offline' | 'disabled';

export interface DeviceMonitoringRow {
  device_id: number;
  device_no: string;
  device_name: string;
  location?: string | null;
  device_status: boolean;
  /** Last time the device itself was reached (heartbeat / poll). */
  last_seen_at: string | null;
  /** Last punch that reached Chronexa from this device. */
  last_punch_at: string | null;
  /** Last successful device -> server -> Chronexa sync run. */
  last_sync_at: string | null;
  last_sync_status?: 'success' | 'failed' | null;
  last_error?: string | null;
  punches_today: number;
  health: DeviceHealth;
}

export interface DeviceMonitoringResponse {
  success: boolean;
  generated_at: string;
  stale_after_minutes: number;
  offline_after_minutes: number;
  summary: Record<DeviceHealth, number> & { total: number };
  data: DeviceMonitoringRow[];
  /** Ingestion jobs (BioStar sync, Populate_Employee_Daily_Report, ...). */
  jobs?: Array<{
    name: string;
    last_run_at: string | null;
    last_success_at: string | null;
    last_status: 'success' | 'failed' | 'running' | null;
    last_error?: string | null;
  }>;
}

export const getDeviceMonitoring = async (): Promise<DeviceMonitoringResponse> =>
  apiRequest('/device/monitoring', 'GET');

/** Plain device list: the fallback while /device/monitoring does not exist. */
export const getAllDevices = async () => apiRequest('/device/all?limit=1000&offset=1', 'GET');
