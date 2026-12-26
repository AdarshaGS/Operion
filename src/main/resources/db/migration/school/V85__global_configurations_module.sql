-- Store which module a setting belongs to (payroll, attendance, ...) next to the setting itself, so the table can be
-- read and filtered by module without the application's key registry (GlobalConfigKey.module()).
ALTER TABLE global_configurations
    ADD COLUMN module VARCHAR(50) NULL AFTER organisation_id;

UPDATE global_configurations SET module = 'payroll' WHERE config_key = 'PAYROLL_SECOND_APPROVER_REQUIRED';
UPDATE global_configurations SET module = 'attendance' WHERE config_key = 'PERIOD_ATTENDANCE_ENABLED';
UPDATE global_configurations SET module = 'general' WHERE module IS NULL;

ALTER TABLE global_configurations
    MODIFY COLUMN module VARCHAR(50) NOT NULL;

CREATE INDEX idx_global_configurations_org_module ON global_configurations (organisation_id, module);
