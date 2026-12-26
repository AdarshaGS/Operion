-- Applicant's mobile number from the careers form. Nullable: applications received before this have none.
ALTER TABLE job_applications ADD COLUMN phone varchar(30) DEFAULT NULL AFTER email;
