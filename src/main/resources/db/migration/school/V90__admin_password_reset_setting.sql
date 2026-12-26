-- Admin-initiated password reset: ADMIN_PASSWORD_RESET_VIA_EMAIL (GlobalConfigKey) chooses between an emailed link
-- (true, the default) and a one-time temporary password. The organisations table lives in the platform database, so
-- the default is seeded for every organisation that already has members; a missing row means the same default, so
-- organisations created later need nothing.
INSERT INTO global_configurations (organisation_id, module, config_key, config_value, created_at, updated_at)
SELECT DISTINCT m.organisation_id, 'access', 'ADMIN_PASSWORD_RESET_VIA_EMAIL', 'true', NOW(6), NOW(6)
FROM organisation_memberships m
WHERE NOT EXISTS (SELECT 1 FROM global_configurations g
                  WHERE g.organisation_id = m.organisation_id AND g.config_key = 'ADMIN_PASSWORD_RESET_VIA_EMAIL');
