/* =============================================================================
   Chronexa: CHX-16 / CHX-18 / CHX-22 admin roles                   02_chx_roles.sql
   -----------------------------------------------------------------------------
   Run AFTER 01_chx_db_changes.sql, and only together with the backend release
   that reads sec_roles.org_wide_team_flag instead of the hardcoded role 18
   (docs/BACKEND_CHANGES_CHX.md §9). Without that release Mohamed would lose
   the org-wide team view when he moves off role 18, so the script refuses to
   run until @BackendReadsOrgWideFlag is set to 1.

   What it does (one transaction, safe to run again)
     1. New role "AC Super Admin": all six verticals (2,3,4,5,6,7), same
        privileges as role 18 today, org-wide team view.          (CHX-18)
     2. Mohamed Ali Sghaier Zouaoui (emp_no 11646) moves to it.   (CHX-18)
     3. Role 18 is limited to PM, VA, AE (parent ids 2,4,6).      (CHX-16)
        Arjun Rajasekaran and Gladys Brion stay on role 18.
     4. Role 18 and AC Super Admin get shift management:
        Schedules, Weekly Schedule, Monthly Schedule
        (view / create / edit, no delete).                        (CHX-22)
   Every change is printed at the end for the PCP evidence pack.
   The state before the change is saved in dbo.chx_object_backup;
   98_rollback_chx_roles.sql puts it back.

   Open PCP questions (not changed here): should Gladys Brion keep PM/VA/AE
   admin access; should the PCP role (9) keep ECSS (parent 7)?
   ============================================================================= */
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @BackendReadsOrgWideFlag BIT = 0;   -- set to 1 once the backend release is live

DECLARE @SuperRoleName NVARCHAR(20) = N'AC Super Admin';
DECLARE @MohamedEmpNo  NVARCHAR(50) = N'11646';
DECLARE @RestrictedParents NVARCHAR(50) = N'2,4,6';        -- VA, AE, PM
DECLARE @AllParents        NVARCHAR(50) = N'2,3,4,5,6,7';  -- VA, ICS, AE, FM, PM, ECSS

-- ── Pre-checks ───────────────────────────────────────────────────────────────
IF DB_NAME() <> N'Chronexa'
    THROW 52000, 'Run this script in the Chronexa database.', 1;
IF @BackendReadsOrgWideFlag = 0
    THROW 52001, 'Deploy the backend change for sec_roles.org_wide_team_flag first, then set @BackendReadsOrgWideFlag = 1.', 1;
IF COL_LENGTH('dbo.sec_roles', 'org_wide_team_flag') IS NULL
    THROW 52002, 'Run 01_chx_db_changes.sql first (sec_roles.org_wide_team_flag is missing).', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.sec_roles WHERE role_id = 18)
    THROW 52003, 'Role 18 not found.', 1;
IF OBJECT_ID('dbo.chx_object_backup') IS NULL
    THROW 52006, 'Run 01_chx_db_changes.sql first (dbo.chx_object_backup is missing).', 1;

-- Check the verticals are where this script expects them
IF (SELECT COUNT(*) FROM dbo.organizations
    WHERE (organization_id = 2 AND organization_code = 'VA') OR (organization_id = 4 AND organization_code = 'AE')
       OR (organization_id = 6 AND organization_code = 'PM')) <> 3
    THROW 52004, 'Vertical ids differ from 2 = VA, 4 = AE, 6 = PM. Adjust @RestrictedParents before running.', 1;

DECLARE @MohamedUser INT = (
    SELECT u.user_id FROM dbo.sec_users u
    JOIN dbo.employee_master em ON em.employee_id = u.employee_id
    WHERE em.emp_no = @MohamedEmpNo AND em.firstname_eng LIKE N'%Zouaoui%');
IF @MohamedUser IS NULL
    THROW 52005, 'User for emp_no 11646 (Mohamed Ali Sghaier Zouaoui) not found.', 1;

BEGIN TRANSACTION;

-- ── 0. Save the current state once (for 98_rollback_chx_roles.sql) ──────────
IF NOT EXISTS (SELECT 1 FROM dbo.chx_object_backup WHERE script_name = '02_chx_roles')
BEGIN
    INSERT INTO dbo.chx_object_backup (object_name, definition, script_name)
    VALUES
    ('sec_roles#18',
     (SELECT role_id, parent_ids, org_wide_team_flag FROM dbo.sec_roles WHERE role_id = 18
      FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), '02_chx_roles'),
    ('sec_user_roles#11646',
     (SELECT user_role_id, user_id, role_id FROM dbo.sec_user_roles WHERE user_id = @MohamedUser
      FOR JSON PATH), '02_chx_roles'),
    ('sec_role_privileges#18#scheduling',
     (SELECT rp.role_privilege_id, rp.sub_module_id, rp.scope, rp.access_flag, rp.view_flag,
             rp.create_flag, rp.edit_flag, rp.delete_flag
      FROM dbo.sec_role_privileges rp
      JOIN dbo.sec_sub_modules sm ON sm.sub_module_id = rp.sub_module_id
      JOIN dbo.sec_modules m ON m.module_id = sm.module_id
      WHERE rp.role_id = 18 AND m.module_name = 'Scheduling'
        AND sm.sub_module_name IN (N'Schedules', N'Weekly Schedule', N'Monthly Schedule')
      FOR JSON PATH, INCLUDE_NULL_VALUES), '02_chx_roles');
