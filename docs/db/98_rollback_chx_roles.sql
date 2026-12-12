/* =============================================================================
   Chronexa: roll back 02_chx_roles.sql                      98_rollback_chx_roles.sql
   -----------------------------------------------------------------------------
   Puts the admin roles back exactly as they were before 02 ran, from the copy
   02 saved in dbo.chx_object_backup:
     - role 18 "Asteco Colliers Admin": parent_ids and org_wide_team_flag
     - Mohamed Ali Sghaier Zouaoui (emp_no 11646): back on his previous role(s)
     - role 18 Schedules / Weekly Schedule / Monthly Schedule privileges
     - role "AC Super Admin" and its privileges are deleted (only if nobody
       else has been given that role since)
   One transaction; nothing changes if any step fails.
   ============================================================================= */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'Chronexa'
    THROW 55000, 'Run this script in the Chronexa database.', 1;
IF OBJECT_ID('dbo.chx_object_backup') IS NULL
   OR NOT EXISTS (SELECT 1 FROM dbo.chx_object_backup WHERE script_name = '02_chx_roles')
    THROW 55001, 'No saved state from 02_chx_roles.sql: it never ran here.', 1;

DECLARE @Role18   NVARCHAR(MAX) = (SELECT TOP (1) definition FROM dbo.chx_object_backup WHERE script_name = '02_chx_roles' AND object_name = 'sec_roles#18' ORDER BY backup_id);
DECLARE @UserRole NVARCHAR(MAX) = (SELECT TOP (1) definition FROM dbo.chx_object_backup WHERE script_name = '02_chx_roles' AND object_name = 'sec_user_roles#11646' ORDER BY backup_id);
DECLARE @Privs    NVARCHAR(MAX) = (SELECT TOP (1) definition FROM dbo.chx_object_backup WHERE script_name = '02_chx_roles' AND object_name = 'sec_role_privileges#18#scheduling' ORDER BY backup_id);

DECLARE @SuperRole INT = (SELECT role_id FROM dbo.sec_roles WHERE role_name = N'AC Super Admin');
DECLARE @MohamedUser INT = (
    SELECT u.user_id FROM dbo.sec_users u
    JOIN dbo.employee_master em ON em.employee_id = u.employee_id
    WHERE em.emp_no = N'11646');

IF @SuperRole IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.sec_user_roles
                                      WHERE role_id = @SuperRole AND user_id <> @MohamedUser)
    THROW 55002, 'Other users have been given "AC Super Admin" since 02 ran. Move them to another role first.', 1;

BEGIN TRANSACTION;

-- 1. Role 18 settings
UPDATE r
SET parent_ids = j.parent_ids, org_wide_team_flag = j.org_wide_team_flag,
    last_updated_id = 1, last_updated_date = GETDATE()
FROM dbo.sec_roles r
CROSS APPLY OPENJSON(@Role18) WITH (role_id INT, parent_ids NVARCHAR(200), org_wide_team_flag BIT) j
WHERE r.role_id = j.role_id;

-- 2. Mohamed's previous role(s)
DELETE FROM dbo.sec_user_roles WHERE user_id = @MohamedUser AND role_id = @SuperRole;
INSERT INTO dbo.sec_user_roles (user_id, role_id, created_id, created_date, last_updated_id, last_updated_date)
SELECT j.user_id, j.role_id, 1, GETDATE(), 1, GETDATE()
FROM OPENJSON(@UserRole) WITH (user_id INT, role_id INT) j
WHERE NOT EXISTS (SELECT 1 FROM dbo.sec_user_roles ur WHERE ur.user_id = j.user_id AND ur.role_id = j.role_id);

-- 3. Role 18 scheduling privileges: restore saved rows, remove rows 02 added
DECLARE @Sched TABLE (sub_module_id INT PRIMARY KEY);
INSERT INTO @Sched (sub_module_id)
SELECT sm.sub_module_id
FROM dbo.sec_sub_modules sm
JOIN dbo.sec_modules m ON m.module_id = sm.module_id
WHERE m.module_name = 'Scheduling'
  AND sm.sub_module_name IN (N'Schedules', N'Weekly Schedule', N'Monthly Schedule');

UPDATE rp
SET scope = j.scope, access_flag = j.access_flag, view_flag = j.view_flag, create_flag = j.create_flag,
    edit_flag = j.edit_flag, delete_flag = j.delete_flag, last_updated_id = 1, last_updated_date = GETDATE()
FROM dbo.sec_role_privileges rp
JOIN OPENJSON(ISNULL(@Privs, N'[]')) WITH (role_privilege_id INT, scope NCHAR(5), access_flag BIT, view_flag BIT,
                                          create_flag BIT, edit_flag BIT, delete_flag BIT) j
  ON j.role_privilege_id = rp.role_privilege_id;

DELETE rp
FROM dbo.sec_role_privileges rp
WHERE rp.role_id = 18
  AND rp.sub_module_id IN (SELECT sub_module_id FROM @Sched)
  AND rp.role_privilege_id NOT IN (SELECT j.role_privilege_id
                                   FROM OPENJSON(ISNULL(@Privs, N'[]')) WITH (role_privilege_id INT) j);

-- 4. Remove the "AC Super Admin" role
IF @SuperRole IS NOT NULL
BEGIN
    DELETE FROM dbo.sec_role_tab_privileges WHERE role_id = @SuperRole;
    DELETE FROM dbo.sec_role_privileges     WHERE role_id = @SuperRole;
    DELETE FROM dbo.sec_user_roles          WHERE role_id = @SuperRole;
    DELETE FROM dbo.sec_roles               WHERE role_id = @SuperRole;
END

-- Saved state is used up: allow 02 to save a fresh copy if it is run again
DELETE FROM dbo.chx_object_backup WHERE script_name = '02_chx_roles';

COMMIT TRANSACTION;
PRINT 'Roles rolled back.';

SELECT r.role_id, r.role_name, r.parent_ids, r.org_wide_team_flag,
       (SELECT COUNT(*) FROM dbo.sec_user_roles ur WHERE ur.role_id = r.role_id) AS users
FROM dbo.sec_roles r WHERE r.role_id = 18;
