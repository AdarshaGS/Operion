package com.operion.performance;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentStatus;
import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Appraisal cycles: reviewer ratings, self-appraisal and goals around the scorecard. Administrators see
 * everything with names. A teacher sees their own self-appraisal and goals while a cycle is open, and the
 * manager and peer ratings only once it is closed - peer ratings without the reviewer's name.
 */
@Service
public class AppraisalService {

	public record CycleView(Long id, String name, LocalDate startDate, LocalDate endDate, AppraisalCycleStatus status) {

		static CycleView of(AppraisalCycle c) {
			return new CycleView(c.getId(), c.getName(), c.getStartDate(), c.getEndDate(), c.getStatus());
		}
	}

	/** {@code mine} marks the rating the viewer gave themself, so the form can open pre-filled with it. */
	public record FeedbackView(Long id, FeedbackSource source, int rating, String comment, String reviewerName, boolean mine,
			Instant updatedAt) {
	}

	public record GoalView(Long id, String title, String description, GoalStatus status, Instant updatedAt) {

		static GoalView of(TeacherGoal g) {
			return new GoalView(g.getId(), g.getTitle(), g.getDescription(), g.getStatus(), g.getUpdatedAt());
		}
	}

	/** What the audit trail keeps of a rating, so a revised rating leaves the earlier one on record. */
	private record FeedbackSnapshot(FeedbackSource source, int rating, String comment) {

		static FeedbackSnapshot of(TeacherFeedback f) {
			return new FeedbackSnapshot(f.getSource(), f.getRating(), f.getComment());
		}
	}

	private record GoalSnapshot(String title, String description, GoalStatus status) {

		static GoalSnapshot of(TeacherGoal g) {
			return new GoalSnapshot(g.getTitle(), g.getDescription(), g.getStatus());
		}
	}

	/** {@code acknowledgedAt} is when the person confirmed they saw their result (closed cycles with a stored result only). */
	public record Appraisal(CycleView cycle, KpiService.Scorecard scorecard, List<FeedbackView> feedback, List<GoalView> goals,
			Instant acknowledgedAt) {
	}

	public record Acknowledgement(Instant acknowledgedAt) {
	}

	private final AppraisalCycleRepository cycleRepository;
	private final TeacherFeedbackRepository feedbackRepository;
	private final TeacherGoalRepository goalRepository;
	private final TeacherAssignmentRepository assignmentRepository;
	private final PersonRepository personRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final KpiService kpiService;
	private final PerformanceOverviewService overviewService;
	private final AppraisalResultStore resultStore;
	private final ManagerRatingPolicy managerPolicy;
	private final AuditLogService auditLogService;

	public AppraisalService(AppraisalCycleRepository cycleRepository, TeacherFeedbackRepository feedbackRepository,
			TeacherGoalRepository goalRepository, TeacherAssignmentRepository assignmentRepository, PersonRepository personRepository,
			StaffProfileRepository staffProfileRepository, KpiService kpiService, PerformanceOverviewService overviewService,
			AppraisalResultStore resultStore, ManagerRatingPolicy managerPolicy, AuditLogService auditLogService) {
		this.staffProfileRepository = staffProfileRepository;
		this.overviewService = overviewService;
		this.resultStore = resultStore;
		this.managerPolicy = managerPolicy;
		this.cycleRepository = cycleRepository;
		this.feedbackRepository = feedbackRepository;
		this.goalRepository = goalRepository;
		this.assignmentRepository = assignmentRepository;
		this.personRepository = personRepository;
		this.kpiService = kpiService;
		this.auditLogService = auditLogService;
	}

	@Transactional(readOnly = true)
	public List<CycleView> cycles() {
		return cycleRepository.findAllByOrderByStartDateDescIdDesc().stream().map(CycleView::of).toList();
	}

