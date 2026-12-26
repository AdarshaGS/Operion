-- Salary payment recording per payslip. Existing payslips become UNPAID; an admin can bulk-mark historical runs paid.
ALTER TABLE payslips
    ADD COLUMN payment_status    VARCHAR(20)  NOT NULL DEFAULT 'UNPAID',
    ADD COLUMN paid_on           DATE         NULL,
    ADD COLUMN payment_mode      VARCHAR(20)  NULL,
    ADD COLUMN payment_reference VARCHAR(100) NULL,
    ADD COLUMN paid_by           BIGINT       NULL,
    ADD COLUMN paid_at           DATETIME(6)  NULL;
