-- Phase 8 payroll: salary revision arrears. A revision entered late (effective in an already-paid month) can ask for arrears
-- from its effective month; the first run after that pays the difference as ARREARS lines and approval marks it settled.
-- arrears_from_month is the first of a month; arrears_settled_run_id is the run that paid it (no FK: it moves to the correction
-- run when the paying run is superseded, and a superseded run row is never deleted).
ALTER TABLE salary_structures
    ADD COLUMN arrears_from_month      DATE   NULL,
    ADD COLUMN arrears_settled_run_id  BIGINT NULL;

-- payslip_lines.source is a varchar, so the new ARREARS source needs no DDL. note carries the per-month breakdown;
-- salary_structure_id says which revision an ARREARS line pays for (so approval settles exactly what was paid).
ALTER TABLE payslip_lines
    ADD COLUMN note                 VARCHAR(500) NULL,
    ADD COLUMN salary_structure_id  BIGINT       NULL;

-- arrears_amount is the sum of the payslip's ARREARS lines (shown as a chip on the run); arrears_warning explains arrears that
-- netted negative and were therefore not paid.
ALTER TABLE payslips
    ADD COLUMN arrears_amount   DECIMAL(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN arrears_warning  VARCHAR(255)  NULL;
