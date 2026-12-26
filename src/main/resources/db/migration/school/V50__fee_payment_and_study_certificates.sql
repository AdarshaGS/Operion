-- Two more certificate presets: a fee payment certificate (totals for the student's latest academic year, cleared
-- payments net of refunds) and a study certificate. Same pattern as V28: shared preset rows plus School setup template
-- rows, copied to organisations that already have a setup template.
INSERT INTO certificate_type_presets (code, name, title, body_template, particulars_template, manual_fields, number_format,
    once_per_student, requires_exit, requires_clearance, approval_required, guardian_requestable, created_at, updated_at)
VALUES
('FEE_PAYMENT', 'Fee Payment Certificate', 'FEE PAYMENT CERTIFICATE',
 'This is to certify that {{student.name}} (admission number {{student.admissionNumber}}), studying in {{class.current}} of {{school.name}}, has paid a total of {{fee.totalPaid}} ({{fee.totalPaidInWords}}) towards school fees for the academic year {{fee.academicYear}}, against {{fee.receiptCount}} receipt(s). The last payment was received on {{fee.lastPaymentDate}}.\n\nThis certificate is issued on request for the purpose of {{purpose}}.',
 NULL, NULL,
 'FP-{YYYY}-{SEQ:4}', 0, 0, 0, 0, 1, NOW(6), NOW(6)),
('STUDY', 'Study Certificate', 'STUDY CERTIFICATE',
 'This is to certify that {{student.name}} (admission number {{student.admissionNumber}}) is studying / studied in {{class.current}} of {{school.name}} during the academic year {{academicYear}}.\n\nDate of birth as per school records: {{student.dateOfBirth}}.\n\nThis certificate is issued on request for the purpose of {{purpose}}.',
 NULL, NULL,
 'SC-{YYYY}-{SEQ:4}', 0, 0, 0, 0, 1, NOW(6), NOW(6));

INSERT INTO school_template_master_items (category, name, code, description, module_code, created_at, updated_at)
VALUES
('CERTIFICATE_TYPE', 'Fee Payment Certificate', 'FEE_PAYMENT', 'Total fees paid in the year; guardians can request it', 'STUDENTS', NOW(6), NOW(6)),
('CERTIFICATE_TYPE', 'Study Certificate', 'STUDY', 'Proof of study in a class and year; guardians can request it', 'STUDENTS', NOW(6), NOW(6));

INSERT IGNORE INTO school_template_items (organisation_id, category, name, code, description, module_code, created_at, updated_at)
SELECT o.organisation_id, m.category, m.name, m.code, m.description, m.module_code, NOW(6), NOW(6)
FROM (SELECT DISTINCT organisation_id FROM school_template_items) o
JOIN school_template_master_items m ON m.category = 'CERTIFICATE_TYPE' AND m.code IN ('FEE_PAYMENT', 'STUDY');
