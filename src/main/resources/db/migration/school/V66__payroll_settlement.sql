-- A correction run's payslip remembers what was already paid on the payslip it replaces, so the outstanding
-- (or overpaid) amount is computed from the payslip's own columns. Existing payslips have nothing previously paid.
ALTER TABLE payslips
    ADD COLUMN previously_paid_amount    DECIMAL(12,2) NULL,
    ADD COLUMN previously_paid_on        DATE          NULL,
    ADD COLUMN previously_paid_reference VARCHAR(100)  NULL;
