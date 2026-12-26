package com.operion.student;

import java.util.ArrayList;
import java.util.List;

import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps one waitlist queue per (desired grade, target academic year). The stage move itself stays in
 * {@link ApplicantService#transition}; it calls {@link #onEnter} / {@link #onLeave} so positions follow the state.
 */
@Service
public class ApplicantWaitlistService {

	private final ApplicantRepository applicantRepository;
	private final AcademicYearRepository academicYearRepository;
	private final SectionRepository sectionRepository;
	private final StudentEnrollmentRepository enrollmentRepository;
	private final AuditLogService auditLogService;

	public ApplicantWaitlistService(ApplicantRepository applicantRepository,
			AcademicYearRepository academicYearRepository, SectionRepository sectionRepository,
			StudentEnrollmentRepository enrollmentRepository, AuditLogService auditLogService) {
		this.applicantRepository = applicantRepository;
		this.academicYearRepository = academicYearRepository;
		this.sectionRepository = sectionRepository;
		this.enrollmentRepository = enrollmentRepository;
		this.auditLogService = auditLogService;
	}

	/** Seats for information only: capacity is null when no section of the grade+year has one. */
	public record Seats(Integer capacity, long enrolled, Integer available) {
	}

	public record Waitlist(Long gradeLevelId, Long academicYearId, Seats seats, List<Applicant> entries) {
	}

	/** Called by the transition once the applicant's status is already WAITLISTED: puts them at the queue's end. */
	@Transactional
	public void onEnter(Applicant applicant) {
		// Pin the year now so a later rollover of the "current" year cannot silently move this queue.
		if (applicant.getTargetAcademicYearId() == null) {
			long current = currentYearId();
			if (current != 0) {
				applicant.assignTargetAcademicYear(current);
			}
		}
		List<Applicant> queue = lockedQueue(applicant);
		int max = 0;
		for (Applicant other : queue) {
			if (!other.getId().equals(applicant.getId()) && other.getWaitlistPosition() != null) {
				max = Math.max(max, other.getWaitlistPosition());
			}
		}
		applicant.assignWaitlistPosition(max + 1);
	}

	/** Called by the transition once the applicant's status has left WAITLISTED: clears the gap. */
	@Transactional
	public void onLeave(Applicant applicant) {
		applicant.assignWaitlistPosition(null);
		List<Applicant> queue = lockedQueue(applicant);
		renumber(queue.stream().filter(a -> !a.getId().equals(applicant.getId())).toList());
	}

	@Transactional
	public Applicant reorder(Long applicantId, int newPosition) {
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (applicant.getStatus() != ApplicantStatus.WAITLISTED) {
			throw new IllegalStateException("Only a waitlisted applicant has a waitlist position");
		}
		List<Applicant> queue = new ArrayList<>(lockedQueue(applicant));
		if (newPosition < 1 || newPosition > queue.size()) {
			throw new InvalidRequestException("Position must be between 1 and " + queue.size());
		}
		Integer before = applicant.getWaitlistPosition();
		queue.removeIf(a -> a.getId().equals(applicant.getId()));
		queue.add(newPosition - 1, applicant);
		renumber(queue);
		auditLogService.record("Applicant", applicant.getId(), "APPLICANT_WAITLIST_REORDERED", before, newPosition);
		return applicant;
	}

	@Transactional(readOnly = true)
	public Waitlist list(Long gradeLevelId, Long academicYearId) {
		long yearId = academicYearId != null ? academicYearId : currentYearId();
		List<Applicant> entries = applicantRepository.findWaitlist(gradeLevelId, yearId, currentYearId());
		return new Waitlist(gradeLevelId, yearId == 0 ? null : yearId, seats(gradeLevelId, yearId), entries);
	}

	private Seats seats(long gradeLevelId, long yearId) {
		if (gradeLevelId == 0 || yearId == 0) {
			return new Seats(null, 0, null);
		}
		List<Section> sections = sectionRepository
				.findBySchoolClassGradeLevelIdAndSchoolClassAcademicYearId(gradeLevelId, yearId);
		Integer capacity = null;
		for (Section section : sections) {
			if (section.getCapacity() != null) {
				capacity = (capacity == null ? 0 : capacity) + section.getCapacity();
			}
		}
		long enrolled = 0;
		if (!sections.isEmpty()) {
			for (Object[] row : enrollmentRepository
					.countCurrentBySectionIds(sections.stream().map(Section::getId).toList())) {
				enrolled += ((Number) row[1]).longValue();
			}
		}
		return new Seats(capacity, enrolled, capacity == null ? null : (int) Math.max(0, capacity - enrolled));
	}

	private List<Applicant> lockedQueue(Applicant applicant) {
		long gradeId = applicant.getDesiredGrade() == null ? 0L : applicant.getDesiredGrade().getId();
		long currentYear = currentYearId();
		long yearId = applicant.getTargetAcademicYearId() != null ? applicant.getTargetAcademicYearId() : currentYear;
		return applicantRepository.findWaitlistForUpdate(gradeId, yearId, currentYear);
	}

	private void renumber(List<Applicant> queue) {
		int position = 1;
		for (Applicant a : queue) {
			if (a.getWaitlistPosition() == null || a.getWaitlistPosition() != position) {
				a.assignWaitlistPosition(position);
				applicantRepository.save(a);
			}
			position++;
		}
	}

	/** 0 when no academic year is current. */
	private long currentYearId() {
		return academicYearRepository.findByCurrentTrue().map(AcademicYear::getId).orElse(0L);
	}
}
