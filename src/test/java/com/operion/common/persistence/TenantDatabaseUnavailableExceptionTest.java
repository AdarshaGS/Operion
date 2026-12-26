package com.operion.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class TenantDatabaseUnavailableExceptionTest {

	@Test
	void isCauseFindsTheExceptionDirectlyOrInTheCauseChain() {
		TenantDatabaseUnavailableException unavailable = new TenantDatabaseUnavailableException("down");
		assertThat(TenantDatabaseUnavailableException.isCause(unavailable)).isTrue();
		assertThat(TenantDatabaseUnavailableException.isCause(new RuntimeException("wrapped", new IllegalStateException(unavailable)))).isTrue();
	}

	@Test
	void isCauseIsFalseForUnrelatedErrorsAndSurvivesCycles() {
		assertThat(TenantDatabaseUnavailableException.isCause(null)).isFalse();
		assertThat(TenantDatabaseUnavailableException.isCause(new RuntimeException("x", new IllegalStateException("y")))).isFalse();
		RuntimeException a = new RuntimeException("a");
		RuntimeException b = new RuntimeException("b", a);
		a.initCause(b);
		assertThat(TenantDatabaseUnavailableException.isCause(a)).isFalse();
	}
}
