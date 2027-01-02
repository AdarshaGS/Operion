package com.operion.learning;

import com.operion.academic.ClassSubjectStatus;
import com.operion.academic.ClassSubjectRepository;
import com.operion.common.InvalidRequestException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.student.AdmissionFeeGate;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentRepository;
import com.operion.academic.AcademicStructureYearGuard;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Homework (#226). Every method takes the resolved {@link LearningActor}, so an admin and a
 * teacher share one code path and the section/subject scope check is never skipped.
 */
@Service
@Transactional
public class HomeworkService {

	/** Class-level rollup: how many of the section's currently enrolled students have submitted. */
	public record HomeworkView(Homework homework, int enrolled, int submitted, int reviewed, int done, int lateDone,
			int notDone) {
	}

	/**
	 * One row of the per-homework tracking sheet; submission is null for a student who hasn't submitted. feeBlocked means
	 * the admission fee rule refuses any check for this student.
	 */
	public record TrackingRow(StudentEnrollment enrollment, HomeworkSubmission submission, HomeworkCheck check,
			boolean feeBlocked) {
	}

	/** One teacher-recorded check; a null result clears the student's existing check. */
	public record CheckInput(Long studentId, HomeworkCheckResult result, String note) {
	}

	static final int MAX_CHECKS = 200;
	static final int MAX_SECTIONS = 50;
	static final int MAX_NOTE = 200;
	static final int MAX_TITLE = 250;
	static final int MAX_DESCRIPTION = 4000;

	private final HomeworkRepository homeworkRepository;
	private final HomeworkSubmissionRepository submissionRepository;
	private final SectionRepository sectionRepository;
	private final SubjectRepository subjectRepository;
	private final PersonRepository personRepository;
	private final StudentRepository studentRepository;
	private final StudentEnrollmentRepository enrollmentRepository;
	private final ClassSubjectRepository classSubjectRepository;
	private final AdmissionFeeGate admissionFeeGate;
	private final HomeworkCheckRepository checkRepository;

	public HomeworkService(HomeworkRepository homeworkRepository, HomeworkSubmissionRepository submissionRepository,
			SectionRepository sectionRepository, SubjectRepository subjectRepository, PersonRepository personRepository,
			StudentRepository studentRepository, StudentEnrollmentRepository enrollmentRepository,
			ClassSubjectRepository classSubjectRepository, AdmissionFeeGate admissionFeeGate,
			HomeworkCheckRepository checkRepository) {
		this.checkRepository = checkRepository;
		this.admissionFeeGate = admissionFeeGate;
		this.classSubjectRepository = classSubjectRepository;
		this.homeworkRepository = homeworkRepository;
		this.submissionRepository = submissionRepository;
		this.sectionRepository = sectionRepository;
		this.subjectRepository = subjectRepository;
		this.personRepository = personRepository;
		this.studentRepository = studentRepository;
		this.enrollmentRepository = enrollmentRepository;
	}

	public Homework assign(LearningActor actor, Long sectionId, Long subjectId, String title, String description,
			LocalDate dueDate, String attachmentRef) {
		validateContent(title, description, dueDate);
		if (sectionId == null || subjectId == null) {
			throw new InvalidRequestException("A section and a subject are required");
		}
		actor.requireWrite(sectionId, subjectId);
		Section section = sectionRepository.findById(sectionId)
				.orElseThrow(() -> new IllegalArgumentException("Section not found: " + sectionId));
		Subject subject = subjectRepository.findById(subjectId)
				.orElseThrow(() -> new IllegalArgumentException("Subject not found: " + subjectId));
		AcademicStructureYearGuard.requireOpen(section, "assigning homework");
		boolean onClass = classSubjectRepository.findBySchoolClassId(section.getSchoolClass().getId()).stream()
				.anyMatch(cs -> cs.getStatus() == ClassSubjectStatus.ACTIVE && cs.getSubject().getId().equals(subjectId));
		if (!onClass) {
			throw new InvalidRequestException("The class does not take " + subject.getName());
		}
		Person assignedBy = personRepository.findById(actor.personId()).orElseThrow();
		return homeworkRepository.save(new Homework(section, subject, title.trim(), blankToNull(description), dueDate,
				blankToNull(attachmentRef), assignedBy));
	}

	/** One homework per section, all or nothing (the whole call is one transaction and any failure rolls it back). */
	public List<Homework> assignToSections(LearningActor actor, List<Long> sectionIds, Long subjectId, String title,
			String description, LocalDate dueDate, String attachmentRef) {
		if (sectionIds == null || sectionIds.isEmpty()) {
			throw new InvalidRequestException("Choose at least one section");
		}
		if (sectionIds.stream().anyMatch(java.util.Objects::isNull)) {
			throw new InvalidRequestException("A section is required");
		}
		List<Long> distinct = sectionIds.stream().distinct().toList();
		if (distinct.size() > MAX_SECTIONS) {
			throw new InvalidRequestException("Choose at most " + MAX_SECTIONS + " sections at a time");
		}
		return distinct.stream().map(id -> assign(actor, id, subjectId, title, description, dueDate, attachmentRef)).toList();
	}

	public Homework update(LearningActor actor, Long homeworkId, String title, String description, LocalDate dueDate,
			String attachmentRef) {
		validateContent(title, description, dueDate);
		Homework homework = requireWritable(actor, homeworkId);
		requireActive(homework);
		homework.edit(title.trim(), blankToNull(description), dueDate, blankToNull(attachmentRef));
		return homework;
	}

	/**
	 * Upserts the teacher's checks for one homework and returns the refreshed tracking rows. All or nothing: any invalid
	 * entry (including a student not currently in the homework's section) rejects the whole request.
	 */
	public List<TrackingRow> saveChecks(LearningActor actor, Long homeworkId, List<CheckInput> checks) {
		Homework homework = requireWritable(actor, homeworkId);
		requireActive(homework);
		if (checks == null) {
			throw new InvalidRequestException("Checks are required");
		}
		if (checks.size() > MAX_CHECKS) {
			throw new InvalidRequestException("Record at most " + MAX_CHECKS + " students at a time");
		}
		Map<Long, StudentEnrollment> enrolled = enrollmentRepository.findBySectionIdAndCurrentTrue(homework.getSection().getId())
				.stream().collect(Collectors.toMap(e -> e.getStudent().getId(), Function.identity()));
		java.util.Set<Long> seen = new java.util.HashSet<>();
		java.util.List<String> notes = new java.util.ArrayList<>();
		for (CheckInput check : checks) {
			if (check == null || check.studentId() == null) {
				throw new InvalidRequestException("A student is required for every check");
			}
			if (!seen.add(check.studentId())) {
				throw new InvalidRequestException("A student appears more than once");
			}
			if (!enrolled.containsKey(check.studentId())) {
				throw new InvalidRequestException("Every student must be enrolled in this homework's section");
			}
			String note = blankToNull(check.note());
			if (note != null && note.length() > MAX_NOTE) {
				throw new InvalidRequestException("A note must be " + MAX_NOTE + " characters or fewer");
			}
			notes.add(note);
		}
		admissionFeeGate.requireAllowed(checks.stream().map(c -> enrolled.get(c.studentId())).toList(), "record homework");
		Map<Long, HomeworkCheck> existing = checkRepository.findByHomeworkId(homeworkId).stream()
				.collect(Collectors.toMap(c -> c.getStudent().getId(), Function.identity()));
		Person by = personRepository.findById(actor.personId()).orElseThrow();
		Instant now = Instant.now();
		List<HomeworkCheck> toDelete = new java.util.ArrayList<>();
		List<HomeworkCheck> toSave = new java.util.ArrayList<>();
		for (int i = 0; i < checks.size(); i++) {
			CheckInput input = checks.get(i);
			HomeworkCheck current = existing.get(input.studentId());
			if (input.result() == null) {
				if (current != null) {
					toDelete.add(current);
				}
			} else if (current != null) {
				current.record(input.result(), notes.get(i), by, now);
			} else {
				toSave.add(new HomeworkCheck(homework, enrolled.get(input.studentId()).getStudent(), input.result(),
						notes.get(i), by, now));
			}
		}
		checkRepository.deleteAll(toDelete);
		checkRepository.saveAll(toSave);
		return tracking(actor, homeworkId);
	}

	/** The create response reports the same rollup the list does, so a new row and a refreshed one agree. */
	@Transactional(readOnly = true)
	public HomeworkView viewOf(Homework homework) {
		return rollup(List.of(homework)).get(0);
	}

	@Transactional(readOnly = true)
	public List<HomeworkView> viewsOf(List<Homework> homework) {
		return rollup(homework);
	}

	public Homework cancel(LearningActor actor, Long homeworkId) {
		Homework homework = requireWritable(actor, homeworkId);
		homework.cancel();
		return homework;
	}

	/** Newest due date first; a teacher sees only their own sections, an admin/viewer sees every section. */
	@Transactional(readOnly = true)
	public List<HomeworkView> list(LearningActor actor, Long sectionId) {
		List<Homework> homework;
		if (sectionId != null) {
			actor.requireReadSection(sectionId);
			homework = homeworkRepository.findBySectionIdOrderByDueDateDescIdDesc(sectionId);
		} else if (actor.seesAllSections()) {
			homework = homeworkRepository.findAllByOrderByDueDateDescIdDesc().stream()
					.filter(h -> actor.allowsSection(h.getSection().getId())).toList();
		} else {
			homework = homeworkRepository.findBySectionIdInOrderByDueDateDescIdDesc(actor.teachingSectionIds());
		}
		return rollup(homework);
	}

	@Transactional(readOnly = true)
	public List<TrackingRow> tracking(LearningActor actor, Long homeworkId) {
		Homework homework = homeworkRepository.findById(homeworkId)
				.orElseThrow(() -> new IllegalArgumentException("Homework not found: " + homeworkId));
		actor.requireReadSection(homework.getSection().getId());
		Map<Long, HomeworkSubmission> byStudent = submissionRepository.findByHomeworkId(homeworkId).stream()
				.collect(Collectors.toMap(s -> s.getStudent().getId(), Function.identity()));
		Map<Long, HomeworkCheck> checks = checkRepository.findByHomeworkId(homeworkId).stream()
				.collect(Collectors.toMap(c -> c.getStudent().getId(), Function.identity()));
		List<StudentEnrollment> enrollments = enrollmentRepository.findBySectionIdAndCurrentTrue(homework.getSection().getId());
		// Only someone who can mark needs to know whose admission fee is unpaid.
		List<Long> feeBlocked = actor.canWrite(homework.getSection().getId(), homework.getSubject().getId())
				? admissionFeeGate.blockedEnrollmentIds(enrollments) : List.of();
		return enrollments.stream()
				.sorted(Comparator.comparing(e -> e.getRollNumber() == null ? Integer.MAX_VALUE : e.getRollNumber()))
				.map(e -> new TrackingRow(e, byStudent.get(e.getStudent().getId()), checks.get(e.getStudent().getId()),
						feeBlocked.contains(e.getId())))
				.toList();
	}

	public HomeworkSubmission review(LearningActor actor, Long submissionId, String feedback) {
		HomeworkSubmission submission = submissionRepository.findById(submissionId)
				.orElseThrow(() -> new IllegalArgumentException("Submission not found: " + submissionId));
		Homework homework = submission.getHomework();
		actor.requireWrite(homework.getSection().getId(), homework.getSubject().getId());
		AcademicStructureYearGuard.requireOpen(homework.getSection(), "reviewing homework");
		// Teacher-side only: the child's own submitForChild is deliberately not gated. A student no longer
		// enrolled has no current enrollment and so no admission-fee standing to check.
		enrollmentRepository.findByStudentIdAndCurrentTrue(submission.getStudent().getId())
				.ifPresent(enrollment -> admissionFeeGate.requireAllowed(enrollment, "review homework"));
		submission.review(blankToNull(feedback), Instant.now());
		return submission;
	}

	// --- guardian side (on behalf of a linked child) ---

	/** Active homework for the child's current section, newest due date first. */
	@Transactional(readOnly = true)
	public List<Homework> forChild(StudentEnrollment enrollment) {
		return homeworkRepository.findBySectionIdOrderByDueDateDescIdDesc(enrollment.getSection().getId()).stream()
				.filter(h -> h.getStatus() == HomeworkStatus.ACTIVE)
				.toList();
	}

	@Transactional(readOnly = true)
	public Map<Long, HomeworkSubmission> submissionsOfChild(Long studentId) {
		return submissionRepository.findByStudentId(studentId).stream()
				.collect(Collectors.toMap(s -> s.getHomework().getId(), Function.identity()));
	}

	public HomeworkSubmission submitForChild(ChildAccessService.OwnChild child, Long homeworkId, String text,
			String attachmentRef) {
		Homework homework = homeworkRepository.findById(homeworkId)
				.orElseThrow(() -> new IllegalArgumentException("Homework not found: " + homeworkId));
		StudentEnrollment enrollment = child.enrollment();
		if (!homework.getSection().getId().equals(enrollment.getSection().getId())) {
			throw new IllegalArgumentException("Homework not found: " + homeworkId);
		}
		if (homework.getStatus() != HomeworkStatus.ACTIVE) {
			throw new IllegalStateException("This homework has been cancelled");
		}
		AcademicStructureYearGuard.requireOpen(homework.getSection(), "submitting homework");
		if ((text == null || text.isBlank()) && (attachmentRef == null || attachmentRef.isBlank())) {
			throw new InvalidRequestException("Provide an answer or an attachment");
		}
		Instant now = Instant.now();
		boolean late = now.isAfter(homework.getDueDate().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant());
		Long studentId = enrollment.getStudent().getId();
		HomeworkSubmission existing = submissionRepository.findByHomeworkIdAndStudentId(homeworkId, studentId).orElse(null);
		Person by = personRepository.findById(child.guardianPersonId()).orElseThrow();
		if (existing != null) {
			existing.resubmit(by, blankToNull(text), blankToNull(attachmentRef), now, late);
			return existing;
		}
		return submissionRepository.save(new HomeworkSubmission(homework, studentRepository.findById(studentId).orElseThrow(), by,
				blankToNull(text), blankToNull(attachmentRef), now, late));
	}

	private Homework requireWritable(LearningActor actor, Long homeworkId) {
		Homework homework = homeworkRepository.findById(homeworkId)
				.orElseThrow(() -> new IllegalArgumentException("Homework not found: " + homeworkId));
		actor.requireWrite(homework.getSection().getId(), homework.getSubject().getId());
		AcademicStructureYearGuard.requireOpen(homework.getSection(), "changing homework");
		return homework;
	}

	private List<HomeworkView> rollup(List<Homework> homework) {
		if (homework.isEmpty()) {
			return List.of();
		}
		List<Long> homeworkIds = homework.stream().map(Homework::getId).toList();
		Map<Long, List<HomeworkSubmission>> submissions = submissionRepository.findByHomeworkIdIn(homeworkIds).stream()
				.collect(Collectors.groupingBy(s -> s.getHomework().getId()));
		Map<Long, List<HomeworkCheck>> checks = checkRepository.findByHomeworkIdIn(homeworkIds).stream()
				.collect(Collectors.groupingBy(c -> c.getHomework().getId()));
		List<Long> sectionIds = homework.stream().map(h -> h.getSection().getId()).distinct().toList();
		Map<Long, java.util.Set<Long>> enrolledBySection = enrollmentRepository.findBySectionIdInAndCurrentTrue(sectionIds).stream()
				.collect(Collectors.groupingBy(e -> e.getSection().getId(),
						Collectors.mapping(e -> e.getStudent().getId(), Collectors.toSet())));
		return homework.stream().map(h -> {
			List<HomeworkSubmission> subs = submissions.getOrDefault(h.getId(), List.of());
			int reviewed = (int) subs.stream().filter(s -> s.getStatus() == HomeworkSubmissionStatus.REVIEWED).count();
			java.util.Set<Long> enrolled = enrolledBySection.getOrDefault(h.getSection().getId(), java.util.Set.of());
			List<HomeworkCheck> current = checks.getOrDefault(h.getId(), List.of()).stream()
					.filter(c -> enrolled.contains(c.getStudent().getId())).toList();
			return new HomeworkView(h, enrolled.size(), subs.size(), reviewed, countOf(current, HomeworkCheckResult.DONE),
					countOf(current, HomeworkCheckResult.LATE), countOf(current, HomeworkCheckResult.NOT_DONE));
		}).toList();
	}

	private static int countOf(List<HomeworkCheck> checks, HomeworkCheckResult result) {
		return (int) checks.stream().filter(c -> c.getResult() == result).count();
	}

	private static void requireActive(Homework homework) {
		if (homework.getStatus() != HomeworkStatus.ACTIVE) {
			throw new IllegalStateException("This homework has been cancelled");
		}
	}

	private static void validateContent(String title, String description, LocalDate dueDate) {
		if (title == null || title.isBlank()) {
			throw new InvalidRequestException("Title is required");
		}
		if (title.trim().length() > MAX_TITLE) {
			throw new InvalidRequestException("Title must be " + MAX_TITLE + " characters or fewer");
		}
		if (description != null && description.trim().length() > MAX_DESCRIPTION) {
			throw new InvalidRequestException("Description must be " + MAX_DESCRIPTION + " characters or fewer");
		}
		if (dueDate == null) {
			throw new InvalidRequestException("Due date is required");
		}
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}
}
