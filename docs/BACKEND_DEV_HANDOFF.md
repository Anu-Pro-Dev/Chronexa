# Chronexa: backend handoff for the PCP action tracker (CHX)

**For:** backend developer (`Chronexa-aldar-be`, branch `main`) · **Date:** 12 Dec 2026

All database changes are **already applied** on the database below. You don't need to run any SQL. Point the backend at it, pull the schema with Prisma, and make the code changes in §3.

---

## 1. Database connection

A copy of **production** (backup of 11 Dec 2026 16:24) with every CHX database change applied.

| | |
|---|---|
| Instance | `WIN-A3U73NKUT4K\CHRONEXA_DEV` (SQL Server 2025) |
| Host / port | `160.25.62.77` : **1435** |
| Database | `Chronexa` |
| Username | `sa` |
| Password | `Chronexa@2027` |

**`.env`:**

```env
DATABASE_URL="sqlserver://160.25.62.77:1435;database=Chronexa;user=sa;password=Chronexa@2027;encrypt=true;trustServerCertificate=true"
```

> ⚠️ **Port 1435 isn't reachable from outside yet.** IT still has to forward public port 1435 to the server, the same way 1433 is forwarded. Until then, connect from the server itself, or from its network with `100.121.166.62:1435` in the URL. Port 1433 is a different (old) instance; don't use it.
>
> ⚠️ It contains production data. Don't share this file outside the team, and don't point production at it.

---

## 2. Pull the schema

```bash
npx prisma db pull     # reads the new tables/columns into prisma/schema.prisma
npx prisma generate
```

Review the `schema.prisma` diff before committing (`db pull` rewrites the file). These are the new items it should bring in:

