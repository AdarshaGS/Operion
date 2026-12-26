-- Per-organisation on/off settings ("Global configurations" settings page). No rows are seeded:
-- a missing row means the key's default (see GlobalConfigKey).
CREATE TABLE global_configurations (
    id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
    organisation_id    BIGINT NOT NULL,
    config_key         VARCHAR(100) NOT NULL,
    config_value       VARCHAR(500) NOT NULL,
    created_at         DATETIME(6) NOT NULL,
    updated_at         DATETIME(6) NOT NULL,
    created_by         BIGINT,
    updated_by         BIGINT,
    CONSTRAINT uq_global_configurations_org_key UNIQUE (organisation_id, config_key)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- The payroll self-approval switch moved here (key PAYROLL_SECOND_APPROVER_REQUIRED), so the column V46 added
-- to organisation_configurations is no longer read.
ALTER TABLE organisation_configurations
    DROP COLUMN payroll_self_approval_allowed;
