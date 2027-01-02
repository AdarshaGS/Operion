-- A salary raise confirmed for one person after an appraisal cycle closed. The raise itself is a new salary structure
-- version; this row records which cycle it came from, the basic before and after, and keeps it to one raise per person
-- per cycle.
CREATE TABLE appraisal_raises (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    organisation_id     BIGINT NOT NULL,
    cycle_id            BIGINT NOT NULL,
    person_id           BIGINT NOT NULL,
    staff_profile_id    BIGINT NOT NULL,
    salary_structure_id BIGINT NOT NULL,
    old_basic           DECIMAL(14, 2) NOT NULL,
    new_basic           DECIMAL(14, 2) NOT NULL,
    effective_from      DATE NOT NULL,
    created_at          DATETIME(6) NOT NULL,
    updated_at          DATETIME(6) NOT NULL,
    created_by          BIGINT,
    updated_by          BIGINT,
    CONSTRAINT fk_appraisal_raises_cycle FOREIGN KEY (cycle_id) REFERENCES appraisal_cycles (id),
    CONSTRAINT fk_appraisal_raises_person FOREIGN KEY (person_id) REFERENCES persons (id),
    CONSTRAINT fk_appraisal_raises_staff FOREIGN KEY (staff_profile_id) REFERENCES staff_profiles (id),
    CONSTRAINT fk_appraisal_raises_structure FOREIGN KEY (salary_structure_id) REFERENCES salary_structures (id),
    CONSTRAINT uq_appraisal_raises_cycle_person UNIQUE (cycle_id, person_id)
) ENGINE = InnoDB;
