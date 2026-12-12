/* =============================================================================
   Chronexa: CHX database changes (PCP action tracker)            01_chx_db_changes.sql
   -----------------------------------------------------------------------------
   Run in the Chronexa database, as one script (SSMS: F5, or sqlcmd -b -I -i).
   One transaction: if any step fails, everything is rolled back and the rest of
   the script is skipped (SET NOEXEC). Safe to run again.

   What it does
     0. Pre-checks: right database; schedules NORMAL / FRIDAY match today's rule;
        the three procedures being changed are the reviewed production versions
        (production backup of 11 Dec 2026).
     1. Missing helper functions: fn_GetTimeFormat, fn_GetLocationName (created only
        if missing; an existing copy is never overwritten).
     2. CHX-09  dynamic late/early from the employee's schedule, effective-dated:
        attendance_default_schedule, fn_ResolveEmployeeSchedule,
        Populate_Employee_Daily_Report.
     3. CHX-04 / 06 / 01  team procedures: attendance_settings, fn_GetManagerTeam,
        fn_AttendanceDayFlags, Get_Team_Attendance, Get_Team_Attendance_Drilldown.
     4. CHX-21  audit_log columns + indexes.
     5. CHX-14  device monitoring columns + job_run_log.
     6. CHX-16/18  sec_roles.org_wide_team_flag (role 18 keeps today's behaviour).
     7. Menu: Audit Log, Device Monitoring sub-modules + Admin privileges.
   Before changing a procedure its current text is copied to dbo.chx_object_backup
   (99_rollback_chx_db_changes.sql restores it).

   Results do NOT change when this runs: with no schedules assigned, the default
   rule reproduces today's 09:00 / 16:00 (HQ Friday 08:30 / 11:30) exactly, and
   every new setting defaults to today's behaviour.
   ============================================================================= */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET NOEXEC OFF;
GO
BEGIN TRANSACTION;
GO
-- ── 0. Pre-checks ────────────────────────────────────────────────────────────
IF DB_NAME() <> N'Chronexa'
    THROW 51000, 'Run this script in the Chronexa database.', 1;

DECLARE @msg NVARCHAR(400);
DECLARE @nIn INT, @nOut INT, @fIn INT, @fOut INT;
SELECT @nIn  = DATEDIFF(MINUTE, '00:00:00', in_time)  + ISNULL(flexible_min, 0),
       @nOut = DATEDIFF(MINUTE, '00:00:00', out_time) - ISNULL(flexible_min, 0)
FROM dbo.schedules WHERE RTRIM(schedule_code) = 'NORMAL' AND status_flag = 1;
SELECT @fIn  = DATEDIFF(MINUTE, '00:00:00', in_time)  + ISNULL(flexible_min, 0),
       @fOut = DATEDIFF(MINUTE, '00:00:00', out_time) - ISNULL(flexible_min, 0)
FROM dbo.schedules WHERE RTRIM(schedule_code) = 'FRIDAY' AND status_flag = 1;

IF @nIn IS NULL OR @fIn IS NULL
    THROW 51001, 'Active schedules NORMAL and FRIDAY must exist (they become the default rule).', 1;
IF @nIn <> 540 OR @nOut <> 960
BEGIN
    SET @msg = CONCAT('Schedule NORMAL gives late after ', @nIn, ' / early before ', @nOut,
                      ' minutes; today''s rule is 540 / 960 (09:00 / 16:00). Fix the schedule or the default rule first.');
    THROW 51002, @msg, 1;
END
IF @fIn <> 510 OR @fOut <> 690
BEGIN
    SET @msg = CONCAT('Schedule FRIDAY gives late after ', @fIn, ' / early before ', @fOut,
                      ' minutes; today''s HQ Friday rule is 510 / 690 (08:30 / 11:30).');
    THROW 51003, @msg, 1;
END

-- The procedures below are the reviewed versions with targeted edits. If the
-- server holds a different version, stop instead of overwriting unseen changes.
IF CONVERT(VARCHAR(64), HASHBYTES('SHA2_256', OBJECT_DEFINITION(OBJECT_ID('dbo.Populate_Employee_Daily_Report'))), 2) <> '616F8C51E26B6E9FC2AEF2C6CDAD2F9BB1151E7B2B362A84B1CAB84A3C7F879F'
   AND OBJECT_DEFINITION(OBJECT_ID('dbo.Populate_Employee_Daily_Report')) NOT LIKE '%revised by 01_chx_db_changes.sql%'
    THROW 51004, 'Populate_Employee_Daily_Report differs from the reviewed version (11 Dec 2026). Send the current definition for review before running.', 1;
IF CONVERT(VARCHAR(64), HASHBYTES('SHA2_256', OBJECT_DEFINITION(OBJECT_ID('dbo.Get_Team_Attendance'))), 2) <> 'FD908C94074660D6574C7D5FCF15C5498C051ABA27805C46E73F3AFA1EA0C458'
   AND OBJECT_DEFINITION(OBJECT_ID('dbo.Get_Team_Attendance')) NOT LIKE '%Revised by 01_chx_db_changes.sql%'
    THROW 51005, 'Get_Team_Attendance differs from the reviewed version (11 Dec 2026). Send the current definition for review before running.', 1;
IF CONVERT(VARCHAR(64), HASHBYTES('SHA2_256', OBJECT_DEFINITION(OBJECT_ID('dbo.Get_Team_Attendance_Drilldown'))), 2) <> '2519C316EABF4C2861707F378E65E260DD9252AF2160EB99BDB092FAB512B105'
   AND OBJECT_DEFINITION(OBJECT_ID('dbo.Get_Team_Attendance_Drilldown')) NOT LIKE '%Revised by 01_chx_db_changes.sql%'
    THROW 51006, 'Get_Team_Attendance_Drilldown differs from the reviewed version (25 Nov 2026). Send the current definition for review before running.', 1;
PRINT '0. Pre-checks passed.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
IF OBJECT_ID('dbo.chx_object_backup') IS NULL
    CREATE TABLE dbo.chx_object_backup (
        backup_id     INT IDENTITY(1,1) PRIMARY KEY,
        object_name   SYSNAME        NOT NULL,
        definition    NVARCHAR(MAX)  NULL,
        script_name   VARCHAR(100)   NOT NULL,
        backed_up_at  DATETIME       NOT NULL DEFAULT GETDATE(),
        backed_up_by  SYSNAME        NOT NULL DEFAULT SUSER_SNAME()
    );

-- Keep the first (pre-change) copy only, so a re-run does not overwrite it.
INSERT INTO dbo.chx_object_backup (object_name, definition, script_name)
SELECT o.name, OBJECT_DEFINITION(o.object_id), '01_chx_db_changes'
FROM sys.objects o
WHERE o.name IN ('Populate_Employee_Daily_Report', 'Get_Team_Attendance', 'Get_Team_Attendance_DrillDown')
  AND o.schema_id = SCHEMA_ID('dbo')
  AND NOT EXISTS (SELECT 1 FROM dbo.chx_object_backup b
                  WHERE b.object_name = o.name AND b.script_name = '01_chx_db_changes');
