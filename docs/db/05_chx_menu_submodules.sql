/* =============================================================================
   Chronexa: menu entries for the two new pages             05_chx_menu_submodules.sql
   -----------------------------------------------------------------------------
   Adds the sub-modules for the new frontend pages and lets Admin (role 1) open
   them. Nothing else: no stored procedure, function, calculation or report
   is touched.

     Settings -> Audit Log          page /settings/audit-log/        (CHX-21)
     Devices  -> Device Monitoring  page /devices/device-monitoring/ (CHX-14)

   The page path is the sub-module name in lower case with spaces as '-',
   so the names must stay exactly "Audit Log" and "Device Monitoring".
   Other roles: grant from Configuration -> Privileges.

   One transaction; safe to run again (existing rows are left as they are).
   ============================================================================= */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'Chronexa'
    THROW 55000, 'Run this script in the Chronexa database.', 1;

DECLARE @SettingsModule INT = (SELECT module_id FROM dbo.sec_modules WHERE module_name = N'Settings');
DECLARE @DevicesModule  INT = (SELECT module_id FROM dbo.sec_modules WHERE module_name = N'Devices');
IF @SettingsModule IS NULL OR @DevicesModule IS NULL
    THROW 55001, 'Modules "Settings" / "Devices" not found in sec_modules.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.sec_roles WHERE role_id = 1)
    THROW 55002, 'Admin role (role_id 1) not found.', 1;

BEGIN TRANSACTION;

-- Sub-modules
IF NOT EXISTS (SELECT 1 FROM dbo.sec_sub_modules WHERE sub_module_name = N'Audit Log' AND module_id = @SettingsModule)
    INSERT INTO dbo.sec_sub_modules (sub_module_name, module_id, created_id, created_date, last_updated_id, last_updated_date)
    VALUES (N'Audit Log', @SettingsModule, 1, GETDATE(), 1, GETDATE());

IF NOT EXISTS (SELECT 1 FROM dbo.sec_sub_modules WHERE sub_module_name = N'Device Monitoring' AND module_id = @DevicesModule)
    INSERT INTO dbo.sec_sub_modules (sub_module_name, module_id, created_id, created_date, last_updated_id, last_updated_date)
    VALUES (N'Device Monitoring', @DevicesModule, 1, GETDATE(), 1, GETDATE());

-- Admin can open both pages (view only: both pages are read-only)
INSERT INTO dbo.sec_role_privileges (role_id, sub_module_id, scope, access_flag, view_flag, create_flag, edit_flag, delete_flag,
                                     created_id, created_date, last_updated_id, last_updated_date)
SELECT 1, sm.sub_module_id, N'ALL', 1, 1, 0, 0, 0, 1, GETDATE(), 1, GETDATE()
FROM dbo.sec_sub_modules sm
WHERE ((sm.sub_module_name = N'Audit Log'         AND sm.module_id = @SettingsModule)
    OR (sm.sub_module_name = N'Device Monitoring' AND sm.module_id = @DevicesModule))
  AND NOT EXISTS (SELECT 1 FROM dbo.sec_role_privileges rp
                  WHERE rp.role_id = 1 AND rp.sub_module_id = sm.sub_module_id);

COMMIT TRANSACTION;

-- Result
SELECT m.module_name, sm.sub_module_id, sm.sub_module_name,
       LOWER(REPLACE(sm.sub_module_name, ' ', '-')) AS page_path,
       rp.role_id, rp.access_flag, rp.view_flag
FROM dbo.sec_sub_modules sm
JOIN dbo.sec_modules m ON m.module_id = sm.module_id
LEFT JOIN dbo.sec_role_privileges rp ON rp.sub_module_id = sm.sub_module_id AND rp.role_id = 1
WHERE sm.sub_module_name IN (N'Audit Log', N'Device Monitoring');
