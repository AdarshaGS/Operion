-- "Staff can see their own performance" moved to the Global configurations page (GlobalConfigKey
-- STAFF_PERFORMANCE_SELF_VIEW, off by default). Only organisations that had switched it on need a row: a missing row
-- means off. kpi_settings is no longer read; it is left in place so nothing is lost.
INSERT INTO global_configurations (organisation_id, module, config_key, config_value, created_at, updated_at)
SELECT k.organisation_id, 'performance', 'STAFF_PERFORMANCE_SELF_VIEW', 'true', NOW(6), NOW(6)
FROM kpi_settings k
WHERE k.teacher_self_view = 1
  AND NOT EXISTS (SELECT 1 FROM global_configurations g
                  WHERE g.organisation_id = k.organisation_id AND g.config_key = 'STAFF_PERFORMANCE_SELF_VIEW');
