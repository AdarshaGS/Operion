package com.operion.academic.api;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

/** A missing subjectId must fail bean validation (-> 400 via ApiExceptionHandler) instead of reaching findById(null). */
class AssignSubjectRequestTest {

	private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

	@Test
	void missingSubjectIdIsRejected() {
		var violations = validator.validate(new AssignSubjectRequest(null, 4));

		assertThat(violations).hasSize(1);
		assertThat(violations.iterator().next().getPropertyPath()).hasToString("subjectId");
	}

	@Test
	void subjectIdPresentIsAccepted() {
		assertThat(validator.validate(new AssignSubjectRequest(1L, 4))).isEmpty();
	}
}
