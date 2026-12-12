import { apiRequest } from './apiHandler';

// Team-wide aggregations and large result sets are far heavier than per-user
// calls and can exceed the default 30s timeout. Give them more headroom.
// (Real fix belongs on the backend query; this just avoids premature aborts.)
const HEAVY_TIMEOUT = 90000;

export const getAttendanceDetails = async (date?: string) => {
  return apiRequest(`/dashboard/attendance${date ? `?date=${date}` : ''}`, 'GET');
};

export const getWorkSchedule = async (date?: string) => {
  return apiRequest(`/dashboard/work-schedule${date ? `?date=${date}` : ''}`, 'GET');
};

export const getLeaveAnalytics = async (year?: number) => {
  return apiRequest(
    `/dashboard/leave-analytics?year=${year || new Date().getFullYear()}`, 
    'GET'
  );
};

export const getWorkHourTrends = async (month?: string) => {
  return apiRequest(
    `/dashboard/work-hour-trends${month ? `?month=${month}` : ''}`, 
    'GET'
  );
};

export const getTeamAttendanceDetails = async (
  date?: string,
  month?: number,
  year?: number,
  employeeId?: number
) => {
  const queryParams = new URLSearchParams();
  if (date) queryParams.append('date', date);
  if (month) queryParams.append('month', String(month));
  if (year) queryParams.append('year', String(year));
  if (employeeId) queryParams.append('employee_id', String(employeeId));

  const query = queryParams.toString();
  return apiRequest(
    `/dashboard/teamAttendance${query ? `?${query}` : ''}`, 
    'GET',
    undefined,
    HEAVY_TIMEOUT
  );
};

export const getTeamLeaveAnalytics = async (year?: number, employeeId?: number) => {
  const queryParams = new URLSearchParams();
  queryParams.append('year', String(year || new Date().getFullYear()));
  if (employeeId) queryParams.append('employee_id', String(employeeId));
  return apiRequest(
    `/dashboard/teamLeaveAnalytics?${queryParams.toString()}`, 
    'GET',
    undefined,
    HEAVY_TIMEOUT
  );
};

export const getTeamViolationAnalytics = async (year?: number, employeeId?: number) => {
  const queryParams = new URLSearchParams();
  queryParams.append('year', String(year || new Date().getFullYear()));
  if (employeeId) queryParams.append('employee_id', String(employeeId));
  return apiRequest(
    `/dashboard/teamViolationAnalytics?${queryParams.toString()}`, 
    'GET',
    undefined,
    HEAVY_TIMEOUT
  );
};

export const getWeeklyViolationSummary = async (weekstart: string, weekend: string, employeeId?: number) => {
  const queryParams = new URLSearchParams({ weekstart, weekend });
  if (employeeId) queryParams.append('employee_id', String(employeeId));
  return apiRequest(
    `/dashboard/weekly_violation_summary?${queryParams.toString()}`,
    'GET'
  );
};

export const getWeeklyViolationDetail = async (summaryId: number, filter: string, limit: number = 10000) => {
  return apiRequest(
    `/dashboard/weekly_violation_summary/${summaryId}?filter=${filter}&limit=${limit}`,
    'GET',
    undefined,
    HEAVY_TIMEOUT
  );
};

export const getReportAttendance = async (params: {
  employee_ids: number;
  from_date: string;
  to_date: string;
  limit?: number;
  offset?: number;
}) => {
  const query = new URLSearchParams({
    employee_ids: String(params.employee_ids),
    from_date: params.from_date,
    to_date: params.to_date,
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  return apiRequest(`/report/attendance?${query}`, 'GET');
};

export const getTeamReportAttendance = async (params: {
  manager_id: number;
  from_date: string;
  to_date: string;
  limit?: number;
  offset?: number;
}) => {
  const query = new URLSearchParams({
    manager_id: String(params.manager_id),
    from_date: params.from_date,
    to_date: params.to_date,
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  return apiRequest(`/report/attendance?${query}`, 'GET');
};

export const exportTeamAttendance = async (
  kpi?: string,
  date?: string,
  format?: 'xlsx' | 'json',
  employeeId?: number
) => {
  const queryParams = new URLSearchParams();
  queryParams.append('kpi', kpi || 'all');
  if (date) queryParams.append('date', date);
  if (format) queryParams.append('format', format);
  if (employeeId) queryParams.append('employee_id', String(employeeId));

  const query = queryParams.toString();
  return apiRequest(
    `/dashboard/teamAttendance/export${query ? `?${query}` : ''}`,
    'GET',
    undefined,
    HEAVY_TIMEOUT,
    format === 'json' ? 'json' : 'blob'
  );
};

/**
 * Leave requests of the logged-in manager's team that overlap a date range
 * (GET /employeeLeave/team/all). Every status is returned: pending, approved
 * and rejected. `page` is 1-based, as the endpoint expects.
 */
export const getTeamLeaves = async (params: {
  from_date: string;
  to_date: string;
  employee_id?: number;
  limit?: number;
  page?: number;
}) => {
  const query = new URLSearchParams({
    from_date: params.from_date,
    to_date: params.to_date,
    limit: String(params.limit ?? 200),
    offset: String(params.page ?? 1),
  });
  if (params.employee_id) query.append('employee_id', String(params.employee_id));
  return apiRequest(`/employeeLeave/team/all?${query.toString()}`, 'GET');
};