| Table | New |
|---|---|
| `sec_roles` | `org_wide_team_flag` (bit, default 0). 1 on role 18 "Asteco Colliers Admin" and on the new role **"AC Super Admin"** |
| `audit_log` | `action`, `entity`, `record_id`, `target_employee_id`, `old_values`, `new_values`, `reason` |
| `devices` | `location_name`, `last_seen_at`, `last_punch_at`, `last_sync_at`, `last_sync_status`, `last_error` |
| `job_run_log` | new table: one row per job run (name, start, finish, status, error) |
| `attendance_settings` | new table: `TEAM_INCLUDE_MANAGER` = 1, `TEAM_SCOPE` = `DIRECT` |
| `attendance_default_schedule` | new table: the default late/early rule with effective dates (used by the database only) |
| `chx_object_backup` | backup of the changed procedures and roles (don't map in code) |

**Stored procedures** don't come through Prisma. These changed, and stay backward compatible:

| Procedure | Change |
|---|---|
| `Get_Team_Attendance` | new optional parameter **`@EmployeeID INT`** (one team member) |
| `Get_Team_Attendance_Drilldown` | new optional parameter **`@EmployeeID INT`**. New **`EmployeeID`** column (2nd column). `@Kpi` also accepts the sheet names and `all` |
| `Populate_Employee_Daily_Report` | late/early now come from each employee's **schedule**, with effective dates. Results are unchanged until schedules are assigned. No backend change needed |

**Data already changed on this database:**
- **Mohamed Zouaoui (11646)** has moved from role 18 to the new role **"AC Super Admin"** (all verticals).
- **Role 18** now covers **VA, AE and PM** only. Arjun Rajasekaran and Gladys Brion are on it.
- Both roles can **view, create and edit** Schedules, Weekly Schedule and Monthly Schedule.

---

## 3. Code changes needed

| # | Tracker | Priority | Change |
|---|---|---|---|
| 1 | CHX-16/18 | 🔴 **First** | Org-wide roles come from the flag, not role 18 |
| 2 | CHX-04 | 🔴 Critical | Employee filter on the team dashboard |
| 3 | CHX-09 | 🔴 Critical | Email jobs must use the database's late/early minutes |
| 4 | CHX-15/22 | 🔴 Critical | Company/vertical scoping in 6 controllers |
| 5 | CHX-14 | 🔴 Critical | Device monitoring endpoint, sync updates, alerts |
| 6 | CHX-21 | 🟠 High | Audit log records what changed |
| 7 | CHX-01 | 🟡 | Drill-down: pass `employee_id` only |
| 8 | CHX-07, 30 | 🟡 | Team leave scope, 14:30 email time |

### 3.1 CHX-16/18: org-wide roles (do this first)

`src/utils/rbac.util.ts` hardcodes `ORG_WIDE_TEAM_ROLE_ID = 18`. On this database Mohamed is **no longer on role 18**, so until this change he loses the org-wide team view.

- Treat a user as org-wide if **any** of their roles has `sec_roles.org_wide_team_flag = 1`.
- `getOrgWideTeamOrgIds` returns the organizations under that role's `parent_ids`.
- Don't hardcode the new role's id (it's 2020 here and will differ on production).

**Test:**
- Mohamed sees all six verticals.
- Arjun sees VA, AE and PM, and gets 403 for ICS, FM or ECSS.

### 3.2 CHX-04: the employee filter is ignored

Every team endpoint in `src/controllers/dashboard.controller.ts` does `const sessionID = req.user.id || employee_id;`. Since `req.user.id` is always set, `employee_id` is never used.

1. Keep `sessionID = req.user.id`.
2. If `employee_id` is sent, check it is in the caller's team (`getSubordinateEmployeeIds`, or the org-wide set). Otherwise return **403**.
3. Pass it on as `@EmployeeID`:

```ts
EXEC Get_Team_Attendance @sessionID = ${String(sessionID)}, @Requestdate = ${requestDate},
     @RequestYear = ${requestYear}, @Section = N'kpi', @EmployeeID = ${employeeId ?? null}

EXEC dbo.Get_Team_Attendance_Drilldown @sessionID = ${String(sessionID)}, @Requestdate = ${requestDate},
     @Kpi = ${spKpi}, @EmployeeID = ${employeeId ?? null}
```

Apply this to `teamAttendance`, `teamLeaveAnalytics`, `teamViolationAnalytics`, `exportTeamAttendance` (xlsx and json) and both `weekly_violation_summary` endpoints.

**Test:**
- Pick one employee: the tiles show Workforce 1, and the export contains only that person.
- Someone outside the team returns 403.
- With no `employee_id`, the results are the same as today.

### 3.3 CHX-09: email jobs hardcode 08:30

- `src/jobs/dailyAttendanceReportExcelJob.ts:13-14` (`LATE_CHECKIN_HOUR = 8`, `LATE_CHECKIN_MINUTE = 30`)
- `src/jobs/weeklyAttendanceReportExcelJob.ts:23` (`LATE_THRESHOLD_MINUTES = 510`)
- Early-out uses 17:30 in both jobs.

Remove the constants and use `sp_employee_daily_report.LateMinutes` / `EarlyOutMinutes` (`HH:MM`, or blank when not late or early). The database already works these out from each employee's schedule. The frontend exports already do the same (`attendanceTiming.ts` in the frontend repo).

**Test:** punch-in at 09:00 → not late, 09:01 → 1 minute late. The email, the dashboard and the Excel download show the same counts.

### 3.4 CHX-15 / CHX-22: company/vertical scoping

These controllers don't apply `getAllowedOrgs`, so the API returns or changes other companies' data:

- `open_location.controller.ts`
- `employeeSchedules.controller.ts`: **a scoped admin can assign shifts to anyone**, and shifts now change late/early
- `dailyEmployeeAttendanceDetails.controller.ts`
- `devices.controller.ts`
- `OrganizationUserInsights.controller.ts`
- `dashboard.controller.ts`: see 3.2

**Change:**
- **Lists:** filter by `getAllowedOrgs(req)`.
- **Create, update and delete:** check the target's organization and return 403 if it isn't allowed.
- **Bulk schedule assignment:** check each employee and return a clear message for each one that fails.

**Test:** with one user per entity, lists show only their entities, and changing another entity's record returns 403.

### 3.5 CHX-14: device monitoring

The frontend page **Devices → Device Monitoring** calls `GET /device/monitoring`. Until that endpoint exists, the page falls back to the device list.

1. The punch sync (BioStar ingestion) updates the new `devices` columns on every run.
2. Every job (`src/jobs/*`, sync, daily report) writes a row to `job_run_log`.
3. Until (1) exists, `last_punch_at` can be calculated: `MAX(transaction_time)` from `employee_event_transactions`, grouped by device.
4. New endpoint, for Admin and support roles only:

```json
{ "success": true, "generated_at": "…", "stale_after_minutes": 30, "offline_after_minutes": 120,
  "summary": { "total": 42, "online": 38, "stale": 3, "offline": 1, "disabled": 0 },
  "data": [ { "device_id": 7, "device_no": "BS-014", "device_name": "HQ Lobby", "location": "HQ",
              "device_status": true, "last_seen_at": "…", "last_punch_at": "…", "last_sync_at": "…",
              "last_sync_status": "success", "last_error": null, "punches_today": 214, "health": "online" } ],
  "jobs": [ { "name": "BioStar sync", "last_run_at": "…", "last_success_at": "…", "last_status": "success", "last_error": null } ] }
```

   `health` is worked out in this order:
   - `disabled` if `device_status = 0`
   - otherwise `offline` if last seen is older than `offline_after_minutes`
   - otherwise `stale` if older than `stale_after_minutes`
   - otherwise `online`

   Keep both thresholds in App Settings.
5. **Alerts:** a cron every 10 minutes emails the support owners. Send one email when a device goes stale or offline, or a job fails, and one when it recovers. Don't repeat an alert while the problem continues.

### 3.6 CHX-21: audit log

The frontend page **Settings → Audit Log** calls `GET /audit-log/all`.

**Current problems** (`src/middlewares/audit.middleware.ts`):
- It takes the user from the body, a header or the query, not the login token.
- It records only the request, not what changed.

**Change:**
1. Take the actor from `req.user.id` only.
2. Add a helper, `auditChange({ req, action, entity, recordId, targetEmployeeId, before, after, reason })`. Save only the fields that changed. Call it from:
   - manual punches and missing movements: create, edit, approve, reject (with remarks)
   - leaves and permissions: approve, reject, cancel
   - employee, group and organization schedules and rosters
   - roles and privileges
   - employee master changes: manager, organization, active flag
3. `GET /audit-log/all`:
   - add filters `target_employee_id`, `action`, `entity` and `changes_only=true` (excludes GET)
   - return `actor_name` and `target_employee_name`
   - `offset` is 1-based
   - allow only Admin and super-admin roles

**Row the page expects:**

```json
{ "id": "…", "created_at": "…", "employee_id": "19133", "actor_name": "…",
  "action": "APPROVE", "entity": "employee_manual_transactions", "record_id": "88412",
  "target_employee_id": 18522, "target_employee_name": "…",
  "old_values": { "transaction_status": "PENDING" }, "new_values": { "transaction_status": "APPROVED" },
  "reason": "…", "http_method": "PUT", "endpoint": "…", "response_status": 200, "is_success": true }
```

### 3.7 CHX-01: KPI drill-down

The frontend calls `GET /dashboard/teamAttendance/export?format=json&kpi=<key>&date=YYYY-MM-DD[&employee_id=<id>]`. The database side is done. The only change is passing `@EmployeeID` (3.2). The Excel builder ignores the extra `EmployeeID` column.

### 3.8 Smaller items

- **CHX-07, Team Leave widget** (`GET /employeeLeave/team/all`):
  - use `getSubordinateEmployeeIds` instead of `manager_id = req.body.id`
  - allow `limit` up to 500
- **CHX-30:** `dailyAttendanceReportExcelJob.ts` runs at **14:35**, but the tracker says **14:30**. Confirm the time, update `SCHEDULE_CRON` and `DUE_AT_UTC_MINUTES` together, and log each run to `job_run_log`.
- **CHX-06 / CHX-19:** no code change. These are switched in the `attendance_settings` table once PCP decides.

---

## 4. Order

1. 3.1 and 3.2 (small; 3.1 first, because roles have already moved on this database)
2. 3.3 and 3.4
3. 3.5 and 3.6
4. 3.7 and 3.8

**For production:** the release goes together with the database scripts, which the frontend team runs. Tell them when the release is ready.
