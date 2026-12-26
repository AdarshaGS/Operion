-- SEC-M5: uploaded files are served only to the organisation that owns them, so each file needs a recorded owner.
CREATE TABLE asset_objects (
  id bigint NOT NULL AUTO_INCREMENT,
  organisation_id bigint NOT NULL,
  reference varchar(64) NOT NULL,
  created_at datetime(6) NOT NULL,
  updated_at datetime(6) NOT NULL,
  created_by bigint DEFAULT NULL,
  updated_by bigint DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_asset_objects_reference (reference),
  KEY idx_asset_objects_organisation (organisation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Files uploaded before this belong to the organisation whose records use them. Some columns hold a bare reference and
-- some a URL, so the last path segment is taken and must look like a stored file. A file no record uses, or one that
-- more than one organisation refers to, gets no owner and is no longer served.
INSERT INTO asset_objects (organisation_id, reference, created_at, updated_at)
SELECT MIN(used.organisation_id), used.reference, NOW(6), NOW(6)
FROM (
  SELECT organisation_id, SUBSTRING_INDEX(file_reference, '/', -1) AS reference FROM student_documents WHERE file_reference IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(file_ref, '/', -1) AS reference FROM applicant_documents WHERE file_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(file_reference, '/', -1) AS reference FROM staff_documents WHERE file_reference IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(file_reference, '/', -1) AS reference FROM vehicle_documents WHERE file_reference IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(attachment_ref, '/', -1) AS reference FROM homework WHERE attachment_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(attachment_ref, '/', -1) AS reference FROM homework_submissions WHERE attachment_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(attachment_ref, '/', -1) AS reference FROM learning_materials WHERE attachment_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(asset_ref, '/', -1) AS reference FROM answer_sheet_pages WHERE asset_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(logo_ref, '/', -1) AS reference FROM organisation_branding WHERE logo_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(stamp_ref, '/', -1) AS reference FROM organisation_branding WHERE stamp_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(signature_ref, '/', -1) AS reference FROM organisation_branding WHERE signature_ref IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(proof_file_reference, '/', -1) AS reference FROM adjustments WHERE proof_file_reference IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(proof_file_reference, '/', -1) AS reference FROM refunds WHERE proof_file_reference IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(proof_file_reference, '/', -1) AS reference FROM waivers WHERE proof_file_reference IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(proof_file_reference, '/', -1) AS reference FROM student_fee_assignments WHERE proof_file_reference IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(photo_url, '/', -1) AS reference FROM persons WHERE photo_url IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(photo_url, '/', -1) AS reference FROM profile_change_requests WHERE photo_url IS NOT NULL
  UNION
  SELECT organisation_id, SUBSTRING_INDEX(logo_url, '/', -1) AS reference FROM organisation_configurations WHERE logo_url IS NOT NULL
) used
WHERE REGEXP_LIKE(used.reference, '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.(png|jpg|pdf)$', 'c')
GROUP BY used.reference
HAVING COUNT(DISTINCT used.organisation_id) = 1;
