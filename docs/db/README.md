# CHX database scripts: production run order

Run these in the **Chronexa** database, in SSMS (F5) or with `sqlcmd -b -I -i <file>`. Take a backup first.

Built and tested against the **production backup of 11 Dec 2026 16:24** (restored as `WIN-A3U73NKUT4K\CHRONEXA_DEV` → `Chronexa`). Scripts 01, 02 and 03 are applied there.

| # | Script | When | Changes data? | Time |
|---|---|---|---|---|
| 1 | `01_chx_db_changes.sql` | Now | Schema and procedures only. Attendance results stay the same (tested: 41,028 report rows and 38 dashboard results identical) | ~30 s |
| 2 | `03_chx10_regenerate_daily_report.sql` | Right after step 1. Range agreed for CHX-10: **1 Oct 2026 → today** (already set in the script) | Rebuilds `sp_employee_daily_report` for those days | ~7 s per day, about 9 min for 72 days |
| 3 | `02_chx_roles.sql` | **With** the backend release that reads `sec_roles.org_wide_team_flag`. Set `@BackendReadsOrgWideFlag = 1` at the top | Roles and privileges (CHX-16/18/22). Saves the previous state first | Seconds |
| 4 | `04_chx26_work_location_export.sql` | Any time (read only) | No | Seconds |
| — | `05_chx_menu_submodules.sql` | **Not needed on production**: the two menu entries already exist there (45, 46). Safe to run anyway; it changes nothing | Menu only | Seconds |
| — | `98_rollback_chx_roles.sql` | Only to undo step 3 | Restores role 18, Mohamed's role and the scheduling rights; deletes "AC Super Admin" | Seconds |
| — | `99_rollback_chx_db_changes.sql` | Only to undo step 1 (run 98 first if step 3 ran) | Restores the 3 procedures exactly | Seconds |

**Transaction log:** script 03 writes a lot of log. In FULL recovery, take a log backup first and make sure the log drive has room. On the dev copy, the log filled the disk with the year-long range. Script 03 calls the procedure once per day, and each day commits on its own. It can run while the app is in use; run it outside working hours if possible. If it's interrupted, run it again: it's safe to repeat.

## What 01 does
- **Pre-checks.** It stops without changing anything if:
  - it isn't running in `Chronexa`
  - schedules NORMAL and FRIDAY don't give today's 09:00/16:00 and 08:30/11:30 times
  - `Populate_Employee_Daily_Report`, `Get_Team_Attendance` or `Get_Team_Attendance_Drilldown` differ from the production versions reviewed (11 Dec 2026 backup). In that case, send the current definitions for review.
- **One transaction.** If any step fails, everything is rolled back and the rest of the script is skipped. The message is `NOTHING WAS CHANGED …`. The script is safe to run again.
- **Backup.** Before changing them, it copies the current text of the procedures to `dbo.chx_object_backup`.

## Settings you can change later without code
```sql
-- CHX-06: leave the manager's own punches out of team figures
UPDATE dbo.attendance_settings SET setting_value = N'0', updated_at = GETDATE() WHERE setting_key = 'TEAM_INCLUDE_MANAGER';

-- CHX-06/19: team = full reporting line instead of direct reports
UPDATE dbo.attendance_settings SET setting_value = N'HIERARCHY', updated_at = GETDATE() WHERE setting_key = 'TEAM_SCOPE';

-- CHX-09: default rule with an effective date, e.g. 09:00 only from 1 Sep 2026, 08:30 before
--   (schedule 'NORMAL-0830' = 08:00-17:00, flexible 30, must exist first)
UPDATE dbo.attendance_default_schedule SET effective_from = '2026-09-01' WHERE rule_code = 'DEFAULT';
INSERT INTO dbo.attendance_default_schedule (rule_code, priority, schedule_id, effective_from, effective_to, remarks)
SELECT 'DEFAULT', 100, schedule_id, '1900-01-01', '2026-08-31', N'Before flexitime: late after 08:30'
FROM dbo.schedules WHERE RTRIM(schedule_code) = 'NORMAL-0830';
```
Per-employee and per-group rules don't need SQL. Assign a schedule in **Scheduling** (weekly/monthly schedule, or a group or organization schedule) with from and to dates. The daily report applies it from the next processing run. Regenerate past days with script 03.
