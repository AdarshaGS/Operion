-- Insert-only log of enquiry follow-ups (calls, visits, ...).
CREATE TABLE applicant_follow_ups (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  applicant_id bigint NOT NULL,
  follow_up_date date NOT NULL,
  channel varchar(20) NOT NULL,
  notes varchar(2000) DEFAULT NULL,
  outcome varchar(500) DEFAULT NULL,
  next_follow_up_date date DEFAULT NULL,
  assigned_user_id bigint DEFAULT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  KEY fk_applicant_follow_ups_organisation (organisation_id),
  KEY idx_applicant_follow_ups_applicant (organisation_id, applicant_id, follow_up_date),
  CONSTRAINT fk_applicant_follow_ups_applicant FOREIGN KEY (applicant_id) REFERENCES applicants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
