package com.operion.student;

import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Records dated suspension / long-leave periods against an ACTIVE student. Never touches
 * the student's status or enrollment, so billing, exports, promotion and exit are unchanged.
 */
@Service
public class StudentSuspensionService {

	private final StudentSuspensionRepository repository;
	private final StudentEnrollmentRepository enrollmentRepository;
	private final AuditLogService auditLogService;

	public StudentSuspensionService(StudentSuspensionRepository repository,
			StudentEnrollmentRepository enrollmentRepository, AuditLogService auditLogService) {
		this.repository = repository;
		this.enrollmentRepository = enrollmentRepository;
		this.auditLogService = auditLogService;
	}

	@Transactional
	public StudentSuspension record(Student student, StudentSuspensionKind kind, LocalDate fromDate, LocalDate toDate,
			String reason, Long approvedBy) {
		if (kind == null || fromDate == null) {
			throw new InvalidRequestException("Kind and start date are required");
		}
		if (reason == null || reason.isBlank()) {
			throw new InvalidRequestException("A reason is required");
		}
		if (reason.length() > 500) {
			throw new InvalidRequestException("Reason must be at most 500 characters");
		}
		if (kind == StudentSuspensionKind.SUSPENSION && toDate == null) {
			throw new InvalidRequestException("A suspension needs an end date");
		}
		if (toDate != null && toDate.isBefore(fromDate)) {
			throw new InvalidRequestException("End date cannot be before the start date");
		}
		if (student.getStatus() != StudentStatus.ACTIVE
				|| enrollmentRepository.findByStudentIdAndCurrentTrue(student.getId()).isEmpty()) {
			throw new IllegalStateException("Only an active, currently enrolled student can be suspended or put on leave");
		}
		for (StudentSuspension existing : repository.findByStudentIdOrderByFromDateDesc(student.getId())) {
			if (overlaps(existing, fromDate, toDate)) {
				throw new IllegalStateException("Overlaps an existing " + existing.getKind() + " from "
						+ existing.getFromDate() + (existing.effectiveEnd() == null ? " (open-ended)" : " to " + existing.effectiveEnd()));
			}
		}
		StudentSuspension saved = repository.save(new StudentSuspension(student, kind, fromDate, toDate, reason.trim(), approvedBy));
		auditLogService.record("StudentSuspension", saved.getId(), "RECORDED", null,
				kind + " " + fromDate + (toDate == null ? "" : " to " + toDate));
		return saved;
	}

	@Transactional
	public StudentSuspension end(StudentSuspension suspension, LocalDate endedOn) {
		if (endedOn == null) {
			throw new InvalidRequestException("End date is required");
		}
		suspension.end(endedOn);
		StudentSuspension saved = repository.save(suspension);
		auditLogService.record("StudentSuspension", saved.getId(), "ENDED", null, endedOn.toString());
		return saved;
	}

	public List<StudentSuspension> history(Long studentId) {
		return repository.findByStudentIdOrderByFromDateDesc(studentId);
	}

	public Optional<StudentSuspension> activeOn(Long studentId, LocalDate date) {
		return repository.findByStudentIdOrderByFromDateDesc(studentId).stream()
				.filter(s -> s.coversDate(date)).findFirst();
	}

	/** studentId to the record covering the date, for the students that have one. */
	public Map<Long, StudentSuspension> activeOn(Collection<Long> studentIds, LocalDate date) {
		Map<Long, StudentSuspension> result = new HashMap<>();
		if (studentIds.isEmpty()) {
			return result;
		}
		for (StudentSuspension s : repository.findByStudentIdInAndFromDateLessThanEqual(studentIds, date)) {
			if (s.coversDate(date)) {
				result.put(s.getStudent().getId(), s);
			}
		}
		return result;
	}

	private static boolean overlaps(StudentSuspension existing, LocalDate from, LocalDate to) {
		LocalDate existingEnd = existing.effectiveEnd();
		boolean startsBeforeExistingEnds = existingEnd == null || !from.isAfter(existingEnd);
		boolean endsAfterExistingStarts = to == null || !to.isBefore(existing.getFromDate());
		return startsBeforeExistingEnds && endsAfterExistingStarts;
	}
}
