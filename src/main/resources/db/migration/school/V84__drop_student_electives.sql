-- Subjects are mapped to the class only: every current student of a class takes every ACTIVE class subject.
-- Per-student electives (student_subject_selections) and the per-class mandatory flag are removed with their data.
-- Dropping the table drops its foreign keys; is_mandatory has no index or constraint of its own.
DROP TABLE student_subject_selections;
ALTER TABLE class_subjects DROP COLUMN is_mandatory;
