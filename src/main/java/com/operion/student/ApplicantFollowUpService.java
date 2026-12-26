package com.operion.student;

import java.time.LocalDate;
import java.util.List;

import com.operion.audit.AuditLogService;
import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.InvalidRequestException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Logs follow-ups against open applicants and answers "who is due a call". */
@Service
public class ApplicantFollowUpService {

	private final ApplicantRepository applicantRepository;
	private final ApplicantFollowUpRepository followUpRepository;
	private final AuditLogService auditLogService;
	private final OrganisationMembershipRepository membershipRepository;

	public ApplicantFollowUpService(ApplicantRepository applicantRepository,
			ApplicantFollowUpRepository followUpRepository, AuditLogService auditLogService,
			OrganisationMembershipRepository membershipRepository) {
		this.applicantRepository = applicantRepository;
		this.followUpRepository = followUpRepository;
		this.auditLogService = auditLogService;
		this.membershipRepository = membershipRepository;
	}

	@Transactional
	public ApplicantFollowUp log(Long applicantId, LocalDate followUpDate, FollowUpChannel channel, String notes,
			String outcome, LocalDate nextFollowUpDate, Long assignedUserId) {
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (!ApplicantStatus.OPEN.contains(applicant.getStatus())) {
			throw new IllegalStateException("Follow-ups cannot be logged for an applicant who is " + applicant.getStatus());
		}
		if (nextFollowUpDate != null && nextFollowUpDate.isBefore(followUpDate)) {
			throw new InvalidRequestException("Next follow-up date must not be before the follow-up date");
		}
		requireActiveMember(assignedUserId);
		ApplicantFollowUp entry = followUpRepository.save(new ApplicantFollowUp(applicant, followUpDate, channel,
				trim(notes), trim(outcome), nextFollowUpDate, assignedUserId));
		LocalDate beforeNext = applicant.getNextFollowUpDate();
		Long owner = assignedUserId != null ? assignedUserId : (nextFollowUpDate == null ? null : applicant.getFollowUpOwnerId());
		applicant.scheduleFollowUp(nextFollowUpDate, owner);
		applicantRepository.save(applicant);
		auditLogService.record("Applicant", applicant.getId(), "APPLICANT_FOLLOW_UP_LOGGED", beforeNext, nextFollowUpDate);
		return entry;
	}

	public List<ApplicantFollowUp> list(Long applicantId) {
		return followUpRepository.findByApplicantIdOrderByFollowUpDateDescIdDesc(applicantId);
	}

	/** Open applicants whose next follow-up is on or before {@code asOf}, earliest first. */
	public List<Applicant> due(LocalDate asOf, Long ownerId) {
		return applicantRepository.findDueFollowUps(List.copyOf(ApplicantStatus.OPEN), asOf, ownerId);
	}

	/** Tenant-scoped (memberships carry @TenantId): the user must hold an ACTIVE membership of this organisation. */
	private void requireActiveMember(Long userId) {
		if (userId == null) {
			return;
		}
		boolean active = membershipRepository.findByUserId(userId).stream()
				.anyMatch(m -> m.getStatus() == MembershipStatus.ACTIVE);
		if (!active) {
			throw new InvalidRequestException("Assigned user is not a member of this organisation");
		}
	}

	private static String trim(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}
}
