-- Optional terms (semesters / quarters) inside an academic year. An exam may point at one term of its own year.
CREATE TABLE academic_terms (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    organisation_id  BIGINT NOT NULL,
    academic_year_id BIGINT NOT NULL,
    name             VARCHAR(100) NOT NULL,
    sequence_no      INT NOT NULL,
    start_date       DATE NOT NULL,
    end_date         DATE NOT NULL,
    created_at       DATETIME(6) NOT NULL,
    updated_at       DATETIME(6) NOT NULL,
    created_by       BIGINT,
    updated_by       BIGINT,
    CONSTRAINT fk_academic_terms_year FOREIGN KEY (academic_year_id) REFERENCES academic_years (id),
    CONSTRAINT uq_academic_terms_year_seq UNIQUE (organisation_id, academic_year_id, sequence_no),
    CONSTRAINT uq_academic_terms_year_name UNIQUE (organisation_id, academic_year_id, name)
) ENGINE = InnoDB;

ALTER TABLE exams ADD COLUMN term_id BIGINT NULL;
ALTER TABLE exams ADD CONSTRAINT fk_exams_term FOREIGN KEY (term_id) REFERENCES academic_terms (id);
CREATE INDEX idx_exams_term ON exams (term_id);
