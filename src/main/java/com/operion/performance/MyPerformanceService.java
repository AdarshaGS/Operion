package com.operion.performance;

import java.time.LocalDate;
import java.util.List;

import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentStatus;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A staff member's view of their own performance. Not behind a permission - everyone with an active or on-leave staff
 * profile, or an active class assignment, may look at themself - but off until the organisation turns on {@link GlobalConfigKey#STAFF_PERFORMANCE_SELF_VIEW}.
 */
@Service
public class MyPerformanceService {

	private final GlobalConfigurationService configurationService;
	private final CallerPerson callerPerson;
	private final TeacherAssignmentRepository assignmentRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final KpiService kpiService;
	private final AppraisalService appraisalService;

	public MyPerformanceService(GlobalConfigurationService configurationService, CallerPerson callerPerson,
			TeacherAssignmentRepository assignmentRepository, StaffProfileRepository staffProfileRepository, KpiService kpiService,
			AppraisalService appraisalService) {
		this.staffProfileRepository = staffProfileRepository;
		this.configurationService = configurationService;
		this.callerPerson = callerPerson;
		this.assignmentRepository = assignmentRepository;
		this.kpiService = kpiService;
		this.appraisalService = appraisalService;
	}

	@Transactional(readOnly = true)
	public KpiService.Scorecard scorecard(LocalDate from, LocalDate to) {
		return kpiService.selfScorecard(callingTeacher(), from, to);
	}

	@Transactional(readOnly = true)
	public List<AppraisalService.CycleView> cycles() {
		callingTeacher();
		return appraisalService.cycles();
	}

	@Transactional(readOnly = true)
	public AppraisalService.Appraisal appraisal(Long cycleId) {
		return appraisalService.selfAppraisal(cycleId, callingTeacher());
	}

	@Transactional
	public AppraisalService.FeedbackView selfAppraise(Long cycleId, int rating, String comment) {
		Long personId = callingTeacher();
		return appraisalService.giveFeedback(cycleId, personId, personId, FeedbackSource.SELF, rating, comment);
	}

	@Transactional
	public AppraisalService.GoalView addGoal(Long cycleId, String title, String description) {
		return appraisalService.addGoal(cycleId, callingTeacher(), title, description);
	}

	@Transactional
	public AppraisalService.Acknowledgement acknowledge(Long cycleId) {
		return appraisalService.acknowledge(cycleId, callingTeacher());
	}

	/** The caller's person id, once the organisation allows self-view and the caller is active staff. */
	private Long callingTeacher() {
		if (!configurationService.isEnabled(GlobalConfigKey.STAFF_PERFORMANCE_SELF_VIEW)) {
			throw new AuthorizationDeniedException("Staff cannot view their own performance in this organisation");
		}
		Long personId = callerPerson.personId();
		boolean teaches = assignmentRepository.findByTeacherPersonId(personId).stream().anyMatch(a -> a.getStatus() == TeacherAssignmentStatus.ACTIVE);
		boolean staff = staffProfileRepository.findByPersonId(personId)
				.filter(p -> p.getStatus() == StaffProfileStatus.ACTIVE || p.getStatus() == StaffProfileStatus.ON_LEAVE).isPresent();
		if (!teaches && !staff) {
			throw new AuthorizationDeniedException("Only active staff can view this");
		}
		return personId;
	}
}
