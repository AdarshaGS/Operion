-- Class fees are applied automatically when a student is enrolled, promoted or imported.
--
-- 1. admission_settings.fee_clearance_mode now defaults to TRACK (the workflow runs, nothing is blocked).
-- 2. Every existing organisation is switched from OFF to TRACK. An absent row reads as OFF in the app, so
--    organisations with no row get one (organisations are known here through organisation_configurations and
--    fee_categories).
-- 3. The TUITION and ADMISSION fee categories (never transport) are flagged required_at_admission so their
--    structures are the ones assigned automatically.

ALTER TABLE admission_settings
    ALTER COLUMN fee_clearance_mode SET DEFAULT 'TRACK';

UPDATE admission_settings
SET fee_clearance_mode = 'TRACK', updated_at = NOW(6)
WHERE fee_clearance_mode = 'OFF';

INSERT INTO admission_settings (organisation_id, fee_clearance_mode, created_at, updated_at)
SELECT o.organisation_id, 'TRACK', NOW(6), NOW(6)
FROM (SELECT organisation_id FROM organisation_configurations
      UNION
      SELECT organisation_id FROM fee_categories) o
WHERE NOT EXISTS (SELECT 1 FROM admission_settings s WHERE s.organisation_id = o.organisation_id);

UPDATE fee_categories
SET required_at_admission = TRUE, updated_at = NOW(6)
WHERE UPPER(code) IN ('TUITION', 'ADMISSION')
  AND category_type <> 'TRANSPORT'
  AND required_at_admission = FALSE;
