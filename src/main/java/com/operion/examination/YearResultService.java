package com.operion.examination;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.academic.GradeLevelRepository;
import com.operion.academic.GradeLevelStatus;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentEnrollmentStatus;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Year-level result per section: compute from published FINAL report cards, override with a reason, finalise (which
 * locks marks entry and publishing for the section, see {@link ResultLockGuard}) and unfinalise with a reason.
 */
@Service
public class YearResultService {

	private final YearResultRepository yearResultRepository;
	private final SectionResultLockRepository lockRepository;
	private final ReportCardRepository reportCardRepository;
	private final StudentEnrollmentRepository studentEnrollmentRepository;
	private final SectionRepository sectionRepository;
	private final GradeLevelRepository gradeLevelRepository;
	private final AuditLogService auditLogService;

	public YearResultService(YearResultRepository yearResultRepository, SectionResultLockRepository lockRepository,
			ReportCardRepository reportCardRepository, StudentEnrollmentRepository studentEnrollmentRepository,
			SectionRepository sectionRepository, GradeLevelRepository gradeLevelRepository, AuditLogService auditLogService) {
		this.yearResultRepository = yearResultRepository;
		this.lockRepository = lockRepository;
		this.reportCardRepository = reportCardRepository;
		this.studentEnrollmentRepository = studentEnrollmentRepository;
		this.sectionRepository = sectionRepository;
		this.gradeLevelRepository = gradeLevelRepository;
		this.auditLogService = auditLogService;
	}

	public record SectionResults(List<YearResult> results, Optional<SectionResultLock> lock) {
	}

	@Transactional(readOnly = true)
	public SectionResults get(Long sectionId, Long academicYearId) {
		requireSection(sectionId);
		return new SectionResults(yearResultRepository.findBySectionIdAndAcademicYearId(sectionId, academicYearId),
				lockRepository.findBySectionIdAndAcademicYearId(sectionId, academicYearId));
	}

	public boolean isLocked(Long sectionId, Long academicYearId) {
		return lockRepository.existsBySectionIdAndAcademicYearIdAndStatus(sectionId, academicYearId, SectionResultLockStatus.FINALISED);
	}

	/**
	 * Derives an outcome per enrolment of the section in the year from its latest PUBLISHED FINAL report card: passed is
	 * PROMOTED (COMPLETED when the section's grade is the last active one), failed is DETAINED, no card is NEEDS_REVIEW.
	 * Upserts the rows and keeps any override.
	 */
	@Transactional
	public SectionResults compute(Long sectionId, Long academicYearId) {
		Section section = requireSection(sectionId);
		requireNotFinalised(section, academicYearId);
		boolean lastGrade = gradeLevelRepository.findFirstByStatusAndSequenceOrderGreaterThanOrderBySequenceOrderAsc(
				GradeLevelStatus.ACTIVE, section.getSchoolClass().getGradeLevel().getSequenceOrder()).isEmpty();

		Map<Long, Boolean> finalResults = new HashMap<>();
		for (Object[] row : reportCardRepository.findPublishedFinalResultsForYear(academicYearId)) {
			finalResults.put((Long) row[0], (Boolean) row[1]);
		}
		Map<Long, YearResult> existing = new HashMap<>();
		yearResultRepository.findBySectionIdAndAcademicYearId(sectionId, academicYearId).forEach(r -> existing.put(r.getEnrollmentId(), r));

		List<YearResult> saved = new ArrayList<>();
		List<StudentEnrollment> counted = countedEnrollments(sectionId, academicYearId);
		Set<Long> countedIds = counted.stream().map(StudentEnrollment::getId).collect(Collectors.toSet());
		// Students who left the section (withdrawn, transferred, moved) no longer have a result here.
		List<YearResult> stale = existing.values().stream().filter(r -> !countedIds.contains(r.getEnrollmentId())).toList();
		yearResultRepository.deleteAll(stale);
		for (StudentEnrollment enrollment : counted) {
			Boolean passed = finalResults.get(enrollment.getId());
			YearResultOutcome outcome = passed == null ? YearResultOutcome.NEEDS_REVIEW
					: !passed ? YearResultOutcome.DETAINED : lastGrade ? YearResultOutcome.COMPLETED : YearResultOutcome.PROMOTED;
			YearResult row = existing.get(enrollment.getId());
			if (row == null) {
				row = new YearResult(academicYearId, sectionId, enrollment.getId(), enrollment.getStudent().getId(), outcome);
			} else {
				row.recompute(sectionId, outcome);
			}
			saved.add(yearResultRepository.save(row));
		}
		auditLogService.record("SectionYearResults", sectionId, "COMPUTED", null, saved.size());
		return new SectionResults(saved, lockRepository.findBySectionIdAndAcademicYearId(sectionId, academicYearId));
	}

	@Transactional
	public YearResult override(Long resultId, YearResultOutcome outcome, String reason) {
		if (outcome == null || outcome == YearResultOutcome.NEEDS_REVIEW) {
			throw new InvalidRequestException("An override must be PROMOTED, DETAINED or COMPLETED");
		}
		requireReason(reason, "overriding a result");
		YearResult row = yearResultRepository.findById(resultId)
				.orElseThrow(() -> new IllegalArgumentException("No year result with id " + resultId));
		requireNotFinalised(requireSection(row.getSectionId()), row.getAcademicYearId());
		YearResultOutcome before = row.getEffectiveOutcome();
		row.override(outcome, reason.trim(), TenantContext.getActorId());
		YearResult saved = yearResultRepository.save(row);
		auditLogService.record("YearResult", saved.getId(), "OVERRIDDEN", before, outcome);
		return saved;
	}