	@Transactional
	public CycleView createCycle(String name, LocalDate startDate, LocalDate endDate) {
		if (name == null || name.isBlank()) {
			throw new InvalidRequestException("A cycle needs a name");
		}
		cycleRepository.findByStatus(AppraisalCycleStatus.OPEN).stream().findFirst().ifPresent(open -> {
			throw new InvalidRequestException("Close " + open.getName() + " before creating a new appraisal cycle");
		});
		if (cycleRepository.existsByNameIgnoreCase(name.trim())) {
			throw new InvalidRequestException("A cycle named " + name.trim() + " already exists");
		}
		AppraisalCycle saved = cycleRepository.save(new AppraisalCycle(name.trim(), startDate, endDate));
		auditLogService.record("AppraisalCycle", saved.getId(), "CREATE", null, CycleView.of(saved));
		return CycleView.of(saved);
	}

	/** Closing is final, so it waits until everyone who can be rated has a manager rating. */
	@Transactional
	public CycleView closeCycle(Long cycleId) {
		AppraisalCycle cycle = lockedCycle(cycleId);
		cycle.requireOpen();
		int blocking = overviewService.blockingClose(cycleId);
		if (blocking > 0) {
			throw new InvalidRequestException(blocking + (blocking == 1 ? " person still needs" : " people still need")
					+ " a manager rating before " + cycle.getName() + " can be closed");
		}
		CycleView before = CycleView.of(cycle);
		cycle.close();
		CycleView after = CycleView.of(cycleRepository.save(cycle));
		overviewService.freeze(cycle);
		auditLogService.record("AppraisalCycle", cycleId, "CLOSE", before, after);
		return after;
	}

	@Transactional(readOnly = true)
	public Appraisal adminAppraisal(Long cycleId, Long teacherPersonId) {
		return adminAppraisal(cycleId, teacherPersonId, null);
	}

	/** {@code viewerPersonId} is the administrator looking, so their own rating comes back flagged {@code mine}. */
	@Transactional(readOnly = true)
	public Appraisal adminAppraisal(Long cycleId, Long teacherPersonId, Long viewerPersonId) {
		kpiService.requireVisible(teacherPersonId);
		AppraisalCycle cycle = cycle(cycleId);
		List<FeedbackView> feedback = feedbackRepository.findByCycleIdAndTeacherId(cycleId, teacherPersonId).stream()
				.map(f -> view(f, true, viewerPersonId)).toList();
		return appraisal(cycle, teacherPersonId, feedback, true);
	}

	/**
	 * What a salary raise needs from an appraisal for one person: who they are, the cycle, their manager rating and whether the
	 * group's rules make them eligible. {@code eligible} is null when the cycle (closed before eligibility was recorded) has no
	 * stored answer; {@code reasons} is empty then and whenever the person is eligible. {@code raisePercent} is the group's
	 * suggested raise (null when none is set). {@code campusId} is the person's campus (null for org-wide staff).
	 */
	public record RaiseBasis(Long personId, String name, String employeeCode, String designation, Long campusId, String groupName,
			String cycleName, boolean closed, Double managerRating, Boolean eligible, List<String> reasons, BigDecimal raisePercent) {
	}

	/**
	 * Read from the frozen result when the cycle has one for the person, otherwise live (open cycles, and cycles closed before
	 * results were frozen). No campus check here: callers apply {@code KpiService.requireVisible}. Always equal to the matching
	 * row of {@link #raiseBases(Long)}.
	 */
	@Transactional(readOnly = true)
	public RaiseBasis raiseBasis(Long cycleId, Long personId) {
		cycle(cycleId);
		if (!personRepository.existsById(personId)) {
			throw new IllegalArgumentException("No person with id " + personId);
		}
		return overviewService.raiseBasis(cycleId, personId);
	}

	/** The whole cycle in one pass, for bulk raises. Not limited by campus: callers filter on {@code campusId}. */
	@Transactional(readOnly = true)
	public List<RaiseBasis> raiseBases(Long cycleId) {
		cycle(cycleId);
		return overviewService.raiseBases(cycleId);
	}

