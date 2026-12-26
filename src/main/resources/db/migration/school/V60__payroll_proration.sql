-- Mid-month joining/leaving proration. staff_profiles already has date_of_joining; add the leaving date
-- (set when an exit is recorded) and backfill it for staff who have already left.
ALTER TABLE staff_profiles
    ADD COLUMN date_of_leaving DATE NULL;

UPDATE staff_profiles sp
    JOIN (SELECT staff_profile_id, MAX(exit_date) AS exit_date FROM staff_exits GROUP BY staff_profile_id) e
        ON e.staff_profile_id = sp.id
SET sp.date_of_leaving = e.exit_date
WHERE sp.status IN ('RESIGNED', 'TERMINATED');

-- Existing payslips were all full-month: left NULL, which readers treat as "not prorated".
ALTER TABLE payslips
    ADD COLUMN calendar_days INT          NULL,
    ADD COLUMN payable_days  DECIMAL(5,1) NULL;
