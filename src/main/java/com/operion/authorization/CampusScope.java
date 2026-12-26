package com.operion.authorization;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import com.operion.common.TenantContext;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;

/**
 * Which campuses the current caller may see. A caller's memberships (ACTIVE, with an ACTIVE, non-portal role)
 * decide: Owner, an ALL_FUNCTIONS role, or any membership with no campus means unrestricted; otherwise the
 * union of the campuses their memberships are tied to. No actor in context (background/system work) and no such
 * membership (portal-only users, who are limited by their own links) are unrestricted here.
 * Resolved once per request (request attribute) - never cached across requests or on a thread.
 */
@Component
public class CampusScope {

	private static final String REQUEST_ATTRIBUTE = CampusScope.class.getName() + ".allowedCampusIds";

	/** Request-attribute value meaning "unrestricted", since an attribute cannot hold an empty Optional. */
	private static final Object UNRESTRICTED = new Object();

	private final OrganisationMembershipRepository membershipRepository;

	public CampusScope(OrganisationMembershipRepository membershipRepository) {
		this.membershipRepository = membershipRepository;
	}

	/** Empty = unrestricted; present = only these campus ids (never an empty set). */
	@SuppressWarnings("unchecked")
	public Optional<Set<Long>> allowedCampusIds() {
		Long actorId = TenantContext.getActorId();
		if (actorId == null) {
			return Optional.empty();
		}
		RequestAttributes attributes = RequestContextHolder.getRequestAttributes();
		if (attributes != null) {
			Object cached = attributes.getAttribute(REQUEST_ATTRIBUTE, RequestAttributes.SCOPE_REQUEST);
			if (cached == UNRESTRICTED) {
				return Optional.empty();
			}
			if (cached instanceof Set<?> ids) {
				return Optional.of((Set<Long>) ids);
			}
		}
		Optional<Set<Long>> resolved = resolve(actorId);
		if (attributes != null) {
			attributes.setAttribute(REQUEST_ATTRIBUTE, resolved.isPresent() ? (Object) resolved.get() : UNRESTRICTED,
					RequestAttributes.SCOPE_REQUEST);
		}
		return resolved;
	}

	private Optional<Set<Long>> resolve(Long actorId) {
		List<CampusGrant> grants = membershipRepository.findCampusGrantsForUser(actorId);
		if (grants.isEmpty()) {
			return Optional.empty();
		}
		Set<Long> campusIds = new HashSet<>();
		for (CampusGrant grant : grants) {
			if (grant.owner() || grant.allFunctionsCode() != null || grant.campusId() == null) {
				return Optional.empty();
			}
			campusIds.add(grant.campusId());
		}
		return Optional.of(Set.copyOf(campusIds));
	}

	public boolean isUnrestricted() {
		return allowedCampusIds().isEmpty();
	}

	/** True when the caller may see records on this campus. A record with no campus is visible to everyone. */
	public boolean allows(Long campusId) {
		if (campusId == null) {
			return true;
		}
		return allowedCampusIds().map(ids -> ids.contains(campusId)).orElse(true);
	}

	/** Throws IllegalArgumentException (mapped to 404, so existence is not revealed) when the campus is not allowed. */
	public void requireCampus(Long campusId, String notFoundMessage) {
		if (!allows(campusId)) {
			throw new IllegalArgumentException(notFoundMessage);
		}
	}

	/** Ids for an {@code IN (:campusIds)} predicate - never empty, so no {@code IN ()} is ever generated. */
	public Set<Long> campusIdsForQuery() {
		return allowedCampusIds().orElse(Set.of(-1L));
	}
}
