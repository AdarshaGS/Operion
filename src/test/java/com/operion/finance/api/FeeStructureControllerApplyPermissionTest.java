package com.operion.finance.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.PermissionChecker;
import com.operion.common.TenantContext;
import com.operion.finance.FeeApplyService;
import com.operion.finance.FeeApplyService.ApplyRequest;
import com.operion.finance.FeeApplyService.ApplyResult;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Adding a fee needs all three of FEE_STRUCTURE_MANAGE, FEE_ASSIGNMENT_MANAGE and FEE_INVOICE_MANAGE - also for a dry run. */
class FeeStructureControllerApplyPermissionTest {

	private static final long ACTOR = 42L;

	private final OrganisationMembershipRepository memberships = mock(OrganisationMembershipRepository.class);
	private final FeeApplyService applyService = mock(FeeApplyService.class);
	private final FeeStructureController controller = new FeeStructureController(null, null, null, null, null, null, applyService,
			new PermissionChecker(memberships));
	private final ApplyRequest request = new ApplyRequest(1L, 2L, new BigDecimal("100"), List.of(), "EVERYONE", null, null, true, null);

	@BeforeEach
	void setUp() {
		TenantContext.set(1L, ACTOR);
	}

	@AfterEach
	void clear() {
		TenantContext.clear();
	}

	private void holds(String... codes) {
		when(memberships.findActivePermissionCodesForUser(ACTOR)).thenReturn(Set.of(codes));
	}

	@Test
	void missingAnyOneOfTheThreePermissionsIsRefused() {
		for (String missing : List.of("FEE_STRUCTURE_MANAGE", "FEE_ASSIGNMENT_MANAGE", "FEE_INVOICE_MANAGE")) {
			holds(List.of("FEE_STRUCTURE_MANAGE", "FEE_ASSIGNMENT_MANAGE", "FEE_INVOICE_MANAGE").stream()
					.filter(c -> !c.equals(missing)).toArray(String[]::new));
			assertThatThrownBy(() -> controller.apply(request)).isInstanceOf(AuthorizationDeniedException.class);
		}
		verify(applyService, never()).apply(any());
	}

	@Test
	void holdingAllThreeReachesTheService() {
		holds("FEE_STRUCTURE_MANAGE", "FEE_ASSIGNMENT_MANAGE", "FEE_INVOICE_MANAGE");
		ApplyResult expected = new ApplyResult(true, 0, 0, BigDecimal.ZERO, List.of());
		when(applyService.apply(request)).thenReturn(expected);
		assertThat(controller.apply(request)).isSameAs(expected);
	}
}
