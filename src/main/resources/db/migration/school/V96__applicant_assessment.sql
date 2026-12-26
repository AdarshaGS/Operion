-- Admissions A4: entrance assessment, whole-record verification notes, and the optional assessment gate.
ALTER TABLE admission_settings
  ADD COLUMN assessment_required boolean NOT NULL DEFAULT false;

ALTER TABLE applicants
  ADD COLUMN verification_notes varchar(1000) DEFAULT NULL;

-- One assessment per applicant (re-recording updates it; changes are audited).
CREATE TABLE applicant_assessments (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  applicant_id bigint NOT NULL,
  assessed_on date NOT NULL,
  total_score decimal(8,2) NOT NULL,
  max_score decimal(8,2) NOT NULL,
  outcome varchar(20) NOT NULL,
  remarks varchar(1000) DEFAULT NULL,
  assessed_by_user_id bigint DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_applicant_assessments_applicant (applicant_id),
  KEY fk_applicant_assessments_organisation (organisation_id),
  CONSTRAINT fk_applicant_assessments_applicant FOREIGN KEY (applicant_id) REFERENCES applicants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE applicant_assessment_components (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  assessment_id bigint NOT NULL,
  name varchar(100) NOT NULL,
  score decimal(8,2) NOT NULL,
  max_score decimal(8,2) NOT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  KEY fk_applicant_assessment_components_organisation (organisation_id),
  KEY idx_applicant_assessment_components_assessment (assessment_id),
  CONSTRAINT fk_applicant_assessment_components_assessment FOREIGN KEY (assessment_id) REFERENCES applicant_assessments (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
