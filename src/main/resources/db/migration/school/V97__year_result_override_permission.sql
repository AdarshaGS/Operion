-- Overriding a computed year result is a separate, higher-trust action than computing or finalising it, so it gets its
-- own permission instead of sharing REPORT_CARD_PUBLISH.
INSERT INTO permissions (code, module, description, created_at, updated_at)
SELECT 'YEAR_RESULT_OVERRIDE', 'examination', 'Override a computed year result outcome (promoted, detained, completed)', NOW(6), NOW(6)
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'YEAR_RESULT_OVERRIDE');

-- Behaviour is unchanged on rollout: every role that can publish report cards (and so could override) keeps the ability.
-- Admins can then remove it from a role to split the two.
INSERT INTO role_permissions (role_id, permission_id)
SELECT rp.role_id, np.id
FROM role_permissions rp
JOIN permissions op ON op.id = rp.permission_id AND op.code = 'REPORT_CARD_PUBLISH'
JOIN permissions np ON np.code = 'YEAR_RESULT_OVERRIDE'
WHERE NOT EXISTS (SELECT 1 FROM role_permissions x WHERE x.role_id = rp.role_id AND x.permission_id = np.id);

-- Template roles (applied to schools set up later) get the same grant, so new schools match existing ones.
UPDATE school_template_master_items
    SET permission_codes = CONCAT(permission_codes, ',YEAR_RESULT_OVERRIDE')
    WHERE category = 'ROLE' AND permission_codes IS NOT NULL
      AND FIND_IN_SET('REPORT_CARD_PUBLISH', permission_codes) > 0 AND FIND_IN_SET('YEAR_RESULT_OVERRIDE', permission_codes) = 0;
UPDATE school_template_items
    SET permission_codes = CONCAT(permission_codes, ',YEAR_RESULT_OVERRIDE')
    WHERE category = 'ROLE' AND permission_codes IS NOT NULL
      AND FIND_IN_SET('REPORT_CARD_PUBLISH', permission_codes) > 0 AND FIND_IN_SET('YEAR_RESULT_OVERRIDE', permission_codes) = 0;
