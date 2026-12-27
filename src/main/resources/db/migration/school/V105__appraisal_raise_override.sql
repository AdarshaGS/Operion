-- Why the school owner gave a raise to someone who was not eligible under their group's rules; null for an eligible person.
ALTER TABLE appraisal_raises ADD COLUMN override_reason VARCHAR(500) NULL;
