-- Loss of pay: a leave type can be flagged unpaid; payslips record the unpaid days that reduced pay and where the figure came from.
ALTER TABLE leave_types
    ADD COLUMN is_unpaid BOOLEAN NOT NULL DEFAULT FALSE;

-- unpaid_days_source: AUTO (from approved unpaid leave + staff attendance) or MANUAL (an admin override on a draft).
-- Existing payslips stay NULL, which readers treat as "no loss of pay".
ALTER TABLE payslips
    ADD COLUMN unpaid_days        DECIMAL(5,1) NULL,
    ADD COLUMN unpaid_days_source VARCHAR(20)  NULL,
    ADD COLUMN unpaid_days_note   VARCHAR(255) NULL;
