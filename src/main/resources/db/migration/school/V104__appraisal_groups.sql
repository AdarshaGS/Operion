-- Appraisal groups: staff are scored, and judged eligible for a raise, against the metrics and rules of the group their
-- designation belongs to. A person whose designation is in no group belongs to the organisation's default group.
CREATE TABLE appraisal_groups (
    id                     BIGINT AUTO_INCREMENT PRIMARY KEY,
    organisation_id        BIGINT NOT NULL,
    name                   VARCHAR(100) NOT NULL,
    is_default             TINYINT(1) NOT NULL DEFAULT 0,
    min_score              DECIMAL(5, 2) NOT NULL DEFAULT 80,
    min_metrics            INT NOT NULL DEFAULT 1,
    require_manager_rating TINYINT(1) NOT NULL DEFAULT 1,
    raise_percent          DECIMAL(5, 2) NULL,
    created_at             DATETIME(6) NOT NULL,
    updated_at             DATETIME(6) NOT NULL,
    created_by             BIGINT,
    updated_by             BIGINT,
    CONSTRAINT uq_appraisal_groups_org_name UNIQUE (organisation_id, name)
) ENGINE = InnoDB;

CREATE TABLE appraisal_group_designations (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    organisation_id BIGINT NOT NULL,
    group_id        BIGINT NOT NULL,
    designation_id  BIGINT NOT NULL,
    created_at      DATETIME(6) NOT NULL,
    updated_at      DATETIME(6) NOT NULL,
    created_by      BIGINT,
    updated_by      BIGINT,
    CONSTRAINT fk_appraisal_group_designations_group FOREIGN KEY (group_id) REFERENCES appraisal_groups (id),
    CONSTRAINT fk_appraisal_group_designations_designation FOREIGN KEY (designation_id) REFERENCES designations (id),
    CONSTRAINT uq_appraisal_group_designations_org_designation UNIQUE (organisation_id, designation_id)
) ENGINE = InnoDB;

-- Every organisation that already chose metrics gets one default group holding them, so nothing changes for its people.
INSERT INTO appraisal_groups (organisation_id, name, is_default, min_score, min_metrics, require_manager_rating, raise_percent,
                              created_at, updated_at)
SELECT k.organisation_id, 'All staff', 1, 80, LEAST(3, GREATEST(1, CAST(SUM(k.enabled) AS SIGNED))), 1, NULL, NOW(6), NOW(6)
FROM kpi_definitions k
GROUP BY k.organisation_id;

ALTER TABLE kpi_definitions ADD COLUMN group_id BIGINT NULL;

UPDATE kpi_definitions k
    JOIN appraisal_groups g ON g.organisation_id = k.organisation_id AND g.is_default = 1
SET k.group_id = g.id;

ALTER TABLE kpi_definitions
    MODIFY COLUMN group_id BIGINT NOT NULL,
    ADD CONSTRAINT fk_kpi_definitions_group FOREIGN KEY (group_id) REFERENCES appraisal_groups (id),
    DROP INDEX uq_kpi_definitions_org_metric,
    ADD CONSTRAINT uq_kpi_definitions_org_group_metric UNIQUE (organisation_id, group_id, metric);
