package com.operion.identity.auth.api;

import java.util.List;
import java.util.Set;

public record MeResponse(
		Long userId, Long organisationId, String organisationName, String email, Long personId, String personName,
		String firstName, String lastName, String campusName, String status, List<String> roleNames,
		List<RoleSummary> roles, Set<String> permissions, Set<String> disabledModules,
		/** True when an active membership is the org Owner - holds every permission without explicit role grants (see PermissionChecker). */
		boolean owner,
		/** True while the password was set by someone else and must be replaced; the server refuses everything but changing it. */
		boolean mustChangePassword) {
}
