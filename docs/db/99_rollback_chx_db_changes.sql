/* =============================================================================
   Chronexa: roll back 01_chx_db_changes.sql            99_rollback_chx_db_changes.sql
   -----------------------------------------------------------------------------
   Restores Populate_Employee_Daily_Report, Get_Team_Attendance and
   Get_Team_Attendance_DrillDown exactly as they were before 01 ran (from
   dbo.chx_object_backup) and drops the functions 01 added for them.

   Kept on purpose (harmless, and dropping them would lose data):
     fn_GetTimeFormat, fn_GetLocationName (the restored procedures need them),
     attendance_default_schedule, attendance_settings, audit_log / devices
     columns, job_run_log, sec_roles.org_wide_team_flag, the two menu entries,
     chx_object_backup.
   After a rollback, rerun 03_chx10_regenerate_daily_report.sql for any day
   processed in between if the old results are needed.
   ============================================================================= */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'Chronexa'
    THROW 54000, 'Run this script in the Chronexa database.', 1;
IF OBJECT_ID('dbo.chx_object_backup') IS NULL
    THROW 54001, 'dbo.chx_object_backup not found: 01_chx_db_changes.sql never ran here.', 1;

BEGIN TRANSACTION;

DECLARE @name SYSNAME, @def NVARCHAR(MAX);
DECLARE c CURSOR LOCAL FAST_FORWARD FOR
    SELECT b.object_name, b.definition
    FROM dbo.chx_object_backup b
    WHERE b.script_name = '01_chx_db_changes'
      AND b.backup_id = (SELECT MIN(b2.backup_id) FROM dbo.chx_object_backup b2
                         WHERE b2.object_name = b.object_name AND b2.script_name = '01_chx_db_changes');
OPEN c;
FETCH NEXT FROM c INTO @name, @def;
WHILE @@FETCH_STATUS = 0
BEGIN
    -- Drop the current version and run the stored text exactly as it was.
    -- (Re-apply any GRANT EXECUTE on these procedures if your environment uses them.)
    IF OBJECT_ID(N'dbo.' + QUOTENAME(@name)) IS NOT NULL
    BEGIN
        DECLARE @drop NVARCHAR(400) = N'DROP PROCEDURE dbo.' + QUOTENAME(@name) + N';';
        EXEC sys.sp_executesql @drop;
    END
    EXEC sys.sp_executesql @def;
    PRINT CONCAT('Restored ', @name);
    FETCH NEXT FROM c INTO @name, @def;
END
CLOSE c; DEALLOCATE c;

IF OBJECT_ID('dbo.fn_ResolveEmployeeSchedule') IS NOT NULL DROP FUNCTION dbo.fn_ResolveEmployeeSchedule;
IF OBJECT_ID('dbo.fn_AttendanceDayFlags')      IS NOT NULL DROP FUNCTION dbo.fn_AttendanceDayFlags;
IF OBJECT_ID('dbo.fn_GetManagerTeam')          IS NOT NULL DROP FUNCTION dbo.fn_GetManagerTeam;

COMMIT TRANSACTION;
PRINT 'Rollback complete.';
