-- Fixed-date holidays for the School Starter Pack (template category HOLIDAY). The month and day are held in
-- `code` as MM-DD; applying the template turns each into a HOLIDAY entry in the target academic year's working
-- calendar. Only dates that are the same every year are seeded: moving festivals (Diwali, Holi, Eid, ...) change
-- each year, so a school adds those itself.

INSERT INTO school_template_master_items (category, name, code, module_code, created_at, updated_at)
VALUES
('HOLIDAY', 'New Year''s Day', '01-01', 'ACADEMICS', NOW(6), NOW(6)),
('HOLIDAY', 'Republic Day', '01-26', 'ACADEMICS', NOW(6), NOW(6)),
('HOLIDAY', 'Ambedkar Jayanti', '04-14', 'ACADEMICS', NOW(6), NOW(6)),
('HOLIDAY', 'May Day', '05-01', 'ACADEMICS', NOW(6), NOW(6)),
('HOLIDAY', 'Independence Day', '08-15', 'ACADEMICS', NOW(6), NOW(6)),
('HOLIDAY', 'Gandhi Jayanti', '10-02', 'ACADEMICS', NOW(6), NOW(6)),
('HOLIDAY', 'Kannada Rajyotsava', '11-01', 'ACADEMICS', NOW(6), NOW(6)),
('HOLIDAY', 'Christmas', '12-25', 'ACADEMICS', NOW(6), NOW(6));

-- Organisations whose template catalog was already copied from the master list are not re-seeded, so give them
-- the new rows now (organisations with no catalog yet get them on first read). IGNORE skips a row an admin
-- already added by hand under the same (organisation_id, category, name).
INSERT IGNORE INTO school_template_items (organisation_id, category, name, code, module_code, created_at, updated_at)
SELECT o.organisation_id, m.category, m.name, m.code, m.module_code, NOW(6), NOW(6)
FROM (SELECT DISTINCT organisation_id FROM school_template_items) o
JOIN school_template_master_items m ON m.category = 'HOLIDAY';
