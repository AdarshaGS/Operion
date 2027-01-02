package com.operion.authorization;

import java.util.Collection;
import java.util.List;
import java.util.Set;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OrganisationMembershipRepository extends JpaRepository<OrganisationMembership, Long> {

	List<OrganisationMembership> findByUserId(Long userId);

	List<OrganisationMembership> findByPersonId(Long personId);

	/** One query for a whole page of people (e.g. the staff roster's access status). Every association on the
	 * membership is fetched with the rows (person, campus and department are eager {@code @ManyToOne}s, so
	 * leaving them out costs one extra select per distinct value) - building a response per row triggers no
	 * further selects. */
	@Query("""
			SELECT m FROM OrganisationMembership m
			JOIN FETCH m.user
			JOIN FETCH m.role
			JOIN FETCH m.person
			LEFT JOIN FETCH m.campus
			LEFT JOIN FETCH m.department
			WHERE m.person.id IN :personIds
			""")
	List<OrganisationMembership> findByPersonIdIn(@Param("personIds") Collection<Long> personIds);

	List<OrganisationMembership> findByStatus(MembershipStatus status);

	List<OrganisationMembership> findByCampusIdAndStatus(Long campusId, MembershipStatus status);

	long countByStatus(MembershipStatus status);

	boolean existsByUserIdAndRoleIdAndStatus(Long userId, Long roleId, MembershipStatus status);

	boolean existsByUserIdAndStatusAndOwner(Long userId, MembershipStatus status, boolean owner);

	/** The people behind the organisation's active Owner memberships. */
	@Query("""
			SELECT DISTINCT m.person.id FROM OrganisationMembership m
			WHERE m.owner = true AND m.status = com.operion.authorization.MembershipStatus.ACTIVE
			""")
	Set<Long> findActiveOwnerPersonIds();

	/**
	 * Union of permission codes across every ACTIVE membership (a user can hold more than
	 * one role at once, e.g. parent + teacher) with an ACTIVE role, scoped to the current
	 * tenant automatically via {@code @TenantId} like every other query in this codebase -
	 * no explicit organisation_id predicate needed. Backs {@link PermissionInterceptor},
	 * so this runs on every permission-gated request in the app - @Param is explicit here
	 * (unlike other custom @Query methods in this codebase, which lean on the
	 * -parameters compiler flag instead) precisely because this one is that load-bearing:
	 * a build lacking that flag (e.g. compiled via an IDE's own JDT rather than Gradle)
	 * would otherwise 500 every permission-gated endpoint in the entire app.
	 */
	@Query("""
			SELECT DISTINCT p.code FROM OrganisationMembership m
			JOIN m.role r
			JOIN r.permissions p
			WHERE m.user.id = :userId AND m.status = com.operion.authorization.MembershipStatus.ACTIVE
			  AND r.status = com.operion.authorization.RoleStatus.ACTIVE
			""")
	Set<String> findActivePermissionCodesForUser(@Param("userId") Long userId);

	/**
	 * Active memberships eligible to hold the given permission - either directly via their
	 * role's permission set, or as an Owner (who bypasses granular checks entirely, same
	 * rule as {@link PermissionInterceptor}). Backs approver pickers (#280) that need to
	 * list "who can approve this", not just check a single caller.
	 */
	@Query("""
			SELECT DISTINCT m FROM OrganisationMembership m
			JOIN m.role r
			LEFT JOIN r.permissions p
			WHERE m.status = com.operion.authorization.MembershipStatus.ACTIVE
			  AND r.status = com.operion.authorization.RoleStatus.ACTIVE
			  AND (m.owner = true OR p.code = :permissionCode)
			""")
	List<OrganisationMembership> findActiveMembersWithPermission(@Param("permissionCode") String permissionCode);

	/** One row per ACTIVE membership of the user whose role is ACTIVE and not a portal role, with the campus it is
	 * tied to (null = organisation-wide) and ALL_FUNCTIONS if the role holds it. Backs {@link CampusScope}. */
	@Query("""
			SELECT new com.operion.authorization.CampusGrant(m.owner, m.campus.id, p.code)
			FROM OrganisationMembership m
			JOIN m.role r
			LEFT JOIN r.permissions p ON p.code = 'ALL_FUNCTIONS'
			WHERE m.user.id = :userId AND m.status = com.operion.authorization.MembershipStatus.ACTIVE
			  AND r.status = com.operion.authorization.RoleStatus.ACTIVE AND r.portal = false
			""")
	List<CampusGrant> findCampusGrantsForUser(@Param("userId") Long userId);
}
