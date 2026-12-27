-- The frozen result of each person in an appraisal cycle, written when the cycle is closed so that later changes to
-- records, metric weights, targets or staff profiles never move a finalised score. Cycles closed before this
-- migration have no rows and keep the live calculation.
CREATE TABLE appraisal_results (
    id                BIGINT AUTO_INCREMENT PRIMARY KEY,
    organisation_id   BIGINT NOT NULL,
    cycle_id          BIGINT NOT NULL,
    person_id         BIGINT NOT NULL,
    overall_score     DOUBLE NULL,
    presence_percent  DOUBLE NULL,
    presence_sample   INT NOT NULL,
    manager_rating    DOUBLE NULL,
    person_name       VARCHAR(250) NOT NULL,
    employee_code     VARCHAR(100) NULL,
    designation       VARCHAR(150) NULL,
    department        VARCHAR(150) NULL,
    campus_id         BIGINT NULL,
    metrics_json      TEXT NOT NULL,
    acknowledged_at   DATETIME(6) NULL,
    created_at        DATETIME(6) NOT NULL,
    updated_at        DATETIME(6) NOT NULL,
    created_by        BIGINT,
    updated_by        BIGINT,
    CONSTRAINT fk_appraisal_results_cycle FOREIGN KEY (cycle_id) REFERENCES appraisal_cycles (id),
    CONSTRAINT fk_appraisal_results_person FOREIGN KEY (person_id) REFERENCES persons (id),
    CONSTRAINT uq_appraisal_results_cycle_person UNIQUE (cycle_id, person_id)
) ENGINE = InnoDB;