PRINT '   Current procedure definitions saved to dbo.chx_object_backup.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- ── 1. Helper functions the 11 Dec deployment left out ──────────────────────
IF OBJECT_ID('dbo.fn_GetTimeFormat') IS NULL
    EXEC (N'
CREATE FUNCTION [dbo].[fn_GetTimeFormat] (@Minutes INT)
RETURNS VARCHAR(20)
AS
BEGIN
    IF @Minutes IS NULL RETURN ''00:00'';
    DECLARE @Sign  VARCHAR(1) = CASE WHEN @Minutes < 0 THEN ''-'' ELSE '''' END;
    DECLARE @Hours VARCHAR(10);
    DECLARE @Mins  VARCHAR(2);
    SET @Minutes = ABS(@Minutes);
    SET @Hours = CAST(@Minutes / 60 AS VARCHAR(10));
    IF LEN(@Hours) < 2 SET @Hours = RIGHT(''00'' + @Hours, 2);
    SET @Mins = RIGHT(''00'' + CAST(@Minutes % 60 AS VARCHAR(2)), 2);
    RETURN @Sign + @Hours + '':'' + @Mins;
END');

/* fn_GetLocationName: punch location id -> location name. The id points to a
   different master table per vertical (confirmed against punch data):
     organisation 27 (Spark)   -> local_SparkEmployeeLocationdetailsLocal
     parent 5 (FM / IFM)       -> ifm_location_master
     parent 2, 4, 6 (VA/AE/PM) -> pcp_location_master
     everything else           -> locations
   Created only if missing: an existing production copy is kept as is. */
IF OBJECT_ID('dbo.fn_GetLocationName') IS NULL
    EXEC (N'
CREATE FUNCTION [dbo].[fn_GetLocationName] (@OrganizationID INT, @ParentOrgID INT, @LocationID INT)
RETURNS TABLE
AS
RETURN
    SELECT location_name = CAST(
        CASE
            WHEN @LocationID IS NULL THEN NULL
            WHEN @OrganizationID = 27 THEN
                (SELECT TOP 1 s.LocationEng FROM dbo.local_SparkEmployeeLocationdetailsLocal s WHERE s.location_id = @LocationID)
            WHEN @ParentOrgID = 5 THEN
                (SELECT TOP 1 i.location_name FROM dbo.ifm_location_master i WHERE i.location_id = @LocationID)
            WHEN @ParentOrgID IN (2, 4, 6) THEN
                (SELECT TOP 1 p.location_name FROM dbo.pcp_location_master p WHERE p.location_id = @LocationID)
            ELSE
                (SELECT TOP 1 l.location_eng FROM dbo.locations l WHERE l.location_id = @LocationID)
        END AS NVARCHAR(200));');
PRINT '1. Helper functions present.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- ── 2. CHX-09: schedule-driven late / early ─────────────────────────────────
-- Default rule when no roster / employee / group / organisation schedule applies.
-- Effective-dated, so a rule change keeps history correct:
--   e.g. "09:00 from 2026-09-01, 08:30 before" = two DEFAULT rows with dates.
IF OBJECT_ID('dbo.attendance_default_schedule') IS NULL
    CREATE TABLE dbo.attendance_default_schedule (
        default_schedule_id INT IDENTITY(1,1) PRIMARY KEY,
        rule_code           VARCHAR(30)   NOT NULL,          -- label, e.g. DEFAULT, HQ_FRIDAY
        priority            INT           NOT NULL,          -- lower wins
        employee_group_id   INT           NULL,              -- NULL = everyone
        iso_weekday         TINYINT       NULL,              -- 1 = Monday ... 7 = Sunday, NULL = every day
        schedule_id         INT           NOT NULL,          -- dbo.schedules has no primary key, so no FK; the resolver skips unknown / inactive ids
        effective_from      DATE          NOT NULL,
        effective_to        DATE          NULL,              -- NULL = open
        remarks             NVARCHAR(400) NULL,
        created_at          DATETIME      NOT NULL DEFAULT GETDATE(),
        created_by          SYSNAME       NOT NULL DEFAULT SUSER_SNAME(),
        CONSTRAINT CK_attendance_default_schedule_weekday CHECK (iso_weekday BETWEEN 1 AND 7),
        CONSTRAINT CK_attendance_default_schedule_dates   CHECK (effective_to IS NULL OR effective_to >= effective_from)
    );

-- Seed = today's hardcoded behaviour, from the beginning of time.
IF NOT EXISTS (SELECT 1 FROM dbo.attendance_default_schedule)
BEGIN
    INSERT INTO dbo.attendance_default_schedule (rule_code, priority, employee_group_id, iso_weekday, schedule_id, effective_from, remarks)
    SELECT 'HQ_FRIDAY', 10, 1, 5, schedule_id, '1900-01-01',
           N'HQ staff (employee group 1) on Friday: late after 08:30, early before 11:30'
    FROM dbo.schedules WHERE RTRIM(schedule_code) = 'FRIDAY' AND status_flag = 1;

    INSERT INTO dbo.attendance_default_schedule (rule_code, priority, employee_group_id, iso_weekday, schedule_id, effective_from, remarks)
    SELECT 'DEFAULT', 100, NULL, NULL, schedule_id, '1900-01-01',
           N'Everyone else: late after 09:00, early before 16:00'
    FROM dbo.schedules WHERE RTRIM(schedule_code) = 'NORMAL' AND status_flag = 1;
END
PRINT '2a. attendance_default_schedule ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
/* Schedule that applies to an employee on a date. First match wins:
   finalised roster > employee schedule > group schedule > organisation
   schedule > default rule. Inactive schedules are skipped. */
CREATE OR ALTER FUNCTION dbo.fn_ResolveEmployeeSchedule
    (@EmployeeID INT, @OrganizationID INT, @EmployeeTypeID INT, @Date DATE)
RETURNS TABLE
AS
RETURN
    WITH d AS (
        -- ISO weekday without depending on SET DATEFIRST / LANGUAGE (1900-01-01 was a Monday)
        SELECT iso_wd = (DATEDIFF(DAY, '19000101', @Date) % 7) + 1
    ),
    c AS (
        SELECT 1 AS prio, CAST('ROSTER' AS VARCHAR(40)) AS source, x.schedule_id
        FROM (SELECT TOP (1) CASE DAY(@Date) WHEN 1 THEN r.D1 WHEN 2 THEN r.D2 WHEN 3 THEN r.D3 WHEN 4 THEN r.D4 WHEN 5 THEN r.D5 WHEN 6 THEN r.D6 WHEN 7 THEN r.D7 WHEN 8 THEN r.D8 WHEN 9 THEN r.D9 WHEN 10 THEN r.D10 WHEN 11 THEN r.D11 WHEN 12 THEN r.D12 WHEN 13 THEN r.D13 WHEN 14 THEN r.D14 WHEN 15 THEN r.D15 WHEN 16 THEN r.D16 WHEN 17 THEN r.D17 WHEN 18 THEN r.D18 WHEN 19 THEN r.D19 WHEN 20 THEN r.D20 WHEN 21 THEN r.D21 WHEN 22 THEN r.D22 WHEN 23 THEN r.D23 WHEN 24 THEN r.D24 WHEN 25 THEN r.D25 WHEN 26 THEN r.D26 WHEN 27 THEN r.D27 WHEN 28 THEN r.D28 WHEN 29 THEN r.D29 WHEN 30 THEN r.D30 WHEN 31 THEN r.D31 END AS schedule_id
              FROM dbo.employee_monthly_roster r
              WHERE r.employee_id = @EmployeeID
                AND r.finalize_flag = 1
                AND @Date BETWEEN CAST(r.from_date AS DATE) AND CAST(r.to_date AS DATE)
              ORDER BY r.version_no DESC, r.schedule_roster_id DESC) x

        UNION ALL
        SELECT 2, 'EMPLOYEE', x.schedule_id
        FROM (SELECT TOP (1)
                     CASE (SELECT iso_wd FROM d)
                          WHEN 1 THEN es.monday_schedule_id    WHEN 2 THEN es.tuesday_schedule_id
                          WHEN 3 THEN es.wednesday_schedule_id WHEN 4 THEN es.thursday_schedule_id
                          WHEN 5 THEN es.friday_schedule_id    WHEN 6 THEN es.saturday_schedule_id
                          WHEN 7 THEN es.sunday_schedule_id END AS schedule_id
              FROM dbo.employee_schedules es
              WHERE es.employee_id = @EmployeeID
                AND @Date >= CAST(es.from_date AS DATE)
                AND (es.to_date IS NULL OR @Date <= CAST(es.to_date AS DATE))
              ORDER BY es.from_date DESC, es.employee_schedule_id DESC) x

        UNION ALL
        SELECT 3, 'GROUP', x.schedule_id
        FROM (SELECT TOP (1)
                     CASE (SELECT iso_wd FROM d)
                          WHEN 1 THEN gs.monday_schedule_id    WHEN 2 THEN gs.tuesday_schedule_id
                          WHEN 3 THEN gs.wednesday_schedule_id WHEN 4 THEN gs.thursday_schedule_id
                          WHEN 5 THEN gs.friday_schedule_id    WHEN 6 THEN gs.saturday_schedule_id
                          WHEN 7 THEN gs.sunday_schedule_id END AS schedule_id
              FROM dbo.employee_group_members gm
              JOIN dbo.group_schedules gs ON gs.employee_group_id = gm.employee_group_id
              WHERE gm.employee_id = @EmployeeID
                AND gm.active_flag = 1
                AND @Date BETWEEN CAST(gm.effective_from_date AS DATE) AND CAST(ISNULL(gm.effective_to_date, '9999-12-31') AS DATE)
                AND @Date >= CAST(gs.from_date AS DATE)
                AND (gs.to_date IS NULL OR @Date <= CAST(gs.to_date AS DATE))
              ORDER BY gs.from_date DESC, gs.group_schedule_id DESC) x

        UNION ALL
        SELECT 4, 'ORGANIZATION', x.schedule_id
        FROM (SELECT TOP (1)
                     CASE (SELECT iso_wd FROM d)
                          WHEN 1 THEN os.monday_schedule_id    WHEN 2 THEN os.tuesday_schedule_id
                          WHEN 3 THEN os.wednesday_schedule_id WHEN 4 THEN os.thursday_schedule_id
                          WHEN 5 THEN os.friday_schedule_id    WHEN 6 THEN os.saturday_schedule_id
                          WHEN 7 THEN os.sunday_schedule_id END AS schedule_id
              FROM dbo.organization_schedules os
              WHERE os.organization_id IN (@OrganizationID,
                                           (SELECT o.parent_id FROM dbo.organizations o WHERE o.organization_id = @OrganizationID))
                AND (os.employee_type_id IS NULL OR os.employee_type_id = @EmployeeTypeID)
                AND @Date >= CAST(os.from_date AS DATE)
                AND (os.to_date IS NULL OR @Date <= CAST(os.to_date AS DATE))
              ORDER BY CASE WHEN os.organization_id = @OrganizationID THEN 0 ELSE 1 END,
                       CASE WHEN os.employee_type_id = @EmployeeTypeID THEN 0 ELSE 1 END,
                       os.from_date DESC, os.organization_schedule_id DESC) x

        UNION ALL
        SELECT 5, CAST('DEFAULT:' + x.rule_code AS VARCHAR(40)), x.schedule_id
        FROM (SELECT TOP (1) ds.rule_code, ds.schedule_id
              FROM dbo.attendance_default_schedule ds
              WHERE @Date >= ds.effective_from
                AND (ds.effective_to IS NULL OR @Date <= ds.effective_to)
                AND (ds.iso_weekday IS NULL OR ds.iso_weekday = (SELECT iso_wd FROM d))
                AND (ds.employee_group_id IS NULL OR EXISTS (
                        SELECT 1 FROM dbo.employee_group_members gm
                        WHERE gm.employee_group_id = ds.employee_group_id
                          AND gm.employee_id = @EmployeeID
                          AND gm.active_flag = 1
                          AND @Date BETWEEN CAST(gm.effective_from_date AS DATE) AND CAST(ISNULL(gm.effective_to_date, '9999-12-31') AS DATE)))
              ORDER BY ds.priority, ds.effective_from DESC) x
    )
    SELECT TOP (1) c.schedule_id, c.source
    FROM c
    JOIN dbo.schedules s ON s.schedule_id = c.schedule_id
    WHERE s.status_flag = 1
      AND (s.inactive_date IS NULL OR CAST(s.inactive_date AS DATE) > @Date)
    ORDER BY c.prio;
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
/* =====================================================================
   Populate_Employee_Daily_Report  -  revised by 01_chx_db_changes.sql (CHX-09)

   Late / early thresholds, the schedule code and the schedule in/out times
   now come from the employee's SCHEDULE for the day instead of fixed numbers:

     dbo.fn_ResolveEmployeeSchedule(employee, organisation, type, date)
       1. finalised monthly roster      (employee_monthly_roster, day column)
       2. employee schedule             (employee_schedules, weekday column)
       3. group schedule                (group_schedules via employee_group_members)
       4. organisation schedule         (organization_schedules, own org then parent,
                                         employee-type specific first)
       5. default rule                  (attendance_default_schedule: effective-dated,
                                         e.g. HQ staff on Friday -> FRIDAY, everyone
                                         else -> NORMAL)
     Every source is effective-dated; inactive schedules are skipped.

     Late  after  schedules.in_time  + flexible_min
     Early before schedules.out_time - flexible_min
     (grace_in_min / grace_out_min are not applied, as before.)

   With no schedules assigned the default rule gives exactly the previous
   results: NORMAL 08:00-17:00 flex 60 -> late after 09:00, early before 16:00;
   FRIDAY 08:00-12:00 flex 30 -> 08:30 / 11:30 for HQ staff on Friday.

   Required hours: an explicitly assigned schedule (sources 1-4) uses its
   required_work_hours; otherwise the previous rules apply unchanged.
   ScheduleID, schedule_in and schedule_out are now filled.
   ===================================================================== */
CREATE OR ALTER PROCEDURE [dbo].[Populate_Employee_Daily_Report]
    @ProcessDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;   -- FIX: any runtime error dooms the transaction so it can be rolled back cleanly
 
    DECLARE @TargetDate DATE = ISNULL(@ProcessDate, CAST(GETDATE() AS DATE));
    DECLARE @StartTime DATETIME2 = GETDATE();
    DECLARE @InsertedCount INT = 0;
    DECLARE @DeletedCount INT = 0;
    DECLARE @LogID BIGINT;
    DECLARE @TargetDT DATETIME = CAST(@TargetDate AS DATETIME);
    DECLARE @RamadanStart DATE;
    DECLARE @RamadanEnd DATE;
 
    -- CACHE RAMADAN DATES
    SELECT @RamadanStart = MIN(from_date), @RamadanEnd = MAX(to_date)
    FROM dbo.ramadan_dates 
    WHERE YEAR(from_date) = YEAR(@TargetDate);
 
    -- Log row is written OUTSIDE the transaction so it survives a rollback
    INSERT INTO dbo.sp_employee_daily_report_log (ProcessDate, StartTime, Status, TriggeredBy)
    VALUES (@TargetDate, @StartTime, 'RUNNING', SUSER_SNAME());
    SET @LogID = SCOPE_IDENTITY();
 
    BEGIN TRY
        PRINT '========================================';
        PRINT 'Populate_Employee_Daily_Report';
        PRINT 'Start Time   : ' + CONVERT(VARCHAR(25), @StartTime, 121);
        PRINT 'Process Date : ' + CONVERT(VARCHAR(10), @TargetDate, 120);
        PRINT '----------------------------------------';
 
        BEGIN TRANSACTION;   -- FIX: DELETE + INSERT are now all-or-nothing
 
        DELETE FROM dbo.sp_employee_daily_report WHERE WorkDate = @TargetDate;
        SET @DeletedCount = @@ROWCOUNT;
 
        ;WITH Emp AS (
            -- ACTIVE/INACTIVE CHECK: Include active OR recently inactive (inactive_date > @TargetDate)
            SELECT em.employee_id, em.emp_no, em.firstname_eng AS Name, em.department_id, em.business_unit_id, 
                   em.organization_id, em.manager_id, em.employee_type_id, em.employee_status AS EmployeeStatus, 
                   em.cost_code, em.cost_center
            FROM dbo.employee_master em
            WHERE (em.employee_status = 'ACTIVE' OR (em.employee_status = 'Inactive' AND CAST(em.inactive_date AS DATE) > @TargetDate))
              AND em.join_date <= @TargetDate
              AND em.on_reports_flag = 1
        ),
        HQStaff AS (
            SELECT egm.employee_id FROM dbo.employee_group_members egm
            WHERE egm.employee_group_id = 1 AND egm.active_flag = 1 
              AND @TargetDate BETWEEN CAST(egm.effective_from_date AS DATE) AND CAST(egm.effective_to_date AS DATE)
        ),
        AllPunches AS (
            SELECT et.employee_id, et.transaction_time, et.geolocation, et.location_id, et.device_name, UPPER(ISNULL(et.reason, et.transaction_type)) AS reason
            FROM dbo.employee_event_transactions et
            WHERE et.transaction_time >= @TargetDate 
              AND et.transaction_time < DATEADD(DAY, 2, @TargetDate)
        ),
        PunchAgg AS (
            SELECT e.employee_id, e.emp_no, e.Name, e.department_id, e.business_unit_id, e.organization_id, 
                   e.manager_id, e.employee_type_id, e.EmployeeStatus, e.cost_code, e.cost_center,
                   di.MinInDT, di.GeoLocation_In, di.LocationID_In, di.DeviceName_In,   -- NEW: device of first IN
                   ISNULL(do_with_in.MaxOutDT_WithIN, do_same_day.MaxOutDT_SameDay) AS MaxOutDT,
                   ISNULL(do_with_in.GeoLocation_Out_WithIN, do_same_day.GeoLocation_Out_SameDay) AS GeoLocation_Out,
                   ISNULL(do_with_in.LocationID_Out_WithIN, do_same_day.LocationID_Out_SameDay) AS LocationID_Out,
                   -- NEW: device of the OUT punch that was picked
                   CASE WHEN do_with_in.MaxOutDT_WithIN IS NOT NULL THEN do_with_in.DeviceName_Out_WithIN ELSE do_same_day.DeviceName_Out_SameDay END AS DeviceName_Out
            FROM Emp e
            OUTER APPLY (
                -- GET FIRST IN PUNCH ON TARGET DATE ONLY
                SELECT TOP 1 transaction_time AS MinInDT, geolocation AS GeoLocation_In, location_id AS LocationID_In, device_name AS DeviceName_In
                FROM AllPunches 
                WHERE employee_id = e.employee_id AND reason = 'IN'
                  AND transaction_time >= @TargetDate 
                  AND transaction_time < DATEADD(DAY, 1, @TargetDate)
                ORDER BY transaction_time ASC
            ) di
            OUTER APPLY (
                -- GET OUT WITHIN 16 HOURS OF IN (for Day/Night Shift)
                SELECT TOP 1 transaction_time AS MaxOutDT_WithIN, geolocation AS GeoLocation_Out_WithIN, location_id AS LocationID_Out_WithIN, device_name AS DeviceName_Out_WithIN
                FROM AllPunches 
                WHERE employee_id = e.employee_id 
                  AND reason = 'OUT'
                  AND di.MinInDT IS NOT NULL
                  AND transaction_time > di.MinInDT  
                  AND transaction_time <= DATEADD(HOUR, 16, di.MinInDT)
                ORDER BY transaction_time DESC
            ) do_with_in
            OUTER APPLY (
                -- GET OUT ON SAME DAY ONLY (for Missed IN detection when NO IN)
                SELECT TOP 1 transaction_time AS MaxOutDT_SameDay, geolocation AS GeoLocation_Out_SameDay, location_id AS LocationID_Out_SameDay, device_name AS DeviceName_Out_SameDay
                FROM AllPunches 
                WHERE employee_id = e.employee_id 
                  AND reason = 'OUT'
                  AND di.MinInDT IS NULL
                  AND transaction_time >= @TargetDate 
                  AND transaction_time < DATEADD(DAY, 1, @TargetDate)
                ORDER BY transaction_time DESC
            ) do_same_day
        ),
        CCWeekOff AS (
            SELECT pa.*, 
                   ISNULL(ccm.week_off, '') AS cc_week_off
            FROM PunchAgg pa
            OUTER APPLY (
                SELECT TOP 1 ccm.week_off
                FROM dbo.cost_code_master ccm
                WHERE ccm.cost_code = pa.cost_code
                  AND @TargetDate >= ISNULL(ccm.effective_from, '1900-01-01')
                  AND @TargetDate <= ISNULL(ccm.effective_to, '9999-12-31')
                ORDER BY CASE WHEN ccm.effective_from IS NOT NULL OR ccm.effective_to IS NOT NULL THEN 0 ELSE 1 END,
                         ccm.id
            ) ccm
        ),
        FinalCalc AS (
            SELECT pa.*,
                   -- CHX-09: schedule resolved for this employee and day
                   rs.schedule_id                     AS ResolvedScheduleID,
                   rs.source                          AS ScheduleSource,
                   sch.in_time                        AS SchIn,
                   sch.out_time                       AS SchOut,
                   ISNULL(sch.flexible_min, 0)        AS SchFlex,
                   CASE WHEN DATENAME(WEEKDAY, @TargetDate) = 'Friday' THEN 1 ELSE 0 END AS IsFriday,
                   CASE WHEN EXISTS (SELECT 1 FROM HQStaff h WHERE h.employee_id = pa.employee_id) THEN 1 ELSE 0 END AS IsGroup1,
                   CASE WHEN pa.MinInDT IS NOT NULL THEN DATEDIFF(MINUTE, '00:00:00', CAST(pa.MinInDT AS TIME)) END AS PunchInMin,
                   CASE WHEN pa.MaxOutDT IS NOT NULL THEN DATEDIFF(MINUTE, '00:00:00', CAST(pa.MaxOutDT AS TIME)) END AS PunchOutMin,
                   CASE WHEN ewdo.week_day_off IS NOT NULL AND DATENAME(WEEKDAY, @TargetDate) = ewdo.week_day_off THEN 1 ELSE 0 END AS IsEmployeeWeekOff,
                   CASE WHEN pa.organization_id = 25 AND pa.employee_type_id = 26 
                        AND ewdo.employee_id IS NULL
                        AND pa.cc_week_off IS NOT NULL AND pa.cc_week_off != '' 
                        AND DATENAME(WEEKDAY, @TargetDate) = pa.cc_week_off 
                   THEN 1 ELSE 0 END AS IsCCWeekOff,
                   CASE WHEN pa.MinInDT IS NOT NULL AND pa.MaxOutDT IS NOT NULL THEN DATEDIFF(SECOND, pa.MinInDT, pa.MaxOutDT) ELSE NULL END AS WorkedSeconds,
                   CASE WHEN pa.MinInDT IS NOT NULL AND pa.MaxOutDT IS NOT NULL THEN CASE WHEN CAST(pa.MaxOutDT AS DATE) > CAST(pa.MinInDT AS DATE) THEN 'Night Shift' ELSE 'Day Shift' END ELSE '' END AS Shift,
                   CASE WHEN pa.MinInDT IS NULL AND pa.MaxOutDT IS NOT NULL THEN 'Missed IN' 
                        WHEN pa.MinInDT IS NOT NULL AND pa.MaxOutDT IS NULL AND DATEDIFF(HOUR, pa.MinInDT, GETDATE()) > 16 THEN 'Missed OUT' 
                        ELSE '' END AS MissedPunch,
                   CASE WHEN pa.employee_type_id IN (23,25,29) THEN 1 ELSE 0 END AS IsProfessional,
                   CASE WHEN @TargetDate BETWEEN ISNULL(@RamadanStart, '9999-12-31') AND ISNULL(@RamadanEnd, '1900-01-01') THEN 1 ELSE 0 END AS IsRamadan,
                   CASE WHEN pa.employee_type_id IN (23,25,29) AND EXISTS (SELECT 1 FROM dbo.holidays h WHERE @TargetDate BETWEEN CAST(h.from_date AS DATE) AND CAST(h.to_date AS DATE)) THEN 1 ELSE 0 END AS IsHoliday,
                   CASE WHEN EXISTS (SELECT 1 FROM AllPunches ap2 WHERE ap2.employee_id = pa.employee_id AND ap2.transaction_time >= @TargetDate AND ap2.transaction_time < DATEADD(DAY, 1, @TargetDate)) THEN NULL
                        ELSE (SELECT TOP 1 lt.leave_type_eng FROM dbo.employee_leaves el JOIN dbo.leave_types lt ON el.leave_type_id = lt.leave_type_id WHERE pa.employee_id = el.employee_id AND @TargetDate BETWEEN CAST(el.from_date AS DATE) AND CAST(el.to_date AS DATE) AND el.approve_reject_flag = 1
                                -- FIX 2026-11-27: a leave cancelled / rejected after approval must not be shown
                                AND UPPER(ISNULL(el.leave_status, '')) NOT IN ('CANCELLED', 'CANCELED', 'REJECTED')
                                -- FIX 2026-11-27: the leave sync adds a NEW row on every run, so the same leave is stored many times.
                                -- Only the LATEST row of a leave period decides; older copies (e.g. approved before a cancellation) are ignored.
                                AND NOT EXISTS (SELECT 1 FROM dbo.employee_leaves nx
                                                WHERE nx.employee_id = el.employee_id
                                                  AND nx.from_date   = el.from_date
                                                  AND nx.to_date     = el.to_date
                                                  AND nx.employee_leave_id > el.employee_leave_id)
                              ORDER BY el.from_date DESC, el.employee_leave_id DESC) END AS LeaveRemarks,
                   CASE
                       -- CHX-09: an explicitly assigned schedule sets the required hours
                       -- (professionals on a public holiday still need 0, as before)
                       WHEN rs.source IS NOT NULL AND rs.source NOT LIKE 'DEFAULT%'
                            AND TRY_CAST(sch.required_work_hours AS TIME) IS NOT NULL
                            AND NOT (pa.employee_type_id IN (23,25,29)
                                     AND EXISTS (SELECT 1 FROM dbo.holidays h WHERE @TargetDate BETWEEN CAST(h.from_date AS DATE) AND CAST(h.to_date AS DATE)))
                            THEN DATEDIFF(SECOND, '00:00:00', TRY_CAST(sch.required_work_hours AS TIME))
                       WHEN pa.organization_id = 27 THEN 12*3600
                       WHEN EXISTS (SELECT 1 FROM dbo.holidays h WHERE @TargetDate BETWEEN CAST(h.from_date AS DATE) AND CAST(h.to_date AS DATE)) 
                            AND pa.employee_type_id IN (23,25,29) THEN 0
                       WHEN DATENAME(WEEKDAY, @TargetDate) = 'Friday' AND EXISTS (SELECT 1 FROM HQStaff h WHERE h.employee_id = pa.employee_id) THEN 4*3600
                       WHEN @TargetDate BETWEEN ISNULL(@RamadanStart, '9999-12-31') AND ISNULL(@RamadanEnd, '1900-01-01') 
                            AND pa.organization_id != 27 THEN 6*3600
                       ELSE 9*3600
                   END AS RequiredSeconds
            FROM CCWeekOff pa
            LEFT JOIN dbo.employee_weekly_dayoff ewdo ON pa.employee_id = ewdo.employee_id AND ewdo.active_flag = 1 
              AND @TargetDate >= ewdo.effective_from AND (@TargetDate <= ewdo.effective_to OR ewdo.effective_to IS NULL)
            OUTER APPLY dbo.fn_ResolveEmployeeSchedule(pa.employee_id, pa.organization_id, pa.employee_type_id, @TargetDate) rs
            LEFT JOIN dbo.schedules sch ON sch.schedule_id = rs.schedule_id
        ),
        PFlags AS (
            SELECT fc.*,
                   CASE WHEN fc.MinInDT IS NOT NULL OR fc.MaxOutDT IS NOT NULL THEN ''
                        WHEN fc.IsEmployeeWeekOff = 1 THEN 'WeekOff'
                        WHEN fc.IsCCWeekOff = 1 THEN 'WeekOff'
                        WHEN fc.organization_id = 25 AND fc.employee_type_id NOT IN (26) 
                             AND ((fc.IsGroup1 = 1 AND DATENAME(WEEKDAY, @TargetDate) IN ('Saturday', 'Sunday')) OR (fc.IsGroup1 = 0 AND DATENAME(WEEKDAY, @TargetDate) = 'Sunday')) THEN 'WeekOff'
                        WHEN fc.organization_id != 25 AND fc.employee_type_id IN (23,25,29) AND DATENAME(WEEKDAY, @TargetDate) IN ('Saturday', 'Sunday') THEN 'WeekOff'
                        WHEN ISNULL(fc.LeaveRemarks, '') != '' THEN fc.LeaveRemarks
                        WHEN fc.IsProfessional = 1 AND fc.IsRamadan = 1 AND DATENAME(WEEKDAY, @TargetDate) = 'Friday' THEN 'WFH'
                        WHEN fc.IsHoliday = 1 THEN 'Holiday' 
                        WHEN fc.MinInDT IS NULL AND fc.MaxOutDT IS NULL THEN 'Absent'
                        ELSE '' END AS IsAbsentCalc,
                   ------------------------------------------------------------------
                   -- THRESHOLDS (minutes from midnight) from the resolved schedule (CHX-09)
                   --   Late  after  in_time  + flexible_min
                   --   Early before out_time - flexible_min
                   ------------------------------------------------------------------
                   DATEDIFF(MINUTE, '00:00:00', fc.SchIn)  + fc.SchFlex AS LateThreshold,
                   DATEDIFF(MINUTE, '00:00:00', fc.SchOut) - fc.SchFlex AS EarlyThreshold,
                   CASE WHEN fc.MissedPunch = 'Missed IN' THEN 1 ELSE 0 END AS fMissedIn,
                   CASE WHEN fc.MissedPunch = 'Missed OUT' THEN 1 ELSE 0 END AS fMissedOut,
                   CASE WHEN fc.WorkedSeconds IS NOT NULL AND fc.WorkedSeconds < fc.RequiredSeconds THEN 1 ELSE 0 END AS fIncomplete
            FROM FinalCalc fc
        ),
        PFlags2 AS (
            SELECT p.*,
                   CASE WHEN p.employee_type_id NOT IN (26) THEN
                       CASE WHEN p.PunchInMin IS NULL THEN 0 WHEN p.PunchInMin > p.LateThreshold THEN 1 ELSE 0 END
                   ELSE 0 END AS fLate,
                   CASE WHEN p.employee_type_id NOT IN (26) THEN
                       CASE WHEN p.PunchInMin IS NULL THEN 0 WHEN p.PunchInMin > p.LateThreshold THEN p.PunchInMin - p.LateThreshold ELSE 0 END
                   ELSE 0 END AS LateMins,
                   CASE WHEN p.employee_type_id NOT IN (26) THEN
                       CASE WHEN p.PunchOutMin IS NULL THEN 0 WHEN p.PunchOutMin < p.EarlyThreshold THEN 1 ELSE 0 END
                   ELSE 0 END AS fEarly,
                   CASE WHEN p.employee_type_id NOT IN (26) THEN
                       CASE WHEN p.PunchOutMin IS NULL THEN 0 WHEN p.PunchOutMin < p.EarlyThreshold THEN p.EarlyThreshold - p.PunchOutMin ELSE 0 END
                   ELSE 0 END AS EarlyMins,
                   CASE WHEN p.IsAbsentCalc = 'Absent' THEN 1 ELSE 0 END AS fNoShow
            FROM PFlags p
        )
        INSERT INTO dbo.sp_employee_daily_report 
        (EmployeeID, EmployeeNo, Name, WorkDate, WorkDay, Shift, OrganizationID, Organization, EmployeeTypeID, EmployeeType,
         IsAbsent, GeoLocationIn, GeoLocationOut, PunchIn, PunchOut, DailyWorkedHrs, DailyMissedHrs, DailyExtraWork, MissedPunch,
         ParentOrgID, ParentOrgCode, ParentOrganization, DepartmentID, DepartmentCode, Department, BusinessUnitID, BusinessUnitCode, BusinessUnit,
         ScheduleID, SchCode, Comment, Remarks, EmployeeStatus, CostCode, CostCenter, ManagerID, ManagerCode, ManagerName,
         MonthlyMissedHrs, MonthlyExtraWork, RecordCreatedDate, RecordUpdatedDate, SnapshotDate, InsertedAt,
         LateMinutes, EarlyOutMinutes, AttendanceStatus, LocationIn, LocationOut,
         DeviceIn, DeviceOut,
         schedule_in, schedule_out)   -- CHX-09
        SELECT 
            fc.employee_id, fc.emp_no, fc.Name, @TargetDate, DATENAME(WEEKDAY, @TargetDate), fc.Shift,
            org.organization_id, org.entity_name, fc.employee_type_id, etype.employee_type_eng, fc.IsAbsentCalc,
            fc.GeoLocation_In, fc.GeoLocation_Out, ISNULL(CONVERT(VARCHAR(8), fc.MinInDT, 108), ''), ISNULL(CONVERT(VARCHAR(8), fc.MaxOutDT, 108), ''),
            CASE WHEN fc.WorkedSeconds IS NOT NULL THEN RIGHT('0' + CAST(fc.WorkedSeconds / 3600 AS VARCHAR), 2) + ':' + RIGHT('0' + CAST((fc.WorkedSeconds % 3600) / 60 AS VARCHAR), 2) + ':' + RIGHT('0' + CAST(fc.WorkedSeconds % 60 AS VARCHAR), 2) ELSE '' END,
            CASE WHEN fc.WorkedSeconds IS NULL OR fc.WorkedSeconds >= fc.RequiredSeconds THEN '' ELSE RIGHT('0' + CAST((fc.RequiredSeconds - fc.WorkedSeconds) / 3600 AS VARCHAR), 2) + ':' + RIGHT('0' + CAST(((fc.RequiredSeconds - fc.WorkedSeconds) % 3600) / 60 AS VARCHAR), 2) + ':' + RIGHT('0' + CAST((fc.RequiredSeconds - fc.WorkedSeconds) % 60 AS VARCHAR), 2) END,
            CASE WHEN fc.WorkedSeconds IS NULL OR fc.WorkedSeconds <= fc.RequiredSeconds THEN '' ELSE RIGHT('0' + CAST((fc.WorkedSeconds - fc.RequiredSeconds) / 3600 AS VARCHAR), 2) + ':' + RIGHT('0' + CAST(((fc.WorkedSeconds - fc.RequiredSeconds) % 3600) / 60 AS VARCHAR), 2) + ':' + RIGHT('0' + CAST((fc.WorkedSeconds - fc.RequiredSeconds) % 60 AS VARCHAR), 2) END,
            fc.MissedPunch, parent_org.organization_id, parent_org.organization_code, parent_org.organization_eng,
            fc.department_id, dep.department_code, dep.department_name_eng, fc.business_unit_id, bu.business_unit_code, bu.business_unit_name_eng,
            fc.ResolvedScheduleID, CONVERT(VARCHAR(5), fc.SchIn, 108) + ' - ' + CONVERT(VARCHAR(5), fc.SchOut, 108),
            NULL, NULL, fc.EmployeeStatus, fc.cost_code, fc.cost_center, fc.manager_id, mgr.emp_no, mgr.firstname_eng,
            NULL, NULL, GETDATE(), GETDATE(), @TargetDate, GETDATE(),
            CASE WHEN fc.fLate = 1 THEN dbo.fn_GetTimeFormat(fc.LateMins) ELSE '' END,
            CASE WHEN fc.fEarly = 1 THEN dbo.fn_GetTimeFormat(fc.EarlyMins) ELSE '' END,
            CASE WHEN fc.fNoShow = 1 THEN N'❌' WHEN fc.fMissedIn = 1 THEN N'MI' WHEN fc.fMissedOut = 1 AND fc.fLate = 1 THEN N'L&M' WHEN fc.fMissedOut = 1 THEN N'MO' WHEN fc.fLate = 1 AND fc.fIncomplete = 1 THEN N'L&I' WHEN fc.fLate = 1 AND fc.fEarly = 1 THEN N'L&E' WHEN fc.fIncomplete = 1 THEN N'I' WHEN fc.fEarly = 1 THEN N'E' WHEN fc.fLate = 1 THEN N'L' ELSE N'✔️' END,
            loc_in.location_name, loc_out.location_name,
            -- NEW: biometric punch -> device name; otherwise blank
            NULLIF(fc.DeviceName_In,  ''),
            NULLIF(fc.DeviceName_Out, ''),
            fc.SchIn, fc.SchOut
        FROM PFlags2 fc
        LEFT JOIN dbo.departments dep ON fc.department_id = dep.department_id
        LEFT JOIN dbo.business_units bu ON fc.business_unit_id = bu.business_unit_id
        LEFT JOIN dbo.organizations org ON fc.organization_id = org.organization_id
        LEFT JOIN dbo.organizations parent_org ON org.parent_id = parent_org.organization_id
        LEFT JOIN dbo.employee_master mgr ON fc.manager_id = mgr.employee_id
        LEFT JOIN dbo.employee_type etype ON fc.employee_type_id = etype.employee_type_id
        OUTER APPLY dbo.fn_GetLocationName(fc.organization_id, org.parent_id, fc.LocationID_In)  loc_in
        OUTER APPLY dbo.fn_GetLocationName(fc.organization_id, org.parent_id, fc.LocationID_Out) loc_out
        OPTION (RECOMPILE);
        SET @InsertedCount = @@ROWCOUNT;
 
        -- FIX: safety guard - never replace existing data with an empty result
        IF @InsertedCount = 0 AND @DeletedCount > 0
            THROW 50001, 'Insert produced 0 rows while existing rows were deleted - rolled back to keep previous data.', 1;
 
        COMMIT TRANSACTION;   -- FIX
 
        UPDATE dbo.sp_employee_daily_report_log
        SET EndTime = GETDATE(), DurationSeconds = DATEDIFF(SECOND, @StartTime, GETDATE()), 
            RowsDeleted = @DeletedCount, RowsInserted = @InsertedCount, Status = 'SUCCESS'
        WHERE LogID = @LogID;
 
        PRINT 'Rows deleted   : ' + CAST(@DeletedCount AS VARCHAR(10));
        PRINT 'Rows inserted  : ' + CAST(@InsertedCount AS VARCHAR(10));
        PRINT 'Duration (sec) : ' + CAST(DATEDIFF(SECOND, @StartTime, GETDATE()) AS VARCHAR(10));
        PRINT 'Status         : SUCCESS';
        PRINT '========================================';
    END TRY
    BEGIN CATCH
        -- FIX: roll back FIRST so the deleted rows are restored, then log
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
 
        DECLARE @ErrorMessage NVARCHAR(MAX) = ERROR_MESSAGE();
        DECLARE @ErrorSeverity INT = ERROR_SEVERITY();
        DECLARE @ErrorNumber INT = ERROR_NUMBER();
        DECLARE @ErrorLine INT = ERROR_LINE();
 
        UPDATE dbo.sp_employee_daily_report_log
        SET EndTime = GETDATE(), DurationSeconds = DATEDIFF(SECOND, @StartTime, GETDATE()),
            RowsDeleted = 0, RowsInserted = 0, Status = 'FAILED',   -- 0: the delete was rolled back
            ErrorMessage = 'Error ' + CAST(@ErrorNumber AS VARCHAR) + ' (Sev ' + CAST(@ErrorSeverity AS VARCHAR)
                         + ', Line ' + CAST(@ErrorLine AS VARCHAR) + '): ' + @ErrorMessage
                         + ' | Previous data kept (rolled back).'
        WHERE LogID = @LogID;
 
        PRINT 'ERROR: ' + @ErrorMessage;
        THROW;   -- FIX: re-raises the original error safely (RAISERROR broke on '%' in messages)
    END CATCH;
END;
GO
PRINT '2b. fn_ResolveEmployeeSchedule and Populate_Employee_Daily_Report updated.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- ── 3. Team dashboard: settings, shared team + day-flag functions ───────────
IF OBJECT_ID('dbo.attendance_settings') IS NULL
    CREATE TABLE dbo.attendance_settings (
        setting_key    VARCHAR(50)   NOT NULL PRIMARY KEY,
        setting_value  NVARCHAR(200) NOT NULL,
        description    NVARCHAR(400) NULL,
        updated_at     DATETIME      NOT NULL DEFAULT GETDATE(),
        updated_by     SYSNAME       NOT NULL DEFAULT SUSER_SNAME()
    );

-- Defaults = today's behaviour. Change the value, not the code, once PCP decides (CHX-06).
IF NOT EXISTS (SELECT 1 FROM dbo.attendance_settings WHERE setting_key = 'TEAM_INCLUDE_MANAGER')
    INSERT INTO dbo.attendance_settings (setting_key, setting_value, description)
    VALUES ('TEAM_INCLUDE_MANAGER', N'1', N'1 = the manager''s own punches count in team metrics and drill-downs; 0 = excluded (CHX-06)');
IF NOT EXISTS (SELECT 1 FROM dbo.attendance_settings WHERE setting_key = 'TEAM_SCOPE')
    INSERT INTO dbo.attendance_settings (setting_key, setting_value, description)
    VALUES ('TEAM_SCOPE', N'DIRECT', N'DIRECT = direct reports only; HIERARCHY = full reporting line, as Team Punches (CHX-06/19)');
PRINT '3a. attendance_settings ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
/* Team of a manager: direct reports, or the full reporting line, plus the
   manager when @IncludeManager = 1. One row per employee. */
CREATE OR ALTER FUNCTION dbo.fn_GetManagerTeam (@MgrID INT, @IncludeManager BIT, @Hierarchy BIT)
RETURNS TABLE
AS
RETURN
    WITH h AS (
        SELECT em.employee_id, CAST(em.manager_flag AS INT) AS mgr_flg, 1 AS lvl
        FROM dbo.employee_master em
        WHERE em.manager_id = @MgrID AND em.active_flag = 1 AND em.employee_id <> @MgrID
        UNION ALL
        SELECT em.employee_id, CAST(em.manager_flag AS INT), h.lvl + 1
        FROM dbo.employee_master em
        JOIN h ON em.manager_id = h.employee_id
        WHERE @Hierarchy = 1 AND em.active_flag = 1 AND em.employee_id <> @MgrID AND h.lvl < 15
    )
    SELECT t.employee_id AS empID, MAX(t.mgr_flg) AS mgr_flg
    FROM (
        SELECT employee_id, mgr_flg FROM h
        UNION ALL
        SELECT em.employee_id, CAST(em.manager_flag AS INT)
        FROM dbo.employee_master em
        WHERE em.employee_id = @MgrID AND em.active_flag = 1 AND @IncludeManager = 1
    ) t
    GROUP BY t.employee_id;
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
/* Per employee-day violation flags from sp_employee_daily_report. The single
   definition used by Get_Team_Attendance (tiles, charts) and
   Get_Team_Attendance_DrillDown (records), so both always agree. Same rules
   as the 25 Nov revision of Get_Team_Attendance. */
CREATE OR ALTER FUNCTION dbo.fn_AttendanceDayFlags (@FromDate DATE, @ToDate DATE)
RETURNS TABLE
AS
RETURN
    SELECT
        r.EmployeeID,
        r.WorkDate,
        b.MissedPunch,
        b.IsAbsent,
        b.IsPublicHoliday,
        b.IsExcluded,
        f.IsLate,
        CASE WHEN f.IsLate = 1     THEN m.LateMin  ELSE 0 END AS LateMinutes,
        f.IsEarlyOut,
        CASE WHEN f.IsEarlyOut = 1 THEN m.EarlyMin ELSE 0 END AS EarlyOutMinutes,
        b.HasPunchIn,
        b.HasPunchOut,
        -- Missed check-in: only 'Missed IN'
        CASE WHEN b.IsExcluded = 0 AND b.MissedPunch = 'Missed IN' THEN 1 ELSE 0 END AS IsMissedIn,
        -- Missed check-out: flagged by the daily report, or a past day with IN and no OUT
        CASE WHEN b.IsExcluded = 0
              AND (b.MissedPunch = 'Missed OUT'
                   OR (b.HasPunchIn = 1 AND b.HasPunchOut = 0 AND r.WorkDate < CAST(GETDATE() AS DATE)))
             THEN 1 ELSE 0 END AS IsMissedOut,
        CASE WHEN ISNULL(r.DailyExtraWork, '') = '' THEN 0
             ELSE ISNULL(DATEDIFF(MINUTE, '00:00:00', TRY_CAST(r.DailyExtraWork AS TIME)), 0) END AS ExtraWorkMinutes
    FROM dbo.sp_employee_daily_report r
    CROSS APPLY (
        SELECT IsPublicHoliday = CASE WHEN EXISTS (
                   SELECT 1 FROM dbo.holidays h
                   WHERE r.WorkDate BETWEEN CAST(h.from_date AS DATE) AND CAST(h.to_date AS DATE)) THEN 1 ELSE 0 END
    ) hol
    CROSS APPLY (
        SELECT
            IsPublicHoliday = hol.IsPublicHoliday,
            MissedPunch = ISNULL(r.MissedPunch, ''),
            IsAbsent    = ISNULL(r.IsAbsent, ''),
            HasPunchIn  = CASE WHEN ISNULL(r.PunchIn,  '') <> '' THEN 1 ELSE 0 END,
            HasPunchOut = CASE WHEN ISNULL(r.PunchOut, '') <> '' THEN 1 ELSE 0 END,
            IsExcluded  = CASE WHEN hol.IsPublicHoliday = 1                      THEN 1
                               WHEN ISNULL(r.IsAbsent, '') NOT IN ('', 'Absent') THEN 1
                               ELSE 0 END,
            PunchInMin  = DATEDIFF(MINUTE, '00:00:00', TRY_CAST(NULLIF(r.PunchIn,  '') AS TIME)),
            PunchOutMin = DATEDIFF(MINUTE, '00:00:00', TRY_CAST(NULLIF(r.PunchOut, '') AS TIME)),
            -- Fallback only, if the stored minutes text cannot be parsed: the row's own schedule
            LateThreshold  = COALESCE(DATEDIFF(MINUTE, '00:00:00', r.schedule_in)  + ISNULL(s.flexible_min, 0),
                                      CASE WHEN r.SchCode = '08:00 - 12:00' THEN 510 ELSE 540 END),
            EarlyThreshold = COALESCE(DATEDIFF(MINUTE, '00:00:00', r.schedule_out) - ISNULL(s.flexible_min, 0),
                                      CASE WHEN r.SchCode = '08:00 - 12:00' THEN 690 ELSE 960 END)
        FROM (SELECT 1 AS one) z
        LEFT JOIN dbo.schedules s ON s.schedule_id = r.ScheduleID
    ) b
    CROSS APPLY (
        SELECT
            IsLate     = CASE WHEN b.IsPublicHoliday = 1            THEN 0
                              WHEN ISNULL(r.LateMinutes, '') = ''   THEN 0
                              ELSE 1 END,
            IsEarlyOut = CASE WHEN b.IsPublicHoliday = 1              THEN 0
                              WHEN r.Shift = 'Night Shift'            THEN 0   -- OUT is on the next day
                              WHEN ISNULL(r.EarlyOutMinutes, '') = '' THEN 0
                              ELSE 1 END
    ) f
    CROSS APPLY (
        SELECT
            LateMin  = COALESCE(DATEDIFF(MINUTE, '00:00:00', TRY_CAST(r.LateMinutes AS TIME)),
                                CASE WHEN b.PunchInMin > b.LateThreshold THEN b.PunchInMin - b.LateThreshold END, 0),
            EarlyMin = COALESCE(DATEDIFF(MINUTE, '00:00:00', TRY_CAST(r.EarlyOutMinutes AS TIME)),
                                CASE WHEN b.PunchOutMin < b.EarlyThreshold THEN b.EarlyThreshold - b.PunchOutMin END, 0)
    ) m
    WHERE r.WorkDate BETWEEN @FromDate AND @ToDate;
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
/* =====================================================================
   Get_Team_Attendance  -  revised 2026-11-25

   Changes in this revision
   1. Late / Early-out now come from sp_employee_daily_report
      (LateMinutes / EarlyOutMinutes) instead of being recalculated here
      against 08:00 / 17:00. The dashboard therefore applies the same
      grace as the daily report (09:00, or 08:30 on HQ Friday) and the
      Friday half-day schedule.
   2. Missed check-in counts 'Missed IN' rows only (was: any missed punch).
   3. Missed check-out no longer counts employees who are still at work
      today.
   4. Leaves: approved leaves only (approve_reject_flag = 1), one count
      per employee per day, public holidays and week-offs not counted,
      leaves crossing the year boundary clipped to the requested year.
   5. Night-shift rows are not flagged as early-out.
   6. READ UNCOMMITTED removed (no dirty reads while the daily report is
      being rebuilt).
   7. Table variable replaced by a temp table so a deadlock retry starts
      clean; recursive CTEs removed.
   8. Stray PRINT after the final END removed.
   ===================================================================== */
/* Revised by 01_chx_db_changes.sql
   - @EmployeeID (CHX-04): limit every section to one team member.
   - Team from dbo.fn_GetManagerTeam, driven by attendance_settings
     TEAM_INCLUDE_MANAGER / TEAM_SCOPE (CHX-06). Defaults = previous behaviour.
   - Day flags from dbo.fn_AttendanceDayFlags, shared with
     Get_Team_Attendance_DrillDown so tiles and drill-down always agree (CHX-01).
*/
CREATE OR ALTER PROCEDURE [dbo].[Get_Team_Attendance]
    @sessionID     NVARCHAR(20)  = '',
    @Requestdate   NVARCHAR(25)  = '',
    @RequestYear   NVARCHAR(25)  = '',
    @Section       NVARCHAR(20)  = '',
    @EmployeeID    INT           = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Was READ UNCOMMITTED. To go back to the old behaviour, change this one line.
    SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
    SET DEADLOCK_PRIORITY LOW;

    DECLARE @Attempt   INT = 0;
    DECLARE @MaxRetry  INT = 3;

    WHILE (1 = 1)
    BEGIN
        BEGIN TRY

    ----------------------------------------------------------------
    -- 0. Defaults
    ----------------------------------------------------------------
    IF @Requestdate IS NULL OR @Requestdate = '' OR @Requestdate = 'Select date...'
        SET @Requestdate = CONVERT(VARCHAR(10), GETDATE(), 121);

    IF @RequestYear IS NULL OR @RequestYear = ''
        SET @RequestYear = CONVERT(VARCHAR(4), YEAR(GETDATE()));

    DECLARE @MgrID     INT  = TRY_CONVERT(INT, @sessionID);
    DECLARE @Yr        INT  = CONVERT(INT, @RequestYear);
    DECLARE @dt        DATE = CONVERT(DATE, @Requestdate, 121);
    DECLARE @Today     DATE = CAST(GETDATE() AS DATE);
    DECLARE @YearStart DATE = DATEFROMPARTS(@Yr, 1, 1);
    DECLARE @YearEnd   DATE = DATEFROMPARTS(@Yr, 12, 31);

    ----------------------------------------------------------------
    -- 1. Team membership (manager + active direct reports)
    ----------------------------------------------------------------
    CREATE TABLE #Team (empID INT PRIMARY KEY, mgr_flg INT);

    DECLARE @InclMgr BIT = ISNULL((SELECT TRY_CAST(setting_value AS BIT) FROM dbo.attendance_settings
                                   WHERE setting_key = 'TEAM_INCLUDE_MANAGER'), 1);
    DECLARE @Hier    BIT = CASE WHEN (SELECT setting_value FROM dbo.attendance_settings
                                      WHERE setting_key = 'TEAM_SCOPE') = 'HIERARCHY' THEN 1 ELSE 0 END;

    INSERT INTO #Team (empID, mgr_flg)
    SELECT t.empID, t.mgr_flg
    FROM dbo.fn_GetManagerTeam(@MgrID, @InclMgr, @Hier) t
    WHERE @EmployeeID IS NULL OR t.empID = @EmployeeID;

    DECLARE @WorkForce      INT = (SELECT COUNT(*) FROM #Team);
    DECLARE @ProjectMgrs    INT = (SELECT COUNT(*) FROM #Team WHERE mgr_flg = 1);

    ----------------------------------------------------------------
    -- 2. Calendar for the requested year, with public-holiday flag
    ----------------------------------------------------------------
    CREATE TABLE #Days (d DATE PRIMARY KEY, IsPublicHoliday BIT NOT NULL);

    ;WITH N AS (
        SELECT TOP (DATEDIFF(DAY, @YearStart, @YearEnd) + 1)
               CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS INT) AS n
        FROM sys.all_objects
    )
    INSERT INTO #Days (d, IsPublicHoliday)
    SELECT x.d,
           CASE WHEN EXISTS (
               SELECT 1 FROM dbo.holidays h
               WHERE x.d BETWEEN CAST(h.from_date AS DATE) AND CAST(h.to_date AS DATE)
           ) THEN 1 ELSE 0 END
    FROM N
    CROSS APPLY (SELECT DATEADD(DAY, N.n, @YearStart) AS d) x;

    ----------------------------------------------------------------
    -- 3. Pull the year's report rows ONCE, with violation flags
    --    Late / Early-out are taken from the daily report, so grace
    --    time and the Friday half-day are applied in one place only.
    ----------------------------------------------------------------
    CREATE TABLE #Calc (
        EmployeeID       INT          NOT NULL,
        WorkDate         DATE         NOT NULL,
        MissedPunch      NVARCHAR(20) NOT NULL,
        IsAbsent         NVARCHAR(100) NOT NULL,
        IsExcluded       BIT          NOT NULL DEFAULT 0,
        IsLate           INT          NOT NULL DEFAULT 0,
        LateMinutes      INT          NOT NULL DEFAULT 0,
        IsEarlyOut       INT          NOT NULL DEFAULT 0,
        EarlyOutMinutes  INT          NOT NULL DEFAULT 0,
        HasPunchIn       BIT          NOT NULL DEFAULT 0,
        HasPunchOut      BIT          NOT NULL DEFAULT 0,
        IsMissedIn       INT          NOT NULL DEFAULT 0,
        IsMissedOut      INT          NOT NULL DEFAULT 0,
        ExtraWorkMinutes INT          NOT NULL DEFAULT 0
    );

    INSERT INTO #Calc (
        EmployeeID, WorkDate, MissedPunch, IsAbsent,
        IsExcluded, IsLate, LateMinutes, IsEarlyOut, EarlyOutMinutes,
        HasPunchIn, HasPunchOut, IsMissedIn, IsMissedOut, ExtraWorkMinutes
    )
    SELECT f.EmployeeID, f.WorkDate, f.MissedPunch, f.IsAbsent,
           f.IsExcluded, f.IsLate, f.LateMinutes, f.IsEarlyOut, f.EarlyOutMinutes,
           f.HasPunchIn, f.HasPunchOut, f.IsMissedIn, f.IsMissedOut, f.ExtraWorkMinutes
    FROM dbo.fn_AttendanceDayFlags(@YearStart, @YearEnd) f
    WHERE f.EmployeeID IN (SELECT empID FROM #Team);

    ----------------------------------------------------------------
    -- RESULT 1: Daily KPI card for @dt
    ----------------------------------------------------------------
    IF @Section = '' OR @Section = 'kpi'
    SELECT
        @WorkForce   AS WorkForce,
        @ProjectMgrs AS ProjectManagers,
        ISNULL((SELECT COUNT(DISTINCT EmployeeID) FROM #Calc
                WHERE WorkDate = @dt AND HasPunchIn = 1), 0)  AS CheckedIn,
        ISNULL((SELECT COUNT(DISTINCT EmployeeID) FROM #Calc
                WHERE WorkDate = @dt AND HasPunchOut = 1), 0) AS CheckedOut,
        ISNULL((SELECT SUM(IsMissedIn)  FROM #Calc WHERE WorkDate = @dt), 0) AS MissedCheckIn,
        ISNULL((SELECT SUM(IsMissedOut) FROM #Calc WHERE WorkDate = @dt), 0) AS MissedCheckOut,
        ISNULL((SELECT SUM(IsLate)      FROM #Calc WHERE WorkDate = @dt), 0) AS GroupLateCount,
        ISNULL((SELECT SUM(IsEarlyOut)  FROM #Calc WHERE WorkDate = @dt), 0) AS GroupEarlyCount,
        ISNULL((SELECT COUNT(*) FROM #Calc
                WHERE WorkDate = @dt AND IsAbsent = 'Absent'), 0) AS AbsentCount,
        -- Approved leaves only, one per employee
        ISNULL((SELECT COUNT(DISTINCT el.employee_id) FROM dbo.employee_leaves el
                WHERE el.employee_id IN (SELECT empID FROM #Team)
                  AND el.approve_reject_flag = 1
                  AND @dt BETWEEN CAST(el.from_date AS DATE) AND CAST(el.to_date AS DATE)), 0) AS ApprovedLeaves,
        dbo.fn_GetTimeFormat(ISNULL((SELECT SUM(LateMinutes + EarlyOutMinutes)
                FROM #Calc WHERE WorkDate = @dt), 0)) AS MissedHrs,
        dbo.fn_GetTimeFormat(ISNULL((SELECT SUM(ExtraWorkMinutes)
                FROM #Calc WHERE WorkDate = @dt), 0)) AS OvertimeHrs;

    ----------------------------------------------------------------
    -- RESULT 2: Monthly Violations chart (always 12 rows)
    ----------------------------------------------------------------
    IF @Section = '' OR @Section = 'violations'
    BEGIN
        SELECT
            ms.Mnth                    AS ViolationMnth,
            @Yr                        AS LeaveYear,
            ISNULL(a.LateCnt, 0)       AS LateCnt,
            ISNULL(a.EarlyCnt, 0)      AS EarlyCnt,
            ISNULL(a.MissedInCnt, 0)   AS MissedIn,
            ISNULL(a.MissedOutCnt, 0)  AS MissedOut
        FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12)) ms(Mnth)
        LEFT JOIN (
            SELECT
                MONTH(WorkDate)  AS Mnth,
                SUM(IsLate)      AS LateCnt,
                SUM(IsEarlyOut)  AS EarlyCnt,
                SUM(IsMissedIn)  AS MissedInCnt,
                SUM(IsMissedOut) AS MissedOutCnt
            FROM #Calc
            GROUP BY MONTH(WorkDate)
        ) a ON a.Mnth = ms.Mnth
        ORDER BY ms.Mnth;
    END

    ----------------------------------------------------------------
    -- RESULT 3: Monthly Leave Analytics (one row per employee/month)
    ----------------------------------------------------------------
    IF @Section = '' OR @Section = 'leaves'
    BEGIN
        CREATE TABLE #LvsAbs (
            employeeid INT NOT NULL,
            leaveMnth  INT NOT NULL,
            leaveYr    INT NOT NULL,
            leaveCnt   INT NOT NULL DEFAULT 0,
            absentCnt  INT NOT NULL DEFAULT 0,
            PRIMARY KEY (employeeid, leaveMnth)
        );

        -- Seed 12 months for every team member
        INSERT INTO #LvsAbs (employeeid, leaveMnth, leaveYr)
        SELECT TE.empID, ms.Mnth, @Yr
        FROM #Team TE
        CROSS JOIN (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12)) ms(Mnth);

        -- Approved leave days per employee/month.
        --   * #Days only holds the requested year, so leaves crossing the
        --     year boundary are clipped automatically.
        --   * DISTINCT: overlapping leave requests count a day once.
        --   * Public holidays are not counted.
        --   * Days the daily report marks as WeekOff are not counted
        --     (only known for dates already processed; future week-offs
        --     inside a booked leave are still counted until that day runs).
        UPDATE la
           SET leaveCnt = lv.LeaveCount
        FROM #LvsAbs la
        JOIN (
            SELECT x.employee_id, MONTH(x.d) AS Mnth, COUNT(*) AS LeaveCount
            FROM (
                SELECT DISTINCT el.employee_id, dy.d
                FROM dbo.employee_leaves el
                JOIN #Days dy
                  ON dy.d BETWEEN CAST(el.from_date AS DATE) AND CAST(el.to_date AS DATE)
                WHERE el.employee_id IN (SELECT empID FROM #Team)
                  AND el.approve_reject_flag = 1
                  AND dy.IsPublicHoliday = 0
                  AND NOT EXISTS (
                        SELECT 1 FROM #Calc c
                        WHERE c.EmployeeID = el.employee_id
                          AND c.WorkDate   = dy.d
                          AND c.IsAbsent   = 'WeekOff')
            ) x
            GROUP BY x.employee_id, MONTH(x.d)
        ) lv
          ON la.employeeid = lv.employee_id
         AND la.leaveMnth  = lv.Mnth;

        -- Absent days per employee/month (from the daily report rows already loaded)
        UPDATE la
           SET absentCnt = ab.AbsntDays
        FROM #LvsAbs la
        JOIN (
            SELECT EmployeeID, MONTH(WorkDate) AS Mnth, COUNT(DISTINCT WorkDate) AS AbsntDays
            FROM #Calc
            WHERE IsAbsent = 'Absent'
            GROUP BY EmployeeID, MONTH(WorkDate)
        ) ab
          ON la.employeeid = ab.EmployeeID
         AND la.leaveMnth  = ab.Mnth;

        SELECT
            employeeid,
            leaveMnth  AS LVMonth,
            leaveYr    AS LeaveYear,
            leaveCnt   AS LeaveCount,
            absentCnt  AS AbsentCount
        FROM #LvsAbs
        ORDER BY employeeid, leaveYr, leaveMnth;
    END

            -- Clean up and exit the retry loop.
            IF OBJECT_ID('tempdb..#LvsAbs') IS NOT NULL DROP TABLE #LvsAbs;
            IF OBJECT_ID('tempdb..#Calc')   IS NOT NULL DROP TABLE #Calc;
            IF OBJECT_ID('tempdb..#Days')   IS NOT NULL DROP TABLE #Days;
            IF OBJECT_ID('tempdb..#Team')   IS NOT NULL DROP TABLE #Team;
            BREAK;
        END TRY
        BEGIN CATCH
            IF OBJECT_ID('tempdb..#LvsAbs') IS NOT NULL DROP TABLE #LvsAbs;
            IF OBJECT_ID('tempdb..#Calc')   IS NOT NULL DROP TABLE #Calc;
            IF OBJECT_ID('tempdb..#Days')   IS NOT NULL DROP TABLE #Days;
            IF OBJECT_ID('tempdb..#Team')   IS NOT NULL DROP TABLE #Team;

            IF ERROR_NUMBER() = 1205 AND @Attempt < @MaxRetry
            BEGIN
                SET @Attempt += 1;
                WAITFOR DELAY '00:00:00.200';
                CONTINUE;
            END;

            THROW;
        END CATCH
    END
END
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO

/* =====================================================================
   Get_Team_Attendance_Drilldown

   Employee-level detail behind each figure on the Get_Team_Attendance
   KPI card (RESULT 1), for the on-screen drill-down and the Excel
   download.

   @sessionID    employee_id of the logged-in manager
   @Requestdate  day of the KPI card (default: today)
   @Kpi          which figure to drill into; blank = all of them
                 (one row per employee per KPI the employee falls in,
                  suitable for a single Excel export)

        workforce   WorkForce          missedin    MissedCheckIn
        managers    ProjectManagers    missedout   MissedCheckOut
        checkedin   CheckedIn          late        GroupLateCount
        checkedout  CheckedOut         early       GroupEarlyCount
        absent      AbsentCount        leaves      ApprovedLeaves
        missedhrs   MissedHrs          overtime    OvertimeHrs

   The rules for each KPI are the same as in the revised
   Get_Team_Attendance, so the number of rows returned for a KPI equals
   the count shown on the card. If a rule is changed in one procedure,
   change it in the other as well.

   Revised by 01_chx_db_changes.sql (CHX-01 / 04 / 06 / 19):
     - team from dbo.fn_GetManagerTeam + attendance_settings (default =
       manager + active direct reports, exactly as before)
     - @EmployeeID limits the rows to one team member
     - @Kpi also accepts the sheet names (WorkForce, GroupLateCount, ...)
       and 'all'
     - EmployeeID column added (second column)
   ===================================================================== */
CREATE OR ALTER PROCEDURE [dbo].[Get_Team_Attendance_Drilldown]
    @sessionID     NVARCHAR(20)  = '',
    @Requestdate   NVARCHAR(25)  = '',
    @Kpi           NVARCHAR(30)  = '',
    @EmployeeID    INT           = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
    SET DEADLOCK_PRIORITY LOW;

    IF @Requestdate IS NULL OR @Requestdate = '' OR @Requestdate = 'Select date...'
        SET @Requestdate = CONVERT(VARCHAR(10), GETDATE(), 121);

    SET @Kpi = LOWER(LTRIM(RTRIM(ISNULL(@Kpi, ''))));

    DECLARE @MgrID  INT  = TRY_CONVERT(INT, @sessionID);
    DECLARE @dt     DATE = CONVERT(DATE, @Requestdate, 121);
    DECLARE @Today  DATE = CAST(GETDATE() AS DATE);

    -- Team rule shared with Get_Team_Attendance (CHX-06 / CHX-19)
    DECLARE @InclMgr BIT = ISNULL((SELECT TRY_CAST(setting_value AS BIT) FROM dbo.attendance_settings
                                   WHERE setting_key = 'TEAM_INCLUDE_MANAGER'), 1);
    DECLARE @Hier    BIT = CASE WHEN (SELECT setting_value FROM dbo.attendance_settings
                                      WHERE setting_key = 'TEAM_SCOPE') = 'HIERARCHY' THEN 1 ELSE 0 END;

    DECLARE @IsPublicHoliday BIT =
        CASE WHEN EXISTS (SELECT 1 FROM dbo.holidays h
                          WHERE @dt BETWEEN CAST(h.from_date AS DATE) AND CAST(h.to_date AS DATE))
             THEN 1 ELSE 0 END;

    ;WITH Team AS (
        -- Same team as Get_Team_Attendance (dbo.fn_GetManagerTeam + attendance_settings)
        SELECT em.employee_id, em.emp_no, em.firstname_eng, em.manager_flag,
               em.organization_id, em.department_id, em.business_unit_id,
               em.employee_type_id, em.manager_id
        FROM dbo.fn_GetManagerTeam(@MgrID, @InclMgr, @Hier) tm
        JOIN dbo.employee_master em ON em.employee_id = tm.empID
        WHERE @EmployeeID IS NULL OR tm.empID = @EmployeeID
    ),
    Base AS (
        SELECT
            t.employee_id,
            t.emp_no,
            t.firstname_eng,
            t.manager_flag,
            org.entity_name                AS Organization,
            parent_org.organization_eng    AS ParentOrganization,
            bu.business_unit_name_eng      AS BusinessUnit,
            dep.department_name_eng        AS Department,
            etype.employee_type_eng        AS EmployeeType,
            mgr.emp_no                     AS ManagerNo,
            mgr.firstname_eng              AS ManagerName,
            r.WorkDay, r.Shift, r.SchCode,
            r.PunchIn, r.PunchOut,
            r.LocationIn, r.LocationOut, r.DeviceIn, r.DeviceOut,
            r.DailyWorkedHrs, r.DailyMissedHrs, r.DailyExtraWork,
            r.LateMinutes   AS LateText,
            r.EarlyOutMinutes AS EarlyText,
            r.AttendanceStatus,
            HasReportRow = CASE WHEN r.EmployeeID IS NOT NULL THEN 1 ELSE 0 END,
            MissedPunch  = ISNULL(r.MissedPunch, ''),
            IsAbsent     = ISNULL(r.IsAbsent, ''),
            HasPunchIn   = CASE WHEN ISNULL(r.PunchIn,  '') <> '' THEN 1 ELSE 0 END,
            HasPunchOut  = CASE WHEN ISNULL(r.PunchOut, '') <> '' THEN 1 ELSE 0 END,
            IsExcluded   = CASE WHEN @IsPublicHoliday = 1                         THEN 1
                                WHEN ISNULL(r.IsAbsent, '') NOT IN ('', 'Absent') THEN 1
                                ELSE 0 END,
            PunchInMin   = DATEDIFF(MINUTE, '00:00:00', TRY_CAST(NULLIF(r.PunchIn,  '') AS TIME)),
            PunchOutMin  = DATEDIFF(MINUTE, '00:00:00', TRY_CAST(NULLIF(r.PunchOut, '') AS TIME)),
            LateThreshold  = CASE WHEN r.SchCode = '08:00 - 12:00' THEN 510 ELSE 540 END,
            EarlyThreshold = CASE WHEN r.SchCode = '08:00 - 12:00' THEN 690 ELSE 960 END,
            ExtraWorkMin = CASE WHEN ISNULL(r.DailyExtraWork, '') = '' THEN 0
                                ELSE ISNULL(DATEDIFF(MINUTE, '00:00:00', TRY_CAST(r.DailyExtraWork AS TIME)), 0) END,
            lv.LeaveType, lv.LeaveFrom, lv.LeaveTo
        FROM Team t
        LEFT JOIN dbo.organizations  org        ON t.organization_id  = org.organization_id
        LEFT JOIN dbo.organizations  parent_org ON org.parent_id      = parent_org.organization_id
        LEFT JOIN dbo.business_units bu         ON t.business_unit_id = bu.business_unit_id
        LEFT JOIN dbo.departments    dep        ON t.department_id    = dep.department_id
        LEFT JOIN dbo.employee_type  etype      ON t.employee_type_id = etype.employee_type_id
        LEFT JOIN dbo.employee_master mgr       ON t.manager_id       = mgr.employee_id
        LEFT JOIN dbo.sp_employee_daily_report r
               ON r.EmployeeID = t.employee_id AND r.WorkDate = @dt
        OUTER APPLY (
            -- Approved leave covering the day (latest request if more than one)
            SELECT TOP 1 lt.leave_type_eng          AS LeaveType,
                         CAST(el.from_date AS DATE) AS LeaveFrom,
                         CAST(el.to_date   AS DATE) AS LeaveTo
            FROM dbo.employee_leaves el
            LEFT JOIN dbo.leave_types lt ON el.leave_type_id = lt.leave_type_id
            WHERE el.employee_id = t.employee_id
              AND el.approve_reject_flag = 1
              AND @dt BETWEEN CAST(el.from_date AS DATE) AND CAST(el.to_date AS DATE)
            ORDER BY el.from_date DESC
        ) lv
    ),
    Flags AS (
        SELECT b.*,
            IsLate     = CASE WHEN b.HasReportRow = 0            THEN 0
                              WHEN @IsPublicHoliday = 1          THEN 0
                              WHEN ISNULL(b.LateText, '') = ''   THEN 0
                              ELSE 1 END,
            IsEarlyOut = CASE WHEN b.HasReportRow = 0            THEN 0
                              WHEN @IsPublicHoliday = 1          THEN 0
                              WHEN b.Shift = 'Night Shift'       THEN 0
                              WHEN ISNULL(b.EarlyText, '') = ''  THEN 0
                              ELSE 1 END,
            IsMissedIn  = CASE WHEN b.IsExcluded = 0 AND b.MissedPunch = 'Missed IN' THEN 1 ELSE 0 END,
            IsMissedOut = CASE WHEN b.IsExcluded = 0
                                AND (b.MissedPunch = 'Missed OUT'
                                     OR (b.HasPunchIn = 1 AND b.HasPunchOut = 0 AND @dt < @Today))
                               THEN 1 ELSE 0 END
        FROM Base b
    ),
    Mins AS (
        SELECT f.*,
            LateMin  = CASE WHEN f.IsLate = 1 THEN COALESCE(
                           DATEDIFF(MINUTE, '00:00:00', TRY_CAST(f.LateText AS TIME)),
                           CASE WHEN f.PunchInMin > f.LateThreshold THEN f.PunchInMin - f.LateThreshold END,
                           0) ELSE 0 END,
            EarlyMin = CASE WHEN f.IsEarlyOut = 1 THEN COALESCE(
                           DATEDIFF(MINUTE, '00:00:00', TRY_CAST(f.EarlyText AS TIME)),
                           CASE WHEN f.PunchOutMin < f.EarlyThreshold THEN f.EarlyThreshold - f.PunchOutMin END,
                           0) ELSE 0 END
        FROM Flags f
    )
    SELECT
        k.KpiName                              AS KPI,
        m.employee_id                          AS EmployeeID,
        m.emp_no                               AS EmployeeNo,        -- SAP ID
        m.firstname_eng                        AS EmployeeName,
        m.Organization,
        m.ParentOrganization,
        m.BusinessUnit,
        m.Department,
        m.EmployeeType,
        m.ManagerNo,
        m.ManagerName,
        CONVERT(VARCHAR(10), @dt, 105)         AS WorkDate,          -- dd-mm-yyyy, as in the report preview
        ISNULL(m.WorkDay, DATENAME(WEEKDAY, @dt)) AS WorkDay,
        ISNULL(m.SchCode, '')                  AS Schedule,
        ISNULL(m.Shift, '')                    AS Shift,
        ISNULL(m.PunchIn, '')                  AS PunchIn,
        ISNULL(m.PunchOut, '')                 AS PunchOut,
        ISNULL(m.LocationIn, '')               AS LocationIn,
        ISNULL(m.LocationOut, '')              AS LocationOut,
        ISNULL(m.DeviceIn, '')                 AS DeviceIn,
        ISNULL(m.DeviceOut, '')                AS DeviceOut,
        ISNULL(m.DailyWorkedHrs, '')           AS WorkedHrs,
        CASE WHEN m.IsLate = 1     THEN dbo.fn_GetTimeFormat(m.LateMin)  ELSE '' END AS LateBy,
        CASE WHEN m.IsEarlyOut = 1 THEN dbo.fn_GetTimeFormat(m.EarlyMin) ELSE '' END AS EarlyBy,
        CASE WHEN m.LateMin + m.EarlyMin > 0
             THEN dbo.fn_GetTimeFormat(m.LateMin + m.EarlyMin) ELSE '' END           AS MissedHrs,
        CASE WHEN m.ExtraWorkMin > 0 THEN dbo.fn_GetTimeFormat(m.ExtraWorkMin) ELSE '' END AS OvertimeHrs,
        m.MissedPunch,
        m.IsAbsent                             AS DayStatus,
        ISNULL(m.AttendanceStatus, N'')        AS AttendanceStatus,
        ISNULL(m.LeaveType, '')                AS LeaveType,
        m.LeaveFrom,
        m.LeaveTo
    FROM Mins m
    CROSS APPLY (VALUES
        (1,  'workforce',  'WorkForce',        1),
        (2,  'managers',   'ProjectManagers',  CASE WHEN m.manager_flag = 1 THEN 1 ELSE 0 END),
        (3,  'checkedin',  'CheckedIn',        m.HasPunchIn),
        (4,  'checkedout', 'CheckedOut',       m.HasPunchOut),
        (5,  'missedin',   'MissedCheckIn',    m.IsMissedIn),
        (6,  'missedout',  'MissedCheckOut',   m.IsMissedOut),
        (7,  'late',       'GroupLateCount',   m.IsLate),
        (8,  'early',      'GroupEarlyCount',  m.IsEarlyOut),
        (9,  'absent',     'AbsentCount',      CASE WHEN m.IsAbsent = 'Absent' THEN 1 ELSE 0 END),
        (10, 'leaves',     'ApprovedLeaves',   CASE WHEN m.LeaveFrom IS NOT NULL THEN 1 ELSE 0 END),
        (11, 'missedhrs',  'MissedHrs',        CASE WHEN m.LateMin + m.EarlyMin > 0 THEN 1 ELSE 0 END),
        (12, 'overtime',   'OvertimeHrs',      CASE WHEN m.ExtraWorkMin > 0 THEN 1 ELSE 0 END)
    ) k (SortNo, KpiKey, KpiName, IsMember)
    WHERE k.IsMember = 1
      AND (@Kpi IN ('', 'all') OR @Kpi = k.KpiKey OR @Kpi = LOWER(k.KpiName))
    ORDER BY k.SortNo, m.firstname_eng, m.emp_no;
END
GO
PRINT '3b. fn_GetManagerTeam, fn_AttendanceDayFlags, Get_Team_Attendance, Get_Team_Attendance_DrillDown updated.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- ── 4. CHX-21: audit_log records what changed ───────────────────────────────
IF COL_LENGTH('dbo.audit_log', 'action')             IS NULL ALTER TABLE dbo.audit_log ADD action             VARCHAR(20)    NULL;
IF COL_LENGTH('dbo.audit_log', 'entity')             IS NULL ALTER TABLE dbo.audit_log ADD entity             VARCHAR(100)   NULL;
IF COL_LENGTH('dbo.audit_log', 'record_id')          IS NULL ALTER TABLE dbo.audit_log ADD record_id          VARCHAR(50)    NULL;
IF COL_LENGTH('dbo.audit_log', 'target_employee_id') IS NULL ALTER TABLE dbo.audit_log ADD target_employee_id INT            NULL;
IF COL_LENGTH('dbo.audit_log', 'old_values')         IS NULL ALTER TABLE dbo.audit_log ADD old_values         NVARCHAR(MAX)  NULL;
IF COL_LENGTH('dbo.audit_log', 'new_values')         IS NULL ALTER TABLE dbo.audit_log ADD new_values         NVARCHAR(MAX)  NULL;
IF COL_LENGTH('dbo.audit_log', 'reason')             IS NULL ALTER TABLE dbo.audit_log ADD reason             NVARCHAR(1000) NULL;
PRINT '4a. audit_log columns ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_audit_log_created_at' AND object_id = OBJECT_ID('dbo.audit_log'))
    CREATE INDEX IX_audit_log_created_at ON dbo.audit_log (created_at DESC);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_audit_log_target_emp' AND object_id = OBJECT_ID('dbo.audit_log'))
    CREATE INDEX IX_audit_log_target_emp ON dbo.audit_log (target_employee_id, created_at DESC);
PRINT '4b. audit_log indexes ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- ── 5. CHX-14: device monitoring ────────────────────────────────────────────
IF COL_LENGTH('dbo.devices', 'location_name')    IS NULL ALTER TABLE dbo.devices ADD location_name    NVARCHAR(200)  NULL;
IF COL_LENGTH('dbo.devices', 'last_seen_at')     IS NULL ALTER TABLE dbo.devices ADD last_seen_at     DATETIME       NULL;
IF COL_LENGTH('dbo.devices', 'last_punch_at')    IS NULL ALTER TABLE dbo.devices ADD last_punch_at    DATETIME       NULL;
IF COL_LENGTH('dbo.devices', 'last_sync_at')     IS NULL ALTER TABLE dbo.devices ADD last_sync_at     DATETIME       NULL;
IF COL_LENGTH('dbo.devices', 'last_sync_status') IS NULL ALTER TABLE dbo.devices ADD last_sync_status VARCHAR(10)    NULL;
IF COL_LENGTH('dbo.devices', 'last_error')       IS NULL ALTER TABLE dbo.devices ADD last_error       NVARCHAR(1000) NULL;

IF OBJECT_ID('dbo.job_run_log') IS NULL
    CREATE TABLE dbo.job_run_log (
        id              BIGINT IDENTITY(1,1) PRIMARY KEY,
        job_name        VARCHAR(100)  NOT NULL,   -- e.g. 'BioStar sync', 'Populate_Employee_Daily_Report', 'Daily TAS email'
        started_at      DATETIME      NOT NULL,
        finished_at     DATETIME      NULL,
        status          VARCHAR(10)   NOT NULL,   -- running | success | failed
        rows_processed  INT           NULL,
        error           NVARCHAR(MAX) NULL,
        CONSTRAINT CK_job_run_log_status CHECK (status IN ('running', 'success', 'failed'))
    );
PRINT '5a. devices columns and job_run_log ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_job_run_log_name' AND object_id = OBJECT_ID('dbo.job_run_log'))
    CREATE INDEX IX_job_run_log_name ON dbo.job_run_log (job_name, started_at DESC);
PRINT '5b. job_run_log index ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- ── 6. CHX-16/18: org-wide team flag on roles (replaces the hardcoded role 18) ─
IF COL_LENGTH('dbo.sec_roles', 'org_wide_team_flag') IS NULL
    ALTER TABLE dbo.sec_roles ADD org_wide_team_flag BIT NOT NULL
        CONSTRAINT DF_sec_roles_org_wide_team_flag DEFAULT (0);
PRINT '6a. sec_roles.org_wide_team_flag ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- Role 18 is the role the backend treats as org-wide today: keep that.
UPDATE dbo.sec_roles SET org_wide_team_flag = 1 WHERE role_id = 18 AND org_wide_team_flag = 0;
PRINT '6b. Role 18 flagged org-wide (same as today).';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
-- ── 7. Menu entries for the two new pages (path = lower-case name, spaces -> '-') ─
DECLARE @SettingsModule INT = (SELECT module_id FROM dbo.sec_modules WHERE module_name = 'Settings');
DECLARE @DevicesModule  INT = (SELECT module_id FROM dbo.sec_modules WHERE module_name = 'Devices');
IF @SettingsModule IS NULL OR @DevicesModule IS NULL
    THROW 51010, 'Modules Settings / Devices not found in sec_modules.', 1;

IF NOT EXISTS (SELECT 1 FROM dbo.sec_sub_modules WHERE sub_module_name = N'Audit Log' AND module_id = @SettingsModule)
    INSERT INTO dbo.sec_sub_modules (sub_module_name, module_id, created_id, created_date, last_updated_id, last_updated_date)
    VALUES (N'Audit Log', @SettingsModule, 1, GETDATE(), 1, GETDATE());
IF NOT EXISTS (SELECT 1 FROM dbo.sec_sub_modules WHERE sub_module_name = N'Device Monitoring' AND module_id = @DevicesModule)
    INSERT INTO dbo.sec_sub_modules (sub_module_name, module_id, created_id, created_date, last_updated_id, last_updated_date)
    VALUES (N'Device Monitoring', @DevicesModule, 1, GETDATE(), 1, GETDATE());

-- Admin (role 1): view both pages. Grant other roles from the Privileges screen.
INSERT INTO dbo.sec_role_privileges (role_id, sub_module_id, scope, access_flag, view_flag, create_flag, edit_flag, delete_flag,
                                     created_id, created_date, last_updated_id, last_updated_date)
SELECT 1, sm.sub_module_id, N'ALL', 1, 1, 0, 0, 0, 1, GETDATE(), 1, GETDATE()
FROM dbo.sec_sub_modules sm
WHERE ((sm.sub_module_name = N'Audit Log' AND sm.module_id = @SettingsModule)
    OR (sm.sub_module_name = N'Device Monitoring' AND sm.module_id = @DevicesModule))
  AND NOT EXISTS (SELECT 1 FROM dbo.sec_role_privileges rp WHERE rp.role_id = 1 AND rp.sub_module_id = sm.sub_module_id);
PRINT '7. Menu entries ready.';
GO
IF @@TRANCOUNT = 0 SET NOEXEC ON;   -- an earlier step failed: skip the rest
GO
IF @@TRANCOUNT > 0
BEGIN
    COMMIT TRANSACTION;
    PRINT '==========================================================';
    PRINT 'All CHX database changes committed.';
    PRINT 'Next: 03_chx10_regenerate_daily_report.sql for the dates since';
    PRINT '      11 Dec 2026 09:44 (and any range PCP asks for).';
    PRINT '==========================================================';
END
GO
SET NOEXEC OFF;   -- always re-enable execution for this session
GO
IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRANSACTION;
    PRINT 'Rolled back.';
END
ELSE IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE name = 'fn_ResolveEmployeeSchedule')
    PRINT 'NOTHING WAS CHANGED: a step failed and the whole script was rolled back. See the first error above.';
GO
