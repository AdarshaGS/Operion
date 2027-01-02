package com.operion.performance;

import java.util.Map;
import java.util.Set;

import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.TenantContext;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Who may give the MANAGER rating: the person's reporting manager (from their staff profile) or an Owner. With no
 * reporting manager set, only an Owner may. Everyone else with the review permission rates as a peer.
 */
@Component
public class ManagerRatingPolicy {

	public static final String DENIED_MESSAGE = "Only the reporting manager or the school owner can give the manager rating";

	private final StaffProfileRepository staffProfileRepository;
	private final OrganisationMembershipRepository membershipRepository;
	private final CallerPerson callerPerson;

	public ManagerRatingPolicy(StaffProfileRepository staffProfileRepository, OrganisationMembershipRepository membershipRepository,
			CallerPerson callerPerson) {
		this.staffProfileRepository = staffProfileRepository;
		this.membershipRepository = membershipRepository;
		this.callerPerson = callerPerson;
	}

	/** {@code reviewerPersonId} may be null (an Owner without a person record): then only the Owner rule can allow. */
	@Transactional(readOnly = true)
	public boolean mayRate(Long teacherPersonId, Long reviewerPersonId) {
		if (callerIsOwner()) {
			return true;
		}
		if (reviewerPersonId == null) {
			return false;
		}
		return staffProfileRepository.findByPersonId(teacherPersonId).map(StaffProfile::getReportingManager)
				.map(manager -> manager.getPerson().getId().equals(reviewerPersonId)).orElse(false);
	}

	/** Whether the caller themself may give the MANAGER rating, for the form to show or hide the choice. */
	@Transactional(readOnly = true)
	public boolean callerMayRate(Long teacherPersonId) {
		Long callerId;
		try {
			callerId = callerPerson.personId();
		} catch (RuntimeException e) {
			callerId = null;
		}
		return mayRate(teacherPersonId, callerId);
	}

	/**
	 * People nobody may give a MANAGER rating: nobody rates themself as manager, so an organisation's only Owner has no one
	 * unless a reporting manager is set. Everyone else can be rated by an Owner.
	 */
	@Transactional(readOnly = true)
	public Set<Long> withoutPossibleRater(Map<Long, StaffProfile> profiles) {
		Set<Long> owners = membershipRepository.findActiveOwnerPersonIds();
		if (owners.size() != 1) {
			return Set.of();
		}
		Long owner = owners.iterator().next();
		StaffProfile profile = profiles.get(owner);
		StaffProfile manager = profile == null ? null : profile.getReportingManager();
		return manager == null || manager.getPerson().getId().equals(owner) ? Set.of(owner) : Set.of();
	}

	public boolean callerIsOwner() {
		Long userId = TenantContext.getActorId();
		return userId != null && membershipRepository.existsByUserIdAndStatusAndOwner(userId, MembershipStatus.ACTIVE, true);
	}
}
