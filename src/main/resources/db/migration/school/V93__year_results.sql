-- Year-level result per student enrolment (computed from the latest published FINAL report card, optionally overridden
-- by a person with a reason) and a per-section finalise lock. While a section is FINALISED for a year, marks entry,
-- marks correction and report-card publishing for that section's students are refused.
CREATE TABLE year_results (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  academic_year_id bigint NOT NULL,
  section_id bigint NOT NULL,
  enrollment_id bigint NOT NULL,
  student_id bigint NOT NULL,
  computed_outcome varchar(20) NOT NULL,
  override_outcome varchar(20) DEFAULT NULL,
  override_reason varchar(500) DEFAULT NULL,
  override_by_user_id bigint DEFAULT NULL,
  override_at datetime(6) DEFAULT NULL,
  computed_at datetime(6) NOT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_year_results_enrollment_year (organisation_id, enrollment_id, academic_year_id),
  KEY idx_year_results_section_year (organisation_id, section_id, academic_year_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE section_result_locks (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  academic_year_id bigint NOT NULL,
  section_id bigint NOT NULL,
  status varchar(20) NOT NULL,
  finalised_by_user_id bigint DEFAULT NULL,
  finalised_at datetime(6) DEFAULT NULL,
  reopened_by_user_id bigint DEFAULT NULL,
  reopened_at datetime(6) DEFAULT NULL,
  reopen_reason varchar(500) DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_section_result_locks_section_year (organisation_id, section_id, academic_year_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Re-opening finalised results is higher-trust than finalising them. Not granted to any role: Owners and ALL_FUNCTIONS
-- holders bypass; an organisation grants it to its principal role explicitly.
INSERT INTO permissions (code, module, description, created_at, updated_at)
SELECT 'YEAR_RESULT_UNFINALISE', 'examination', 'Reopen finalised year results so marks can change again', NOW(6), NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'YEAR_RESULT_UNFINALISE');
