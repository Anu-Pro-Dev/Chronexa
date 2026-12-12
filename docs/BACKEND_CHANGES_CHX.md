# Chronexa: backend changes for the PCP action tracker (CHX)

**For:** backend developer (`Chronexa-aldar-be`) · **From:** frontend (`Chronexa`, branch `optimized_code`) · **Date:** 12 Dec 2026

The **frontend** and **database** work for the PCP action tracker is done. This document lists what is left for the **backend**. For each item it gives what the frontend now calls, what the database now provides, what the backend must change, and how to test it.

- **Database scripts:** `docs/db/`. The run order is in `docs/db/README.md`.
- **What was checked:** backend `main` at `ef5ef2c` (10 Dec), and a copy of the **production** `Chronexa` database (backup from `KHDHQ-cTAS-AP01`, 11 Dec 2026 16:24).
- **Where the database changes are applied:** the new instance in §0. Develop and test against it.

---

## 0. Database to develop against (production copy with all CHX changes)

| | |
|---|---|
| Instance | `WIN-A3U73NKUT4K\CHRONEXA_DEV` (SQL Server 2025, Standard Developer) |
| Database | `Chronexa` (production backup of 11 Dec 2026 16:24, plus scripts 01, 02 and 03) |
| Host / port | `160.25.62.77`, TCP **1435** (public), or `100.121.166.62`, TCP 1435 (server's own network) |
| Login | `sa` / `Chronexa@2027` |

**`.env` for the backend (Prisma):**

```env
DATABASE_URL="sqlserver://160.25.62.77:1435;database=Chronexa;user=sa;password=Chronexa@2027;encrypt=true;trustServerCertificate=true"
```

**SSMS / ADO.NET:**

```
Data Source=160.25.62.77,1435;Initial Catalog=Chronexa;User ID=sa;Password=Chronexa@2027;Encrypt=True;TrustServerCertificate=True
```

> ⚠️ **Port 1435 isn't reachable from outside yet.** SQL Server listens on 1435 and the Windows firewall allows it, but the router/hosting firewall in front of `160.25.62.77` only forwards 1433, which goes to the old **SQLEXPRESS** instance, not this one. Until IT forwards public 1435 to `100.121.166.62:1435`, connect from the server itself (`WIN-A3U73NKUT4K\CHRONEXA_DEV`) or from its network (`100.121.166.62,1435`).
>
> ⚠️ This is a **dev copy** that contains production data. Don't point production at it, and don't share this file outside the team. When this work is finished, replace `sa` with a dedicated app login (`db_datareader`, `db_datawriter`, `EXECUTE`) and change the `sa` password.

**State of this database (12 Dec 2026):**
- `01_chx_db_changes.sql`: applied.
- `02_chx_roles.sql`: applied. **Mohamed (11646) is now on the "AC Super Admin" role, not role 18.** Until §9 (`org_wide_team_flag`) is deployed, the backend's hardcoded role 18 check doesn't give him the org-wide team view on this database.
- `03_chx10_regenerate_daily_report.sql`: run for 1 Oct – 11 Dec 2026 (72 days, 0 failures). Late and early-out counts were unchanged for Oct and Nov. 0 days are flagged late for arrivals between 08:31 and 09:00.
- Rollback: `98_rollback_chx_roles.sql` (roles) and `99_rollback_chx_db_changes.sql` (procedures). Both were tested.

---

## 1. Summary

| ID | Item | Frontend | Database | Backend (this document) | Priority |
|---|---|---|---|---|---|
| — | Missing SQL helper functions (the 500 on Team Attendance) | — | ✅ Script 01 (production already has them, so 01 skips them there) | — | Blocker on .77 only |
| CHX-04 | Employee filter on the team dashboard | ✅ | ✅ `@EmployeeID` on both team procedures | 🔴 Check `employee_id` and pass it on (§3) | Critical |
| CHX-09 | Late after 09:00, from each employee's schedule and effective-dated | ✅ Exporters use DB `LateMinutes` | ✅ Comes from the schedule and is effective-dated | 🔴 Email jobs still hardcode 08:30 (§4) | Critical |
| CHX-10 | Regenerate past days | — | ✅ Script 03 | — | Critical |
| CHX-16/18/22 | Restricted admins and shift rights | — | ✅ Script 02 (run with this release) | 🔴 Read `org_wide_team_flag`, scope employee schedules (§8, §9) | Critical |
| CHX-15 | Company/vertical scoping on the server | — | — | 🔴 6 controllers (§8) | Critical |
| CHX-01 | KPI tile drill-down | ✅ | ✅ Procedure rewritten, counts match the tiles | 🟡 Pass `employee_id` only (§5) | High |
| CHX-21 | Audit history | ✅ New page | ✅ New columns and menu entry | 🔴 Record the changes and add API filters (§6) | High |
| CHX-14 | Device monitoring | ✅ New page | ✅ New columns, `job_run_log` and menu entry | 🔴 Endpoint, sync updates, alerts (§7) | Critical |
| CHX-06 | Is the manager counted in team metrics? | — | ✅ Setting `TEAM_INCLUDE_MANAGER` | — (set it once PCP decides) | Medium |
| CHX-07 | Team Leave widget | ✅ | — | 🟠 Use the full hierarchy (§10) | Medium |
| CHX-26 | Work-location export (FLS) | — | ✅ Script 04 (read only) | — | Critical |
| CHX-30 | 14:30 TAS email | — | — | 🟡 Runs at 14:35 (§10) | Medium |
| CHX-02, CHX-11, CHX-19 | | ✅ | ✅ | ✅ Already done | — |

---

## 2. What the database now provides (scripts 01 and 02)

You can rely on these once `01_chx_db_changes.sql` has run.

| Object | Change | Used by |
|---|---|---|
| `fn_GetTimeFormat`, `fn_GetLocationName` | Created if missing. On 11 Dec the procedures were deployed without them, which caused the **500 on `/dashboard/teamAttendance`** and also broke My Attendance and daily processing | everything |
| `Populate_Employee_Daily_Report` | Late and early are calculated from the employee's **schedule** for that day. It also fills `ScheduleID`, `schedule_in` and `schedule_out` | daily report, all reports |
| `fn_ResolveEmployeeSchedule(emp, org, type, date)` | Finds the schedule for an employee on a date. First match wins: finalized roster → employee schedule → group schedule → organization schedule → default rule. All of these have effective dates | procedure above |
| `attendance_default_schedule` | The default rule, stored as data with effective dates: HQ staff on Friday → FRIDAY (08:30 / 11:30), everyone else → NORMAL (09:00 / 16:00) | resolver |
| `Get_Team_Attendance` | New parameter **`@EmployeeID INT = NULL`**. The team now comes from `fn_GetManagerTeam` and the settings. Day flags come from `fn_AttendanceDayFlags` | `/dashboard/teamAttendance`, `teamLeaveAnalytics`, `teamViolationAnalytics` |
| `Get_Team_Attendance_Drilldown` | Production's 25 Nov version, kept, with these additions: new parameter **`@EmployeeID`**, an **`EmployeeID`** column (2nd column), `@Kpi` also accepts the sheet names and `all`, and the team comes from `fn_GetManagerTeam`. Same columns and same rows as before for every KPI (tested) | `/dashboard/teamAttendance/export` |
| `attendance_settings` | `TEAM_INCLUDE_MANAGER` = `1` and `TEAM_SCOPE` = `DIRECT` (same as today). Both procedures read them | CHX-06 |
| `audit_log` | New columns: `action`, `entity`, `record_id`, `target_employee_id`, `old_values`, `new_values`, `reason`, plus 2 indexes | §6 |
| `devices` | New columns: `location_name`, `last_seen_at`, `last_punch_at`, `last_sync_at`, `last_sync_status`, `last_error`. Plus a new **`job_run_log`** table | §7 |
| `sec_roles.org_wide_team_flag` | New column. Role 18 = 1, which matches today's behavior | §9 |
| `sec_sub_modules` | Menu entries **Audit Log** (45, Settings) and **Device Monitoring** (46, Devices), with view access for Admin. These were already in production on 11 Dec | new pages |

**Attendance results don't change when script 01 runs.** No schedules are assigned yet, so the default rule gives exactly today's results. This was tested on the production copy:
- the daily report for 4 Dec (Friday) and 10 Dec was regenerated with the old and the new procedure: all 41,028 rows identical
- the tiles, monthly violations, leave lists and drill-downs for 5 managers: identical
- **performance:** the daily procedure takes about 7–12 s per day instead of about 5 s, because of the schedule lookup. That is fine for the hourly job.

---

## 3. CHX-04: the employee filter is ignored (critical)

**Problem.** Every team endpoint in `src/controllers/dashboard.controller.ts` does:

```ts
const sessionID = req.user.id || employee_id;   // req.user.id is always set, so employee_id is never used
```

So when a manager picks one employee:
- the **export downloads the whole team**
- the tiles, leave and violation endpoints return the whole team. The frontend currently filters in the browser as a workaround.
- `weekly_violation_summary` and `weekly_violation_summary/:id` don't read `employee_id` at all.

**Change.**
1. Keep `sessionID = req.user.id`. Never replace the caller with the query parameter.
2. If `employee_id` is present, check that it belongs to the caller's team:
   - use `getSubordinateEmployeeIds([req.user.id])`, or the org-wide set for org-wide roles
   - return **403** if it doesn't belong
3. Pass it to the procedure as `@EmployeeID`:

```ts
EXEC Get_Team_Attendance @sessionID = ${String(sessionID)}, @Requestdate = ${requestDate},
     @RequestYear = ${requestYear}, @Section = N'kpi', @EmployeeID = ${employeeId ?? null}

EXEC dbo.Get_Team_Attendance_Drilldown @sessionID = ${String(sessionID)}, @Requestdate = ${requestDate},
     @Kpi = ${spKpi}, @EmployeeID = ${employeeId ?? null}
```

4. Apply this to `teamAttendance`, `teamLeaveAnalytics`, `teamViolationAnalytics`, `exportTeamAttendance` (xlsx and json) and both weekly violation summary endpoints.

**Test.**
- A manager picks employee X: the tiles show Workforce 1, and the export contains only X.
- `employee_id` of someone outside the team returns 403.
- With no `employee_id`, the results are the same as today.

---

## 4. CHX-09: the email jobs must use the database's late minutes

The database now works out late and early from each employee's schedule, and writes the result to `sp_employee_daily_report.LateMinutes` / `EarlyOutMinutes`. The frontend exports already use those values. The scheduled emails still calculate their own:

- `src/jobs/dailyAttendanceReportExcelJob.ts:13-14`: `LATE_CHECKIN_HOUR = 8`, `LATE_CHECKIN_MINUTE = 30`, used at lines 56 and 69
- `src/jobs/weeklyAttendanceReportExcelJob.ts:23`: `LATE_THRESHOLD_MINUTES = 510`
- Early-out in both jobs uses 17:30, while the database uses 16:00, or the schedule's out time.

**Change.** Use `row.LateMinutes` and `row.EarlyOutMinutes` (`HH:MM`, or blank when not late or early). Remove the constants. The frontend's `src/components/custom/modules/reports/attendanceTiming.ts` shows how. After this, the emails, dashboard and downloads all agree.

**Scheduling is now live input.** Assigning a schedule in **Scheduling** (employee, group or organization schedule, or a finalized monthly roster) now changes late and early from its from-date. So:
- the shift APIs need the scoping in §8
- they need audit entries (§6)

**Test.**
- Default rule: punch-in at 08:59 → not late, 09:00 → not late, 09:01 → 1 minute late.
- An employee assigned an 08:30 schedule from date D is late after 08:30 from D, and unchanged before D.
- The email, the dashboard and the Excel download show the same late count.

---

## 5. CHX-01: KPI drill-down

The frontend opens each of the 10 tiles in a detail window. It calls:

```
GET /dashboard/teamAttendance/export?format=json&kpi=<key>&date=YYYY-MM-DD[&employee_id=<id>]
```

The keys are `workforce`, `managers`, `checkedin`, `checkedout`, `leaves`, `absent`, `missedin`, `missedout`, `missedhrs` and `overtime`. The database side is done:
- the rewritten procedure accepts your keys
- it returns every column in `TeamAttendanceDrilldownRow` plus `EmployeeID`
- for each KPI, the number of distinct employees equals the tile

**Change:** only the `@EmployeeID` pass-through from §3. `buildTeamAttendanceWorkbookBuffer` ignores the extra `EmployeeID` column.

---

## 6. CHX-21: audit history (who changed what, and why)

**Frontend.** New page **Settings → Audit Log** (`/settings/audit-log/`). It has filters for date, the user who made the change, the affected employee, and "changes only". Each row expands to a field-by-field comparison of old and new values, and the list can be exported to Excel.

**Database.** Done: the new `audit_log` columns, indexes and menu entry (§2).

**Current backend problems** (`src/middlewares/audit.middleware.ts`):
- It records one row per request only: endpoint, status, IP. It doesn't record the affected employee, the old and new values, or the reason.
- It takes the user from `req.body.id`, a `user` header or `?employee_id`, **not from the login token**. A request can therefore name any user.
- `audit_log` has 0 rows on .77. Check that the middleware is enabled in production.

**Change.**
1. Middleware: set the actor from `req.user.id` (the login token) only.
2. Add a helper, `auditChange({ req, action, entity, recordId, targetEmployeeId, before, after, reason })`. Save only the fields that changed. Call it from:
   - manual transactions and missing movements: create, edit, approve, reject (including the approver's remarks)
   - leaves and short permissions: approve, reject, cancel
   - employee, group and organization schedules, and the weekly/monthly roster: create, edit, delete. These now drive late and early (§4).
   - `sec_roles`, `sec_user_roles`, `sec_role_privileges`: any change (CHX-18)
   - employee master edits: manager, organization, active flag
3. `GET /audit-log/all`:
   - Add filters `target_employee_id`, `action`, `entity`, and `changes_only=true` (exclude `GET` and `OPTIONS`). The page already sends them.
   - Return `actor_name` and `target_employee_name`.
   - Allow only Admin and super-admin roles.

**Response the page reads.** `offset` is 1-based.

```json
{ "success": true, "total": 1234, "hasNext": true, "data": [ {
  "id": "uuid", "created_at": "2026-12-11T09:12:03Z",
  "employee_id": "19133", "actor_name": "Mohamed Ali Zouaoui",
  "action": "APPROVE", "entity": "employee_manual_transactions", "record_id": "88412",
  "target_employee_id": 18522, "target_employee_name": "Arjun Rajasekaran",
  "old_values": { "transaction_status": "PENDING" }, "new_values": { "transaction_status": "APPROVED" },
  "reason": "Device offline, confirmed by site supervisor",
  "http_method": "PUT", "endpoint": "/employeeManualTransaction/approve/88412",
  "response_status": 200, "is_success": true, "ip_address": "10.1.2.3", "user_agent": "…"
} ] }
```

**Test.** An admin edits a punch with a reason. The Audit Log shows the user, time, action, employee, the old and new punch time, and the reason. A user without the privilege can't open the page.

---

## 7. CHX-14: device → server → app monitoring

**Frontend.** New page **Devices → Device Monitoring** (`/devices/device-monitoring/`):
- tiles: Devices / Online / Stale / Offline
- a sync-job panel
- a device table with last seen, last punch, last sync and punches today, problem devices first

It refreshes every minute. If `GET /device/monitoring` returns **404**, it shows the device list with a "live health isn't available yet" notice.

**Database.** Done: the new `devices` columns, `job_run_log` and the menu entry (§2).

**Change.**
1. The ingestion path updates the device columns on every run: `last_seen_at`, `last_punch_at`, `last_sync_at`, `last_sync_status`, `last_error`. On .77 that path is the BioStar2 DBs and `usp_LoadBioStarPunches`.
2. Every job writes a row to `job_run_log`: start, finish, status and error. That includes the cron jobs in `src/jobs/` and `Populate_Employee_Daily_Report`.
3. Until (1) exists, `last_punch_at` can be calculated: `SELECT device_id, MAX(transaction_time) FROM employee_event_transactions GROUP BY device_id`.
4. New `GET /device/monitoring`, for Admin and support roles only:

```json
{ "success": true, "generated_at": "2026-12-11T10:00:00Z",
  "stale_after_minutes": 30, "offline_after_minutes": 120,
  "summary": { "total": 42, "online": 38, "stale": 3, "offline": 1, "disabled": 0 },
  "data": [ { "device_id": 7, "device_no": "BS-014", "device_name": "HQ Lobby", "location": "HQ",
              "device_status": true, "last_seen_at": "…", "last_punch_at": "…", "last_sync_at": "…",
              "last_sync_status": "success", "last_error": null, "punches_today": 214, "health": "online" } ],
  "jobs": [ { "name": "BioStar sync", "last_run_at": "…", "last_success_at": "…", "last_status": "success", "last_error": null } ] }
```

   `health`:
   - `disabled` if `device_status = 0`
   - `offline` if `last_seen_at` is older than `offline_after_minutes`
   - `stale` if older than `stale_after_minutes`
   - otherwise `online`

   Store both thresholds in App Settings.
5. **Alerting:** a cron every 10 minutes emails the support owners. Send one email when a device goes stale or offline, or a job fails, and one when it recovers. Don't repeat an alert while the problem continues.
6. Write a short recovery and escalation procedure. The tracker asks for one.

---

## 8. CHX-15 / CHX-22: company and vertical scoping on the server

These controllers don't apply `getAllowedOrgs`, so a user can read or change data from other companies by calling the API directly:

| Controller | Risk |
|---|---|
| `open_location.controller.ts` | Open locations from every entity (named in CHX-15) |
| `employeeSchedules.controller.ts` | **A scoped admin can assign shifts to anyone.** Shifts now change late and early (§4) |
| `dailyEmployeeAttendanceDetails.controller.ts` | Attendance details from every entity |
| `devices.controller.ts` | All devices |
| `OrganizationUserInsights.controller.ts` | Insights from every entity |
| `dashboard.controller.ts` | Needs the `employee_id` check (§3) |

**Change.**
- **Lists:** filter by `getAllowedOrgs(req)`.
- **Create, update and delete:** check the target employee's or record's organization. Return 403 if not allowed.
- **Bulk schedule assignment:** check each employee. The frontend sends one request per employee and lists the ones that fail, so return a clear message per employee.

**Test.** Use one user from each entity. Lists contain only their entities. Changing another entity's record returns 403.

---

## 9. CHX-16 / CHX-18 / CHX-22: admin roles

**Database.** `02_chx_roles.sql` is **already applied on the §0 database**. On production it must run **together with this backend change**. Without the change, Mohamed would lose his org-wide team view when he moves off role 18. The script refuses to run until `@BackendReadsOrgWideFlag = 1`. What it does:
- creates a new role, **AC Super Admin**, covering all six verticals, and moves Mohamed Zouaoui (emp_no 11646) to it (CHX-18)
- limits role 18 to PM, VA and AE (parent ids 2, 4 and 6). Arjun Rajasekaran and Gladys Brion stay on it (CHX-16).
- gives both roles view, create and edit rights on Schedules, Weekly Schedule and Monthly Schedule (CHX-22)

**Backend change.** In `src/utils/rbac.util.ts`, replace the hardcoded `ORG_WIDE_TEAM_ROLE_ID = 18` with a check of `sec_roles.org_wide_team_flag = 1`, for any role the user holds. `getOrgWideTeamOrgIds` then returns the organizations under that role's `parent_ids`. Role 18 and AC Super Admin are both flagged.

- Don't hardcode the new role's id. It is created by identity: it is **2020** on the §0 database and will differ on production. Look it up by `role_name = 'AC Super Admin'`, or just use the flag.
- Add `org_wide_team_flag Boolean @default(false)` to the `sec_roles` model in `prisma/schema.prisma`, then run `prisma generate`.

**Test (both allowed and blocked actions):**
- Arjun can create, edit and assign a shift for a PM employee, and gets 403 for an ICS, FM or ECSS employee. The 403 needs §8.
- Mohamed can do both.
- Every role change appears in the Audit Log (§6).

**Open for PCP:**
- Should Gladys keep PM/VA/AE admin access?
- Should the PCP role (9) keep ECSS?

---

## 10. Smaller items

- **CHX-07: Team Leave widget** (`GET /employeeLeave/team/all`). It works today. Two changes:
  - use `getSubordinateEmployeeIds` instead of `manager_id = req.body.id`, so it shows the same team as Team Punches
  - allow `limit` up to 500
  - If PCP approves SuccessFactors, sync SF leave into `employee_leaves`, with the SF id in `leave_reference_id`. The widget then works without changes.
- **CHX-06:** no backend work. Once PCP decides, change `attendance_settings` (`docs/db/README.md`).
- **CHX-30:** `dailyAttendanceReportExcelJob.ts:757` runs at **14:35** GST, but the tracker says 14:30. Confirm the time, and update `SCHEDULE_CRON` and `DUE_AT_UTC_MINUTES` together. Write a row to `job_run_log` (§7).
- **Not used by the app, broken on .77 only (production is clean: no procedure references a missing function):** `ProcessDMR` and `Chronexa_Dashboard*` reference six functions that don't exist in `Chronexa`: `fn_GetScheduleID`, `fn_GetLate`, `fn_GetEarly`, `fn_HasPermWithTime`, `fn_IsHoliday` and `fn_IsEmployeeOnLeave`. Copies of the first five exist in `TIME_ARASCO`, `TIME_ENTAJ` or `Chronexa_FOUAD`; `fn_IsEmployeeOnLeave` doesn't exist anywhere on the server. Drop these procedures, or deploy the functions, so nobody runs them by mistake.
- **Deployment process:** the 11 Dec deploy left out its "Tier 0" (the functions). Add a check to the deploy script that fails if a procedure references a missing object (`sys.sql_expression_dependencies` where `referenced_id IS NULL`).

---

## 11. Suggested order

1. **Now:** develop against the §0 database, where 01, 02 and 03 are already applied. Deploy the backend changes for §3 (CHX-04), §4 (CHX-09 jobs) and §9 (`org_wide_team_flag`). All three are small. On production, run the DB scripts in the order in `docs/db/README.md`, together with that release.
2. **Next release:** §9 together with DB script 02, then §8 (CHX-15/22). This unblocks the CHX-24 scheduling demo.
3. **Then:** §6 (audit capture) and §7 (monitoring endpoint, sync updates, alerts).
4. **Last:** §10.