END

-- ── 1. Super-admin role, cloned from role 18 ────────────────────────────────
DECLARE @SuperRole INT = (SELECT role_id FROM dbo.sec_roles WHERE role_name = @SuperRoleName);
IF @SuperRole IS NULL
BEGIN
    INSERT INTO dbo.sec_roles (role_name, editable_flag, created_id, created_date, last_updated_id, last_updated_date,
                               parent_ids, organization_ids, org_wide_team_flag)
    SELECT @SuperRoleName, editable_flag, 1, GETDATE(), 1, GETDATE(), @AllParents, organization_ids, 1
    FROM dbo.sec_roles WHERE role_id = 18;
    SET @SuperRole = SCOPE_IDENTITY();

    INSERT INTO dbo.sec_role_privileges (role_id, sub_module_id, scope, access_flag, view_flag, create_flag, edit_flag, delete_flag,
                                         created_id, created_date, last_updated_id, last_updated_date)
    SELECT @SuperRole, sub_module_id, scope, access_flag, view_flag, create_flag, edit_flag, delete_flag, 1, GETDATE(), 1, GETDATE()
    FROM dbo.sec_role_privileges WHERE role_id = 18;

    INSERT INTO dbo.sec_role_tab_privileges (role_id, tab_id, sub_module_id, access_flag, view_flag, create_flag, edit_flag, delete_flag,
                                             created_id, created_date, last_updated_id, last_updated_date)
    SELECT @SuperRole, tab_id, sub_module_id, access_flag, view_flag, create_flag, edit_flag, delete_flag, 1, GETDATE(), 1, GETDATE()
    FROM dbo.sec_role_tab_privileges WHERE role_id = 18;
END
ELSE
    UPDATE dbo.sec_roles SET parent_ids = @AllParents, org_wide_team_flag = 1, last_updated_id = 1, last_updated_date = GETDATE()
    WHERE role_id = @SuperRole;

-- ── 2. Mohamed -> super-admin role ──────────────────────────────────────────
UPDATE dbo.sec_user_roles
SET role_id = @SuperRole, last_updated_id = 1, last_updated_date = GETDATE()
WHERE user_id = @MohamedUser AND role_id = 18;

IF NOT EXISTS (SELECT 1 FROM dbo.sec_user_roles WHERE user_id = @MohamedUser AND role_id = @SuperRole)
    INSERT INTO dbo.sec_user_roles (user_id, role_id, created_id, created_date, last_updated_id, last_updated_date)
    VALUES (@MohamedUser, @SuperRole, 1, GETDATE(), 1, GETDATE());

-- ── 3. Role 18 -> PM, VA, AE only ───────────────────────────────────────────
UPDATE dbo.sec_roles
SET parent_ids = @RestrictedParents, org_wide_team_flag = 1, last_updated_id = 1, last_updated_date = GETDATE()
WHERE role_id = 18;

-- ── 4. Shift management for both roles ──────────────────────────────────────
MERGE dbo.sec_role_privileges AS t
USING (
    SELECT r.role_id, sm.sub_module_id
    FROM (VALUES (18), (@SuperRole)) r(role_id)
    CROSS JOIN dbo.sec_sub_modules sm
    JOIN dbo.sec_modules m ON m.module_id = sm.module_id
    WHERE m.module_name = 'Scheduling'
      AND sm.sub_module_name IN (N'Schedules', N'Weekly Schedule', N'Monthly Schedule')
) AS s
ON t.role_id = s.role_id AND t.sub_module_id = s.sub_module_id
WHEN MATCHED THEN
    UPDATE SET access_flag = 1, view_flag = 1, create_flag = 1, edit_flag = 1,
               last_updated_id = 1, last_updated_date = GETDATE()
WHEN NOT MATCHED THEN
    INSERT (role_id, sub_module_id, scope, access_flag, view_flag, create_flag, edit_flag, delete_flag,
            created_id, created_date, last_updated_id, last_updated_date)
    VALUES (s.role_id, s.sub_module_id, N'ALL', 1, 1, 1, 1, 0, 1, GETDATE(), 1, GETDATE());

COMMIT TRANSACTION;

-- ── Result (keep for the PCP evidence pack) ─────────────────────────────────
SELECT r.role_id, r.role_name, r.parent_ids, r.org_wide_team_flag,
       STRING_AGG(CONCAT(em.emp_no, ' ', em.firstname_eng), '; ') AS users
FROM dbo.sec_roles r
LEFT JOIN dbo.sec_user_roles ur ON ur.role_id = r.role_id
LEFT JOIN dbo.sec_users u ON u.user_id = ur.user_id
LEFT JOIN dbo.employee_master em ON em.employee_id = u.employee_id
WHERE r.role_id IN (18, @SuperRole)
GROUP BY r.role_id, r.role_name, r.parent_ids, r.org_wide_team_flag;

SELECT rp.role_id, sm.sub_module_name, rp.access_flag, rp.view_flag, rp.create_flag, rp.edit_flag, rp.delete_flag
FROM dbo.sec_role_privileges rp
JOIN dbo.sec_sub_modules sm ON sm.sub_module_id = rp.sub_module_id
JOIN dbo.sec_modules m ON m.module_id = sm.module_id
WHERE rp.role_id IN (18, @SuperRole) AND m.module_name = 'Scheduling'
ORDER BY rp.role_id, sm.sub_module_name;