	@Transactional(readOnly = true)
	public Appraisal selfAppraisal(Long cycleId, Long teacherPersonId) {
		AppraisalCycle cycle = cycle(cycleId);
		List<FeedbackView> feedback = feedbackRepository.findByCycleIdAndTeacherId(cycleId, teacherPersonId).stream()
				.filter(f -> !cycle.isOpen() || f.getSource() == FeedbackSource.SELF)
				.map(f -> view(f, f.getSource() != FeedbackSource.PEER, teacherPersonId)).toList();
		return appraisal(cycle, teacherPersonId, feedback, false);
	}

	/** A teacher rating themself passes the same person as teacher and reviewer; anyone else needs MANAGER or PEER as the source. */
	@Transactional
	public FeedbackView giveFeedback(Long cycleId, Long teacherPersonId, Long reviewerPersonId, FeedbackSource requested, int rating,
			String comment) {
		AppraisalCycle cycle = lockedCycle(cycleId);
		cycle.requireOpen();
		boolean self = teacherPersonId.equals(reviewerPersonId);
		if (!self) {
			kpiService.requireVisible(teacherPersonId);
		}
		Person teacher = ratablePerson(teacherPersonId);
		Person reviewer = personRepository.findById(reviewerPersonId).orElseThrow(() -> new IllegalArgumentException("No reviewer"));
		FeedbackSource source;
		if (self) {
			source = FeedbackSource.SELF;
		} else if (requested == FeedbackSource.MANAGER || requested == FeedbackSource.PEER) {
			source = requested;
		} else {
			throw new InvalidRequestException("Rate another teacher as MANAGER or PEER");
		}
		if (source == FeedbackSource.MANAGER && !managerPolicy.mayRate(teacherPersonId, reviewerPersonId)) {
			throw new AuthorizationDeniedException(ManagerRatingPolicy.DENIED_MESSAGE);
		}
		TeacherFeedback existing = feedbackRepository.findByCycleIdAndTeacherIdAndReviewerId(cycleId, teacherPersonId, reviewerPersonId)
				.orElse(null);
		FeedbackSnapshot before = existing == null ? null : FeedbackSnapshot.of(existing);
		TeacherFeedback feedback;
		if (existing == null) {
			feedback = new TeacherFeedback(cycle, teacher, reviewer, source, rating, comment);
		} else {
			existing.revise(source, rating, comment);
			feedback = existing;
		}
		TeacherFeedback saved = feedbackRepository.save(feedback);
		auditLogService.record("TeacherFeedback", saved.getId(), before == null ? "CREATE" : "REVISE", before, FeedbackSnapshot.of(saved));
		return view(saved, true, reviewerPersonId);
	}

	@Transactional
	public GoalView addGoal(Long cycleId, Long teacherPersonId, String title, String description) {
		AppraisalCycle cycle = lockedCycle(cycleId);
		cycle.requireOpen();
		kpiService.requireVisible(teacherPersonId);
		TeacherGoal saved = goalRepository.save(new TeacherGoal(cycle, ratablePerson(teacherPersonId), title, description));
		auditLogService.record("TeacherGoal", saved.getId(), "CREATE", null, GoalSnapshot.of(saved));
		return GoalView.of(saved);
	}

	@Transactional
	public GoalView updateGoal(Long goalId, String title, String description, GoalStatus status) {
		// Loading the goal also loads its cycle, so the lock comes first: otherwise a close that just finished would not be seen.
		AppraisalCycle cycle = lockedCycle(goalRepository.findCycleIdById(goalId)
				.orElseThrow(() -> new IllegalArgumentException("No goal with id " + goalId)));
		TeacherGoal goal = goalRepository.findById(goalId).orElseThrow(() -> new IllegalArgumentException("No goal with id " + goalId));
		kpiService.requireVisible(goal.getTeacher().getId());
		GoalSnapshot before = GoalSnapshot.of(goal);
		if (cycle.isOpen()) {
			goal.edit(title, description);
		} else if (!sameText(title, goal.getTitle()) || !sameText(description, goal.getDescription())) {
			throw new InvalidRequestException("The cycle " + cycle.getName() + " is closed: only a goal's outcome can change now");
		}
		if (status != null) {
			goal.markAs(status);
		}
		TeacherGoal saved = goalRepository.save(goal);
		auditLogService.record("TeacherGoal", saved.getId(), "UPDATE", before, GoalSnapshot.of(saved));
		return GoalView.of(saved);
	}

