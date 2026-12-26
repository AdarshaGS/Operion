-- Applicant document uploads: a file per row (re-upload supersedes), with verification. Rows without a file
-- (file_ref NULL) remain the plain received-checklist entries.
-- MySQL's FK on applicant_id relies on the unique index, so a plain index must exist before it is dropped.
CREATE INDEX idx_applicant_documents_applicant ON applicant_documents (applicant_id);
ALTER TABLE applicant_documents DROP INDEX uq_applicant_documents_applicant_type;

ALTER TABLE applicant_documents
  ADD COLUMN file_ref varchar(255) DEFAULT NULL,
  ADD COLUMN file_name varchar(255) DEFAULT NULL,
  ADD COLUMN mime_type varchar(100) DEFAULT NULL,
  ADD COLUMN verification_status varchar(20) DEFAULT NULL,
  ADD COLUMN verified_by_user_id bigint DEFAULT NULL,
  ADD COLUMN verified_at datetime(6) DEFAULT NULL,
  ADD COLUMN rejection_reason varchar(1000) DEFAULT NULL,
  ADD COLUMN record_status varchar(20) NOT NULL DEFAULT 'ACTIVE';
