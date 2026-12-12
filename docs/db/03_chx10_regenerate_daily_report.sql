/* =============================================================================
   Chronexa: CHX-10 regenerate the daily attendance report   03_chx10_regenerate_daily_report.sql
   -----------------------------------------------------------------------------
   Re-runs Populate_Employee_Daily_Report for every day from @FromDate to
   @ToDate, so stored late / early / missed-hours values follow the current
   rules (01_chx_db_changes.sql: schedule-driven, effective-dated).

   Run it
     a) straight after 01_chx_db_changes.sql for the days since the 11 Dec 2026
        09:44 deployment (procedures failed on the missing fn_GetTimeFormat /
        fn_GetLocationName, so those days may be missing or stale), and
     b) for the historical range PCP agrees for CHX-10.

   Each day is its own transaction inside the procedure: a failed day keeps its
   previous rows and the run continues. Re-running is safe.
   Before / after figures per month are printed for the PCP evidence pack.
   ============================================================================= */
SET NOCOUNT ON;

DECLARE @FromDate DATE = '2026-10-01';   -- << CHX-10 range agreed: 1 Oct 2026 to today
DECLARE @ToDate   DATE = CAST(GETDATE() AS DATE);

IF DB_NAME() <> N'Chronexa'
    THROW 53000, 'Run this script in the Chronexa database.', 1;
IF OBJECT_ID('dbo.fn_ResolveEmployeeSchedule') IS NULL
    THROW 53001, 'Run 01_chx_db_changes.sql first.', 1;
IF @ToDate < @FromDate
    THROW 53002, '@ToDate is before @FromDate.', 1;

-- ── Before ───────────────────────────────────────────────────────────────────
IF OBJECT_ID('tempdb..#before') IS NOT NULL DROP TABLE #before;
SELECT FORMAT(WorkDate, 'yyyy-MM') AS Mth,
       COUNT(*) AS Rows_,
       SUM(CASE WHEN ISNULL(LateMinutes, '') <> '' THEN 1 ELSE 0 END) AS LateRows,
       SUM(CASE WHEN ISNULL(EarlyOutMinutes, '') <> '' THEN 1 ELSE 0 END) AS EarlyRows,
       -- Late between 08:31 and 09:00 on a non-Friday: must be 0 under the 09:00 rule
       SUM(CASE WHEN ISNULL(LateMinutes, '') <> ''
                 AND TRY_CAST(NULLIF(PunchIn, '') AS TIME) >  '08:30'
                 AND TRY_CAST(NULLIF(PunchIn, '') AS TIME) <= '09:00'
                 AND DATENAME(WEEKDAY, WorkDate) <> 'Friday' THEN 1 ELSE 0 END) AS LateUnder0900
INTO #before
FROM dbo.sp_employee_daily_report
WHERE WorkDate BETWEEN @FromDate AND @ToDate
GROUP BY FORMAT(WorkDate, 'yyyy-MM');

INSERT INTO dbo.data_reprocess_log (org_id, employee_id, from_date, to_date, updateAll, status, createdBy, createdOn)
VALUES (NULL, NULL, @FromDate, @ToDate, 1, CONCAT(N'RUNNING (started by ', SUSER_SNAME(), N')'), 1, GETDATE());   -- createdBy is a user id: 1 = system
DECLARE @ReprocessID NUMERIC(18,0) = SCOPE_IDENTITY();

-- ── Regenerate day by day ────────────────────────────────────────────────────
DECLARE @d DATE = @FromDate, @ok INT = 0, @failed INT = 0, @msg NVARCHAR(4000);
WHILE @d <= @ToDate
BEGIN
    BEGIN TRY
        EXEC dbo.Populate_Employee_Daily_Report @ProcessDate = @d;
        SET @ok += 1;
    END TRY
    BEGIN CATCH
        SET @failed += 1;
        SET @msg = CONCAT('FAILED ', CONVERT(VARCHAR(10), @d, 120), ': ', ERROR_MESSAGE());
        RAISERROR (@msg, 0, 1) WITH NOWAIT;   -- report and continue with the next day
    END CATCH;
    SET @d = DATEADD(DAY, 1, @d);
END

UPDATE dbo.data_reprocess_log
SET status = CASE WHEN @failed = 0 THEN 'SUCCESS' ELSE CONCAT('DONE WITH ', @failed, ' FAILED DAY(S)') END,
    updatedBy = 1, updatedOn = GETDATE()
WHERE log_id = @ReprocessID;

PRINT CONCAT('Days regenerated: ', @ok, '   failed: ', @failed, '   (details: sp_employee_daily_report_log)');

-- ── After, side by side ──────────────────────────────────────────────────────
;WITH after_ AS (
    SELECT FORMAT(WorkDate, 'yyyy-MM') AS Mth,
           COUNT(*) AS Rows_,
           SUM(CASE WHEN ISNULL(LateMinutes, '') <> '' THEN 1 ELSE 0 END) AS LateRows,
           SUM(CASE WHEN ISNULL(EarlyOutMinutes, '') <> '' THEN 1 ELSE 0 END) AS EarlyRows,
           SUM(CASE WHEN ISNULL(LateMinutes, '') <> ''
                     AND TRY_CAST(NULLIF(PunchIn, '') AS TIME) >  '08:30'
                     AND TRY_CAST(NULLIF(PunchIn, '') AS TIME) <= '09:00'
                     AND DATENAME(WEEKDAY, WorkDate) <> 'Friday' THEN 1 ELSE 0 END) AS LateUnder0900
    FROM dbo.sp_employee_daily_report
    WHERE WorkDate BETWEEN @FromDate AND @ToDate
    GROUP BY FORMAT(WorkDate, 'yyyy-MM')
)
SELECT COALESCE(a.Mth, b.Mth) AS Month,
       b.Rows_ AS RowsBefore,       a.Rows_ AS RowsAfter,
       b.LateRows AS LateBefore,    a.LateRows AS LateAfter,
       b.EarlyRows AS EarlyBefore,  a.EarlyRows AS EarlyAfter,
       b.LateUnder0900 AS LateUnder0900Before,
       a.LateUnder0900 AS LateUnder0900After   -- expect 0 unless an assigned schedule says otherwise
FROM after_ a
FULL JOIN #before b ON b.Mth = a.Mth
ORDER BY 1;

-- Days that failed, with the reason
SELECT ProcessDate, Status, ErrorMessage
FROM dbo.sp_employee_daily_report_log
WHERE ProcessDate BETWEEN @FromDate AND @ToDate AND Status = 'FAILED'
  AND StartTime >= (SELECT createdOn FROM dbo.data_reprocess_log WHERE log_id = @ReprocessID)
ORDER BY ProcessDate;