	@Transactional
	public SectionResultLock finalise(Long sectionId, Long academicYearId) {
		Section section = requireSection(sectionId);
		requireNotFinalised(section, academicYearId);
		List<YearResult> rows = yearResultRepository.findBySectionIdAndAcademicYearId(sectionId, academicYearId);
		if (rows.isEmpty()) {
			throw new InvalidRequestException("There are no results to finalise for " + ResultLockGuard.label(section) + " - compute them first");
		}
		requireInSyncWithEnrolments(section, sectionId, academicYearId, rows);
		long unresolved = rows.stream().filter(r -> r.getEffectiveOutcome() == YearResultOutcome.NEEDS_REVIEW).count();
		if (unresolved > 0) {
			throw new InvalidRequestException(unresolved + " student(s) in " + ResultLockGuard.label(section)
					+ " have no final result yet - publish their report card or set an outcome before finalising");
		}
		// Lock the row (when it exists) so concurrent finalise calls serialise; the loser then sees FINALISED.
		SectionResultLock lock = lockRepository.findForUpdate(sectionId, academicYearId)
				.orElseGet(() -> new SectionResultLock(academicYearId, sectionId));
		if (lock.isFinalised()) {
			throw new ResultsFinalisedException(ResultLockGuard.label(section));
		}
		lock.finalise(TenantContext.getActorId());
		SectionResultLock saved;
		try {
			saved = lockRepository.saveAndFlush(lock);
		} catch (DataIntegrityViolationException | PessimisticLockingFailureException e) {
			// Two first-time finalise calls raced on the unique (section, year) key, or deadlocked on its gap lock.
			throw new IllegalStateException("Results for " + ResultLockGuard.label(section) + " were already finalised");
		}
		auditLogService.record("SectionResultLock", saved.getId(), "FINALISED", null, rows.size());
		return saved;
	}

	/** Enrolments of the section in the year that need a result (not transferred or withdrawn). */
	private List<StudentEnrollment> countedEnrollments(Long sectionId, Long academicYearId) {
		return yearResultRepository.findEnrollmentsForSectionAndYear(sectionId, academicYearId).stream()
				.filter(YearResultService::countsForResults).toList();
	}

	/** Refuses to lock a stale set: late joiners have no row, withdrawn/moved students still have one. */
	private void requireInSyncWithEnrolments(Section section, Long sectionId, Long academicYearId, List<YearResult> rows) {
		Map<Long, StudentEnrollment> current = new HashMap<>();
		countedEnrollments(sectionId, academicYearId).forEach(e -> current.put(e.getId(), e));
		Set<Long> rowIds = rows.stream().map(YearResult::getEnrollmentId).collect(Collectors.toSet());
		List<Long> missing = current.values().stream().filter(e -> !rowIds.contains(e.getId())).map(e -> e.getStudent().getId()).sorted().toList();
		List<Long> stale = rows.stream().filter(r -> !current.containsKey(r.getEnrollmentId())).map(YearResult::getStudentId).sorted().toList();
		if (!missing.isEmpty() || !stale.isEmpty()) {
			throw new IllegalStateException("The enrolments of " + ResultLockGuard.label(section) + " changed since the results were computed"
					+ (missing.isEmpty() ? "" : " - no result yet for student ids " + missing)
					+ (stale.isEmpty() ? "" : " - result still held for student ids no longer enrolled " + stale)
					+ "; compute the results again before finalising");
		}
	}

	@Transactional
	public SectionResultLock unfinalise(Long sectionId, Long academicYearId, String reason) {
		requireReason(reason, "reopening results");
		SectionResultLock lock = lockRepository.findBySectionIdAndAcademicYearId(sectionId, academicYearId)
				.filter(SectionResultLock::isFinalised)
				.orElseThrow(() -> new IllegalStateException("The results for this section are not finalised"));
		lock.reopen(TenantContext.getActorId(), reason.trim());
		SectionResultLock saved = lockRepository.save(lock);
		auditLogService.record("SectionResultLock", saved.getId(), "REOPENED", SectionResultLockStatus.FINALISED, reason.trim());
		return saved;
	}

	/** Transferred or withdrawn students have no year result to decide. */
	private static boolean countsForResults(StudentEnrollment enrollment) {
		return enrollment.getEnrollmentStatus() != StudentEnrollmentStatus.TRANSFERRED
				&& enrollment.getEnrollmentStatus() != StudentEnrollmentStatus.WITHDRAWN;
	}

	private Section requireSection(Long sectionId) {
		return sectionRepository.findById(sectionId).orElseThrow(() -> new IllegalArgumentException("No section with id " + sectionId));
	}

	private void requireNotFinalised(Section section, Long academicYearId) {
		if (isLocked(section.getId(), academicYearId)) {
			throw new ResultsFinalisedException(ResultLockGuard.label(section));
		}
	}

	private static void requireReason(String reason, String action) {
		if (reason == null || reason.isBlank()) {
			throw new InvalidRequestException("A reason is required for " + action);
		}
	}
}
