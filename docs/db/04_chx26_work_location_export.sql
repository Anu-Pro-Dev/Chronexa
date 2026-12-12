/* =============================================================================
   Chronexa: CHX-26 employee work-location export (FLS)       04_chx26_work_location_export.sql
   -----------------------------------------------------------------------------
   READ ONLY. Lists the employee work-location mappings currently loaded in
   Chronexa, for reconciliation with the original lists from the FLS admins
   (share with Hina Malik).

   Source: ifm_employee_location_mapping (the FLS / IFM upload) with the
   location master, plus the employee's entity. Employees in the selected
   verticals who have NO mapping are listed too, so gaps show up.

   Run in SSMS, then right-click the results -> Save Results As... (CSV),
   or: sqlcmd ... -s"," -W -i 04_chx26_work_location_export.sql -o fls_locations.csv
   ============================================================================= */
SET NOCOUNT ON;

-- Verticals to export (parent organisation ids). 3 = ICS, 5 = FM: the IFM Admins scope.
DECLARE @Parents TABLE (parent_id INT PRIMARY KEY);
INSERT INTO @Parents VALUES (3), (5);

SELECT
    em.employee_id                         AS EmployeeID,
    em.emp_no                              AS EmployeeNo,
    LTRIM(RTRIM(CONCAT(em.firstname_eng, ' ', NULLIF(em.lastname_eng, em.firstname_eng)))) AS EmployeeName,
    em.employee_status                     AS EmployeeStatus,
    porg.organization_eng                  AS Vertical,
    org.organization_code                  AS EntityCode,
    org.organization_eng                   AS Entity,
    m.mapping_id                           AS MappingID,
    loc.location_id                        AS LocationID,
    loc.location_code                      AS LocationCode,
    loc.location_name                      AS LocationName,
    loc.project_name                       AS ProjectName,
    loc.geolocation                        AS Geolocation,
    CAST(m.from_date AS DATE)              AS MappedFrom,
    CAST(m.to_date AS DATE)                AS MappedTo,
    m.active_flag                          AS MappingActive,
    CASE WHEN m.mapping_id IS NULL          THEN 'NO MAPPING'
         WHEN loc.location_id IS NULL       THEN 'LOCATION NOT IN MASTER'
         WHEN m.active_flag = 0             THEN 'INACTIVE MAPPING'
         WHEN m.to_date IS NOT NULL AND CAST(m.to_date AS DATE) < CAST(GETDATE() AS DATE) THEN 'EXPIRED'
         ELSE 'OK' END                     AS Status,
    m.last_updated_at                      AS MappingLastUpdated
FROM dbo.employee_master em
JOIN dbo.organizations org       ON org.organization_id = em.organization_id
JOIN dbo.organizations porg      ON porg.organization_id = org.parent_id
JOIN @Parents p                  ON p.parent_id = org.parent_id
LEFT JOIN dbo.ifm_employee_location_mapping m ON m.employee_number = em.emp_no
LEFT JOIN dbo.ifm_location_master loc         ON loc.location_id = m.location_id
WHERE em.active_flag = 1
ORDER BY porg.organization_eng, org.organization_eng, em.emp_no, m.from_date;

-- Summary for the cover note
SELECT porg.organization_eng AS Vertical,
       COUNT(DISTINCT em.employee_id) AS ActiveEmployees,
       COUNT(DISTINCT CASE WHEN m.mapping_id IS NOT NULL THEN em.employee_id END) AS EmployeesWithMapping,
       COUNT(DISTINCT CASE WHEN m.mapping_id IS NULL THEN em.employee_id END)     AS EmployeesWithoutMapping,
       COUNT(m.mapping_id) AS Mappings
FROM dbo.employee_master em
JOIN dbo.organizations org  ON org.organization_id = em.organization_id
JOIN dbo.organizations porg ON porg.organization_id = org.parent_id
JOIN @Parents p             ON p.parent_id = org.parent_id
LEFT JOIN dbo.ifm_employee_location_mapping m ON m.employee_number = em.emp_no
WHERE em.active_flag = 1
GROUP BY porg.organization_eng;
