package com.operion.identity.auth;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import com.operion.common.SchedulerHeartbeat;
import com.operion.common.TenantContext;
import com.operion.common.persistence.TenantDatabaseUnavailableException;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.Test;

class RefreshTokenCleanupSchedulerTest {

	@Test
	void anOrganisationWhoseDatabaseIsUnavailableDoesNotStopTheOthers() {
		OrganisationRepository organisations = mock(OrganisationRepository.class);
		RefreshTokenRepository tokens = mock(RefreshTokenRepository.class);
		Organisation first = mock(Organisation.class);
		Organisation second = mock(Organisation.class);
		when(first.getId()).thenReturn(1L);
		when(second.getId()).thenReturn(2L);
		when(organisations.findAll()).thenReturn(List.of(first, second));
		when(tokens.deleteSpent(any())).thenThrow(new RuntimeException("wrapped", new TenantDatabaseUnavailableException("down"))).thenReturn(3);

		new RefreshTokenCleanupScheduler(organisations, tokens, mock(SchedulerHeartbeat.class)).deleteSpentTokens();

		verify(tokens, times(2)).deleteSpent(any());
		org.assertj.core.api.Assertions.assertThat(TenantContext.getOrganisationId()).isNull();
	}
}
