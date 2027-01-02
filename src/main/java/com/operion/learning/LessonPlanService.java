package com.operion.learning;

import com.operion.common.InvalidRequestException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.operion.academic.AcademicStructureYearGuard;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.identity.PersonRepository;
import com.operion.student.StudentEnrollment;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Lesson planner (#229). Teachers author for sections they teach; a caller with
 * LESSON_PLAN_REVIEW approves or rejects submitted plans. A DRAFT is private to its author.
 */
@Service
@Transactional
public class LessonPlanService {

	private final LessonPlanRepository planRepository;
	private final SectionRepository sectionRepository;
	private final SubjectRepository subjectRepository;
	private final PersonRepository personRepository;
	private final SyllabusTopicRepository topicRepository;

	public LessonPlanService(LessonPlanRepository planRepository, SectionRepository sectionRepository,
			SubjectRepository subjectRepository, PersonRepository personRepository, SyllabusTopicRepository topicRepository) {
		this.topicRepository = topicRepository;
		this.planRepository = planRepository;
		this.sectionRepository = sectionRepository;
		this.subjectRepository = subjectRepository;
		this.personRepository = personRepository;
	}

	public LessonPlan create(LearningActor actor, Long sectionId, Long subjectId, LocalDate planDate, String title,
			String objectives, String activities, String resources) {
		return create(actor, sectionId, subjectId, planDate, title, objectives, activities, resources, null);
	}

	public LessonPlan create(LearningActor actor, Long sectionId, Long subjectId, LocalDate planDate, String title,
			String objectives, String activities, String resources, Long syllabusTopicId) {
		requireContent(planDate, title);
		actor.requireWrite(sectionId, subjectId);
		Section section = sectionRepository.findById(sectionId)
				.orElseThrow(() -> new IllegalArgumentException("Section not found: " + sectionId));
		Subject subject = subjectRepository.findById(subjectId)
				.orElseThrow(() -> new IllegalArgumentException("Subject not found: " + subjectId));
		SyllabusTopic topic = SyllabusLinks.resolve(topicRepository, syllabusTopicId, section.getSchoolClass().getId(),
				subjectId, null);
		LessonPlan plan = new LessonPlan(section, subject, planDate, title.trim(), blankToNull(objectives),
				blankToNull(activities), blankToNull(resources), personRepository.findById(actor.personId()).orElseThrow());
		plan.linkTopic(topic);
		return planRepository.save(plan);
	}

	/** Edits the content and keeps the plan's current syllabus link. */
	public LessonPlan edit(LearningActor actor, Long planId, LocalDate planDate, String title, String objectives,
			String activities, String resources) {
		LessonPlan plan = find(planId);
		return edit(actor, planId, planDate, title, objectives, activities, resources,
				plan.getSyllabusTopic() == null ? null : plan.getSyllabusTopic().getId());
	}

	/** A null syllabusTopicId clears the link; the plan's current link stays valid even if its topic was archived since. */
	public LessonPlan edit(LearningActor actor, Long planId, LocalDate planDate, String title, String objectives,
			String activities, String resources, Long syllabusTopicId) {
		requireContent(planDate, title);
		LessonPlan plan = requireOwn(actor, planId);
		SyllabusTopic topic = SyllabusLinks.resolve(topicRepository, syllabusTopicId,
				plan.getSection().getSchoolClass().getId(), plan.getSubject().getId(), plan.getSyllabusTopic());
		plan.edit(planDate, title.trim(), blankToNull(objectives), blankToNull(activities), blankToNull(resources));
		plan.linkTopic(topic);
		return plan;
	}

	/**
	 * A new DRAFT owned by the caller with the source's subject and content, for another section and date. The source must
	 * be visible to the caller and the target section writable by them. The topic carries over only within the same class.
	 */
	public LessonPlan copy(LearningActor actor, Long sourceId, Long targetSectionId, LocalDate planDate) {
		if (planDate == null) {
			throw new InvalidRequestException("Date is required");
		}
		if (targetSectionId == null) {
			throw new InvalidRequestException("A section is required");
		}
		LessonPlan source = find(sourceId);
		if (!visibleTo(actor, source)) {
			throw new IllegalArgumentException("Lesson plan not found: " + sourceId);
		}
		actor.requireWrite(targetSectionId, source.getSubject().getId());
		Section target = sectionRepository.findById(targetSectionId)
				.orElseThrow(() -> new IllegalArgumentException("Section not found: " + targetSectionId));
		AcademicStructureYearGuard.requireOpen(target, "copying a lesson plan");
		LessonPlan copy = new LessonPlan(target, source.getSubject(), planDate, source.getTitle(), source.getObjectives(),
				source.getActivities(), source.getResources(), personRepository.findById(actor.personId()).orElseThrow());
		SyllabusTopic topic = source.getSyllabusTopic();
		if (topic != null && topic.isActive() && topic.getSchoolClass().getId().equals(target.getSchoolClass().getId())) {
			copy.linkTopic(topic);
		}
		return planRepository.save(copy);
	}

	/** Same visibility as the list: campus-limited section access, own drafts only. */
	private boolean visibleTo(LearningActor actor, LessonPlan plan) {
		Long sectionId = plan.getSection().getId();
		boolean inScope = seesAll(actor) ? actor.allowsSection(sectionId) : actor.teaches(sectionId);
		return inScope && (plan.getStatus() != LessonPlanStatus.DRAFT || plan.getAuthor().getId().equals(actor.personId()));
	}

	public LessonPlan submit(LearningActor actor, Long planId) {
		LessonPlan plan = requireOwn(actor, planId);
		plan.submit(Instant.now());
		return plan;
	}

	public LessonPlan approve(LearningActor actor, Long planId, String note) {
		actor.requireReviewer();
		LessonPlan plan = findReviewable(actor, planId);
		plan.approve(personRepository.findById(actor.personId()).orElseThrow(), blankToNull(note), Instant.now());
		return plan;
	}

	public LessonPlan reject(LearningActor actor, Long planId, String note) {
		actor.requireReviewer();
		if (note == null || note.isBlank()) {
			throw new InvalidRequestException("Tell the teacher what to change when rejecting a plan");
		}
		LessonPlan plan = findReviewable(actor, planId);
		plan.reject(personRepository.findById(actor.personId()).orElseThrow(), note.trim(), Instant.now());
		return plan;
	}

	/** Reviewers and viewers see every section's plans; a teacher sees their own sections'. A DRAFT is only ever visible to its author. */
	@Transactional(readOnly = true)
	public List<LessonPlan> list(LearningActor actor, Long sectionId, LessonPlanStatus status) {
		List<LessonPlan> plans = seesAll(actor) ? planRepository.findAllByOrderByPlanDateDescIdDesc().stream()
				.filter(p -> actor.allowsSection(p.getSection().getId())).toList()
				: planRepository.findBySectionIdInOrderByPlanDateDescIdDesc(actor.teachingSectionIds());
		return plans.stream()
				.filter(p -> p.getStatus() != LessonPlanStatus.DRAFT || p.getAuthor().getId().equals(actor.personId()))
				.filter(p -> sectionId == null || p.getSection().getId().equals(sectionId))
				.filter(p -> status == null || p.getStatus() == status)
				.toList();
	}

	/** Approved plans in the date range - the calendar feed. */
	@Transactional(readOnly = true)
	public List<LessonPlan> calendar(LearningActor actor, LocalDate from, LocalDate to) {
		if (from == null || to == null || to.isBefore(from)) {
			throw new InvalidRequestException("A valid date range is required");
		}
		List<LessonPlan> approved = planRepository.findByStatusAndPlanDateBetweenOrderByPlanDateAsc(LessonPlanStatus.APPROVED, from, to);
		if (seesAll(actor)) {
			return approved.stream().filter(p -> actor.allowsSection(p.getSection().getId())).toList();
		}
		return approved.stream().filter(p -> actor.teaches(p.getSection().getId())).toList();
	}

	@Transactional(readOnly = true)
	public List<LessonPlan> calendarForChild(StudentEnrollment enrollment, LocalDate from, LocalDate to) {
		if (from == null || to == null || to.isBefore(from)) {
			throw new InvalidRequestException("A valid date range is required");
		}
		return planRepository.findBySectionIdAndStatusAndPlanDateBetweenOrderByPlanDateAsc(enrollment.getSection().getId(),
				LessonPlanStatus.APPROVED, from, to);
	}

	private boolean seesAll(LearningActor actor) {
		return actor.seesAllSections() || actor.reviewer();
	}

	/** A reviewer only reviews plans of the sections within their campus limit; anything else reads as not found. */
	private LessonPlan findReviewable(LearningActor actor, Long planId) {
		LessonPlan plan = find(planId);
		if (!actor.allowsSection(plan.getSection().getId())) {
			throw new IllegalArgumentException("Lesson plan not found: " + planId);
		}
		return plan;
	}

	private LessonPlan find(Long planId) {
		return planRepository.findById(planId).orElseThrow(() -> new IllegalArgumentException("Lesson plan not found: " + planId));
	}

	/** Only the author (or a manager) may change a plan, and only for a section/subject they still teach. */
	private LessonPlan requireOwn(LearningActor actor, Long planId) {
		LessonPlan plan = find(planId);
		if (!actor.manager() && !plan.getAuthor().getId().equals(actor.personId())) {
			throw new AuthorizationDeniedException("Only the author can change this lesson plan");
		}
		actor.requireWrite(plan.getSection().getId(), plan.getSubject().getId());
		return plan;
	}

	private static void requireContent(LocalDate planDate, String title) {
		if (planDate == null) {
			throw new InvalidRequestException("Date is required");
		}
		if (title == null || title.isBlank()) {
			throw new InvalidRequestException("Title is required");
		}
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}
}