	/** The person confirms they have seen their closed-cycle result. Repeating it keeps the first time. */
	@Transactional
	public Acknowledgement acknowledge(Long cycleId, Long personId) {
		AppraisalCycle cycle = cycle(cycleId);
		if (cycle.isOpen()) {
			throw new InvalidRequestException("The cycle " + cycle.getName() + " is still open, so there is no result to acknowledge yet");
		}
		AppraisalResult result = resultStore.forPerson(cycleId, personId)
				.orElseThrow(() -> new InvalidRequestException("There is no stored result for you in " + cycle.getName()));
		if (result.acknowledge(Instant.now())) {
			resultStore.saveAll(List.of(result));
			auditLogService.record("AppraisalResult", result.getId(), "ACKNOWLEDGE", null, new Acknowledgement(result.getAcknowledgedAt()));
		}
		return new Acknowledgement(result.getAcknowledgedAt());
	}

	private Appraisal appraisal(AppraisalCycle cycle, Long personId, List<FeedbackView> feedback, boolean admin) {
		AppraisalResult stored = cycle.isOpen() ? null : resultStore.forPerson(cycle.getId(), personId).orElse(null);
		KpiService.Scorecard scorecard;
		if (stored != null) {
			Person person = personRepository.findById(personId).orElseThrow(() -> new IllegalArgumentException("No person with id " + personId));
			scorecard = resultStore.scorecard(stored, person, cycle);
		} else {
			scorecard = admin ? kpiService.scorecardFor(personId, cycle.getStartDate(), cycle.getEndDate())
					: kpiService.selfScorecard(personId, cycle.getStartDate(), cycle.getEndDate());
		}
		return new Appraisal(CycleView.of(cycle), scorecard, feedback,
				goalRepository.findByCycleIdAndTeacherIdOrderByIdAsc(cycle.getId(), personId).stream().map(GoalView::of).toList(),
				stored == null ? null : stored.getAcknowledgedAt());
	}

	private static boolean sameText(String requested, String stored) {
		String a = requested == null || requested.isBlank() ? null : requested.trim();
		String b = stored == null || stored.isBlank() ? null : stored.trim();
		return java.util.Objects.equals(a, b);
	}

	private static FeedbackView view(TeacherFeedback f, boolean named, Long viewerPersonId) {
		String name = named ? (f.getReviewer().getFirstName() + " " + f.getReviewer().getLastName()).trim() : null;
		boolean mine = viewerPersonId != null && viewerPersonId.equals(f.getReviewer().getId());
		return new FeedbackView(f.getId(), f.getSource(), f.getRating(), f.getComment(), name, mine, f.getUpdatedAt());
	}

	private AppraisalCycle cycle(Long id) {
		return cycleRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No appraisal cycle with id " + id));
	}

	/** Same lock as the close step, so a rating or goal cannot land while a cycle's results are being frozen. */
	private AppraisalCycle lockedCycle(Long id) {
		return cycleRepository.findWithLockById(id).orElseThrow(() -> new IllegalArgumentException("No appraisal cycle with id " + id));
	}

	/** Anyone on the roster rule: an active or on-leave staff profile, or an active class assignment. */
	private Person ratablePerson(Long personId) {
		boolean teaches = assignmentRepository.findByTeacherPersonId(personId).stream().anyMatch(a -> a.getStatus() == TeacherAssignmentStatus.ACTIVE);
		boolean staff = staffProfileRepository.findByPersonId(personId)
				.filter(p -> p.getStatus() == StaffProfileStatus.ACTIVE || p.getStatus() == StaffProfileStatus.ON_LEAVE).isPresent();
		if (!teaches && !staff) {
			throw new InvalidRequestException("That person is not active staff");
		}
		return personRepository.findById(personId).orElseThrow(() -> new IllegalArgumentException("No person with id " + personId));
	}
}
