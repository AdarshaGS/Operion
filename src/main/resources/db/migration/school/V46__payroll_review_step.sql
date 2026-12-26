-- Payroll review step: DRAFT -> SUBMITTED -> FINALIZED (approved), SUBMITTED -> DRAFT (returned).
-- payroll_runs.status is a varchar, so the new SUBMITTED value needs no DDL.
ALTER TABLE payroll_runs
    ADD COLUMN submitted_by BIGINT NULL,
    ADD COLUMN submitted_at DATETIME(6) NULL,
    ADD COLUMN approved_by  BIGINT NULL,
    ADD COLUMN approved_at  DATETIME(6) NULL,
    ADD COLUMN return_note  VARCHAR(500) NULL;

-- Org-level switch: off by default, so whoever submits a run cannot approve it.
ALTER TABLE organisation_configurations
    ADD COLUMN payroll_self_approval_allowed BOOLEAN NOT NULL DEFAULT FALSE;

-- Same shape as V116 (PAYROLL_VIEW / PAYROLL_MANAGE), created under the 'payroll' module group as V34 moved them.
-- Approving replaces the old single-step finalize, which PAYROLL_MANAGE allowed, so PAYROLL_APPROVE is granted below
-- to every existing role that holds PAYROLL_MANAGE. No default role template carries PAYROLL_MANAGE
-- (Administrator reaches it through ALL_FUNCTIONS), so the templates are unchanged.
INSERT INTO permissions (code, module, description, created_at, updated_at) VALUES
    ('PAYROLL_APPROVE', 'payroll', 'Approve (finalize) or return a submitted payroll run', NOW(6), NOW(6));

UPDATE permissions SET description = 'Configure salary components and structures, generate, submit and correct payroll runs'
    WHERE code = 'PAYROLL_MANAGE';

INSERT INTO role_permissions (role_id, permission_id)
    SELECT rp.role_id, approve.id
    FROM role_permissions rp
    JOIN permissions manage ON manage.id = rp.permission_id AND manage.code = 'PAYROLL_MANAGE'
    JOIN permissions approve ON approve.code = 'PAYROLL_APPROVE'
    WHERE NOT EXISTS (SELECT 1 FROM role_permissions x WHERE x.role_id = rp.role_id AND x.permission_id = approve.id);
