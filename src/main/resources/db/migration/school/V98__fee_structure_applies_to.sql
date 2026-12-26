-- Who a fee line applies to: EVERYONE (all classes of the year), CLASS (chosen classes), STUDENT (chosen students).
-- NULL = a line created before this existed; its behaviour is unchanged (charged at admission only when its
-- category is flagged required-at-admission).
ALTER TABLE fee_structures ADD COLUMN applies_to VARCHAR(20) NULL;
