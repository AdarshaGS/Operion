-- Leave types whose days are added month by month instead of all at once for the year.
ALTER TABLE leave_types
    ADD COLUMN credit_method VARCHAR(20) NOT NULL DEFAULT 'YEARLY',
    ADD COLUMN monthly_days  DOUBLE      NULL,
    ADD COLUMN credit_from   DATE        NULL,
    ADD COLUMN max_balance   DOUBLE      NULL;

-- One row per staff member, leave type and month (its first day): the unique key is what stops a month being credited twice.
CREATE TABLE leave_credits (
    id               BIGINT      NOT NULL AUTO_INCREMENT PRIMARY KEY,
    organisation_id  BIGINT      NOT NULL,
    staff_profile_id BIGINT      NOT NULL,
    leave_type_id    BIGINT      NOT NULL,
    academic_year_id BIGINT      NOT NULL,
    credit_month     DATE        NOT NULL,
    days             DOUBLE      NOT NULL,
    created_at       DATETIME(6) NOT NULL,
    updated_at       DATETIME(6) NOT NULL,
    created_by       BIGINT      NULL,
    updated_by       BIGINT      NULL,
    CONSTRAINT uq_leave_credits_staff_type_month UNIQUE (staff_profile_id, leave_type_id, credit_month),
    CONSTRAINT fk_leave_credits_staff_profile FOREIGN KEY (staff_profile_id) REFERENCES staff_profiles (id),
    CONSTRAINT fk_leave_credits_leave_type FOREIGN KEY (leave_type_id) REFERENCES leave_types (id),
    CONSTRAINT fk_leave_credits_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
);
CREATE INDEX idx_leave_credits_org_type_month ON leave_credits (organisation_id, leave_type_id, credit_month);
