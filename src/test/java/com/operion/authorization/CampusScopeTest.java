package com.operion.authorization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Set;

import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class CampusScopeTest {

	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private UserRepository userRepository;
	@Autowired
	private PersonRepository personRepository;
	@Autowired
	private RoleRepository roleRepository;
	@Autowired
	private PermissionRepository permissionRepository;
	@Autowired
	private OrganisationMembershipRepository membershipRepository;
	@Autowired
	private CampusRepository campusRepository;

	private CampusScope scope;
	private User user;
	private Person person;
	private Campus campusA;
	private Campus campusB;
	private static final java.util.concurrent.atomic.AtomicInteger UNIQUE = new java.util.concurrent.atomic.AtomicInteger();
	private int seq;

	@BeforeEach
	void setUp() {
		scope = new CampusScope(membershipRepository);
		int n = UNIQUE.incrementAndGet();
		Organisation org = organisationRepository.save(new Organisation("Scope School", "Scope Trust", "scope-school-" + n));
		user = userRepository.save(new User("scope" + n + "@example.com", null, "hash"));
		TenantContext.set(org.getId(), user.getId());
		person = personRepository.save(new Person("Scope", "Tester"));
		campusA = campusRepository.save(new Campus("A", "A"));
		campusB = campusRepository.save(new Campus("B", "B"));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Role role(boolean portal, RoleStatus status, String... permissionCodes) {
		Role role = new Role("Role" + seq++, "r", false, false, portal);
		for (String code : permissionCodes) {
			role.grant(permissionRepository.save(new Permission(code, "test", null)));
		}
		role.setStatus(status);
		return roleRepository.save(role);
	}

	private OrganisationMembership member(Role role, Campus campus, boolean owner, MembershipStatus status) {
		OrganisationMembership m = new OrganisationMembership(user, person, role, campus, null, owner);
		m.setStatus(status);
		return membershipRepository.save(m);
	}

	@Test
	void campusTiedMembershipIsRestrictedToThatCampus() {
		member(role(false, RoleStatus.ACTIVE), campusA, false, MembershipStatus.ACTIVE);

		assertThat(scope.allowedCampusIds()).contains(Set.of(campusA.getId()));
		assertThat(scope.allows(campusA.getId())).isTrue();
		assertThat(scope.allows(campusB.getId())).isFalse();
		assertThatThrownBy(() -> scope.requireCampus(campusB.getId(), "No class with id 9"))
				.isInstanceOf(IllegalArgumentException.class).hasMessage("No class with id 9");
	}

	@Test
	void membershipWithNoCampusIsUnrestricted() {
		member(role(false, RoleStatus.ACTIVE), null, false, MembershipStatus.ACTIVE);
		assertThat(scope.allowedCampusIds()).isEmpty();
		assertThat(scope.isUnrestricted()).isTrue();
	}

	@Test
	void unionsTwoCampusMemberships() {
		member(role(false, RoleStatus.ACTIVE), campusA, false, MembershipStatus.ACTIVE);
		member(role(false, RoleStatus.ACTIVE), campusB, false, MembershipStatus.ACTIVE);
		assertThat(scope.allowedCampusIds()).contains(Set.of(campusA.getId(), campusB.getId()));
	}

	@Test
	void campusMembershipPlusOrganisationWideMembershipIsUnrestricted() {
		member(role(false, RoleStatus.ACTIVE), campusA, false, MembershipStatus.ACTIVE);
		member(role(false, RoleStatus.ACTIVE), null, false, MembershipStatus.ACTIVE);
		assertThat(scope.isUnrestricted()).isTrue();
	}

	@Test
	void ownerIsUnrestrictedEvenWhenTiedToACampus() {
		member(role(false, RoleStatus.ACTIVE), campusA, true, MembershipStatus.ACTIVE);
		assertThat(scope.isUnrestricted()).isTrue();
	}

	@Test
	void allFunctionsRoleIsUnrestrictedEvenWhenTiedToACampus() {
		member(role(false, RoleStatus.ACTIVE, "ALL_FUNCTIONS"), campusA, false, MembershipStatus.ACTIVE);
		assertThat(scope.isUnrestricted()).isTrue();
	}

	@Test
	void portalOnlyUserIsNotLimitedHere() {
		member(role(true, RoleStatus.ACTIVE), campusA, false, MembershipStatus.ACTIVE);
		assertThat(scope.isUnrestricted()).isTrue();
	}

	@Test
	void portalMembershipDoesNotWidenOrNarrowAStaffCampusScope() {
		member(role(false, RoleStatus.ACTIVE), campusA, false, MembershipStatus.ACTIVE);
		member(role(true, RoleStatus.ACTIVE), null, false, MembershipStatus.ACTIVE);
		assertThat(scope.allowedCampusIds()).contains(Set.of(campusA.getId()));
	}

	@Test
	void inactiveMembershipOrRoleIsIgnored() {
		member(role(false, RoleStatus.ACTIVE), campusA, false, MembershipStatus.ACTIVE);
		member(role(false, RoleStatus.ACTIVE), null, false, MembershipStatus.INACTIVE);
		member(role(false, RoleStatus.INACTIVE), null, false, MembershipStatus.ACTIVE);
		assertThat(scope.allowedCampusIds()).contains(Set.of(campusA.getId()));
	}

	@Test
	void noActorInContextIsUnrestricted() {
		member(role(false, RoleStatus.ACTIVE), campusA, false, MembershipStatus.ACTIVE);
		TenantContext.set(TenantContext.getOrganisationId(), null);
		assertThat(scope.isUnrestricted()).isTrue();
	}
}
