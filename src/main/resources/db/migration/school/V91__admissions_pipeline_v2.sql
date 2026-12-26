-- Admissions pipeline v2: richer applicant stages, an insert-only stage history, columns used by later batches,
-- and the ADMISSION_VERIFY permission.
UPDATE applicants SET status = 'ENQUIRY' WHERE status = 'INQUIRY';
UPDATE applicants SET status = 'APPLICATION' WHERE status = 'UNDER_REVIEW';

ALTER TABLE applicants
  ADD COLUMN target_academic_year_id bigint DEFAULT NULL,
  ADD COLUMN waitlist_position int DEFAULT NULL,
  ADD COLUMN next_follow_up_date date DEFAULT NULL,
  ADD COLUMN follow_up_owner_id bigint DEFAULT NULL,
  ADD COLUMN verified_by_user_id bigint DEFAULT NULL,
  ADD COLUMN verified_at datetime(6) DEFAULT NULL,
  ADD COLUMN admission_fee_amount decimal(12,2) DEFAULT NULL,
  ADD COLUMN admission_fee_mode varchar(30) DEFAULT NULL,
  ADD COLUMN admission_fee_reference varchar(100) DEFAULT NULL,
  ADD COLUMN admission_fee_paid_on date DEFAULT NULL,
  ADD COLUMN admission_fee_recorded_by_user_id bigint DEFAULT NULL;

-- Insert-only: one row per stage move.
CREATE TABLE applicant_stage_history (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  applicant_id bigint NOT NULL,
  from_status varchar(20) DEFAULT NULL,
  to_status varchar(20) NOT NULL,
  reason varchar(1000) DEFAULT NULL,
  notes varchar(2000) DEFAULT NULL,
  changed_by_user_id bigint DEFAULT NULL,
  changed_at datetime(6) NOT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  KEY fk_applicant_stage_history_organisation (organisation_id),
  KEY idx_applicant_stage_history_applicant (organisation_id, applicant_id, changed_at),
  CONSTRAINT fk_applicant_stage_history_applicant FOREIGN KEY (applicant_id) REFERENCES applicants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO applicant_stage_history (organisation_id, applicant_id, from_status, to_status, reason, changed_at, created_at, updated_at)
SELECT organisation_id, id, NULL, status, 'migrated', NOW(6), NOW(6), NOW(6) FROM applicants;

INSERT INTO permissions (code, module, description, created_at, updated_at)
SELECT 'ADMISSION_VERIFY', 'student', 'Verify an applicant''s record before admission', NOW(6), NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'ADMISSION_VERIFY');

INSERT INTO role_permissions (role_id, permission_id)
    SELECT rp.role_id, np.id
    FROM role_permissions rp
    JOIN permissions op ON op.id = rp.permission_id AND op.code = 'STUDENT_MANAGE'
    JOIN permissions np ON np.code = 'ADMISSION_VERIFY'
    WHERE NOT EXISTS (SELECT 1 FROM role_permissions x WHERE x.role_id = rp.role_id AND x.permission_id = np.id);

UPDATE school_template_master_items
    SET permission_codes = CONCAT(permission_codes, ',ADMISSION_VERIFY')
    WHERE category = 'ROLE' AND permission_codes IS NOT NULL
      AND FIND_IN_SET('STUDENT_MANAGE', permission_codes) > 0 AND FIND_IN_SET('ADMISSION_VERIFY', permission_codes) = 0;
UPDATE school_template_items
    SET permission_codes = CONCAT(permission_codes, ',ADMISSION_VERIFY')
    WHERE category = 'ROLE' AND permission_codes IS NOT NULL
      AND FIND_IN_SET('STUDENT_MANAGE', permission_codes) > 0 AND FIND_IN_SET('ADMISSION_VERIFY', permission_codes) = 0;
