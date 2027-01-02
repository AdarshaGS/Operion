package com.operion.learning;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.academic.AcademicStructureYearGuard;
import com.operion.academic.ClassSubjectRepository;
import com.operion.academic.ClassSubjectStatus;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.common.InvalidRequestException;
import com.operion.identity.PersonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Syllabus tracker: the topics of a subject in a class, and the date each section completed them. Topics are edited by
 * managers and by teachers who write that subject in some section of the class; progress is marked per section by whoever
 * may write that section and subject. Reading needs access to at least one section of the class, and progress is only
 * shown for sections the caller may read.
 */
@Service
@Transactional
public class SyllabusService {

	/** One topic with the progress rows the caller may see. */
	public record TopicView(SyllabusTopic topic, List<SyllabusProgress> progress) {
	}

	public record SyllabusView(Long classId, Long subjectId, boolean canEdit, List<TopicView> topics) {
	}

	/** Input for one new or edited topic. */
	public record TopicInput(String chapter, String title, LocalDate plannedDate) {
	}

	public record SummaryRow(Section section, Subject subject, int total, int completed, int behind) {
	}

	static final int MAX_TOPICS = 200;
	static final int MAX_CHAPTER = 200;
	static final int MAX_TITLE = 250;

	private final SyllabusTopicRepository topicRepository;
	private final SyllabusProgressRepository progressRepository;
	private final SchoolClassRepository schoolClassRepository;
	private final SectionRepository sectionRepository;
	private final SubjectRepository subjectRepository;
	private final ClassSubjectRepository classSubjectRepository;
	private final PersonRepository personRepository;

	public SyllabusService(SyllabusTopicRepository topicRepository, SyllabusProgressRepository progressRepository,
			SchoolClassRepository schoolClassRepository, SectionRepository sectionRepository, SubjectRepository subjectRepository,
			ClassSubjectRepository classSubjectRepository, PersonRepository personRepository) {
		this.topicRepository = topicRepository;
		this.progressRepository = progressRepository;
		this.schoolClassRepository = schoolClassRepository;
		this.sectionRepository = sectionRepository;
		this.subjectRepository = subjectRepository;
		this.classSubjectRepository = classSubjectRepository;
		this.personRepository = personRepository;
	}

	@Transactional(readOnly = true)
	public SyllabusView get(LearningActor actor, Long classId, Long subjectId) {
		SchoolClass schoolClass = loadClass(classId);
		loadSubject(subjectId);
		requireReadable(actor, schoolClass.getId());
		return view(actor, schoolClass.getId(), subjectId);
	}

	public SyllabusView addTopics(LearningActor actor, Long classId, Long subjectId, List<TopicInput> inputs) {
		if (inputs == null || inputs.isEmpty()) {
			throw new InvalidRequestException("Add at least one topic");
		}
		if (inputs.size() > MAX_TOPICS) {
			throw new InvalidRequestException("Add at most " + MAX_TOPICS + " topics at a time");
		}
		SchoolClass schoolClass = loadClass(classId);
		Subject subject = loadSubject(subjectId);
		requireCanEdit(actor, schoolClass.getId(), subjectId);
		AcademicStructureYearGuard.requireOpen(schoolClass, "changing the syllabus");
		boolean onClass = classSubjectRepository.findBySchoolClassId(schoolClass.getId()).stream()
				.anyMatch(cs -> cs.getStatus() == ClassSubjectStatus.ACTIVE && cs.getSubject().getId().equals(subjectId));
		if (!onClass) {
			throw new InvalidRequestException("The class does not take " + subject.getName());
		}
		List<TopicInput> clean = inputs.stream().map(SyllabusService::clean).toList();
		int next = activeTopics(schoolClass.getId(), subjectId).stream().mapToInt(SyllabusTopic::getOrdinal).max().orElse(0);
		List<SyllabusTopic> created = new ArrayList<>();
		for (TopicInput input : clean) {
			created.add(new SyllabusTopic(schoolClass, subject, input.chapter(), input.title(), ++next, input.plannedDate()));
		}
		topicRepository.saveAll(created);
		return view(actor, schoolClass.getId(), subjectId);
	}

	public SyllabusView updateTopic(LearningActor actor, Long topicId, TopicInput input) {
		TopicInput clean = clean(input);
		SyllabusTopic topic = activeTopic(topicId);
		requireCanEdit(actor, topic.getSchoolClass().getId(), topic.getSubject().getId());
		AcademicStructureYearGuard.requireOpen(topic.getSchoolClass(), "changing the syllabus");
		topic.edit(clean.chapter(), clean.title(), clean.plannedDate());
		return view(actor, topic.getSchoolClass().getId(), topic.getSubject().getId());
	}

	/** topicIds must be exactly the active topics of the class and subject, each once, in the new order. */
	public SyllabusView reorder(LearningActor actor, Long classId, Long subjectId, List<Long> topicIds) {
		SchoolClass schoolClass = loadClass(classId);
		loadSubject(subjectId);
		requireCanEdit(actor, schoolClass.getId(), subjectId);
		AcademicStructureYearGuard.requireOpen(schoolClass, "changing the syllabus");
		List<SyllabusTopic> active = activeTopics(schoolClass.getId(), subjectId);
		if (topicIds == null || topicIds.stream().anyMatch(java.util.Objects::isNull)
				|| new HashSet<>(topicIds).size() != topicIds.size()) {
			throw new InvalidRequestException("List every topic exactly once");
		}
		Map<Long, SyllabusTopic> byId = active.stream().collect(Collectors.toMap(SyllabusTopic::getId, t -> t));
		if (!byId.keySet().equals(new HashSet<>(topicIds))) {
			throw new InvalidRequestException("The order must list exactly the current topics");
		}
		int ordinal = 0;
		for (Long id : topicIds) {
			byId.get(id).moveTo(++ordinal);
		}
		return view(actor, schoolClass.getId(), subjectId);
	}

	public SyllabusView archive(LearningActor actor, Long topicId) {
		SyllabusTopic topic = find(topicId);
		requireCanEdit(actor, topic.getSchoolClass().getId(), topic.getSubject().getId());
		AcademicStructureYearGuard.requireOpen(topic.getSchoolClass(), "changing the syllabus");
		topic.archive();
		return view(actor, topic.getSchoolClass().getId(), topic.getSubject().getId());
	}

	/** A null completedOn clears the section's completion of the topic. */
	public SyllabusView setProgress(LearningActor actor, Long topicId, Long sectionId, LocalDate completedOn) {
		if (sectionId == null) {
			throw new InvalidRequestException("A section is required");
		}
		SyllabusTopic topic = activeTopic(topicId);
		Long classId = topic.getSchoolClass().getId();
		Long subjectId = topic.getSubject().getId();
		actor.requireWrite(sectionId, subjectId);
		Section section = sectionRepository.findById(sectionId)
				.orElseThrow(() -> new IllegalArgumentException("Section not found: " + sectionId));
		if (!section.getSchoolClass().getId().equals(classId)) {
			throw new InvalidRequestException("That section is not in this topic's class");
		}
		AcademicStructureYearGuard.requireOpen(section, "marking syllabus progress");
		var existing = progressRepository.findByTopicIdAndSectionId(topicId, sectionId);
		if (completedOn == null) {
			existing.ifPresent(progressRepository::delete);
		} else {
			if (completedOn.isAfter(LocalDate.now())) {
				throw new InvalidRequestException("The completion date cannot be in the future");
			}
			var marker = personRepository.findById(actor.personId()).orElseThrow();
			if (existing.isPresent()) {
				existing.get().record(completedOn, marker);
			} else {
				progressRepository.save(new SyllabusProgress(topic, section, completedOn, marker));
			}
		}
		progressRepository.flush();
		return view(actor, classId, subjectId);
	}

	/** One row per readable, current (active, in an open year) section and subject that has active topics; a fixed number of queries. */
	@Transactional(readOnly = true)
	public List<SummaryRow> summary(LearningActor actor) {
		List<Section> sections = (actor.seesAllSections()
				? sectionRepository.findAll().stream().filter(s -> actor.canReadSection(s.getId())).toList()
				: sectionRepository.findAllById(actor.teachingSectionIds())).stream()
				.filter(SyllabusService::current).toList();
		if (sections.isEmpty()) {
			return List.of();
		}
		Set<Long> classIds = sections.stream().map(s -> s.getSchoolClass().getId()).collect(Collectors.toSet());
		Map<Long, Map<Long, List<SyllabusTopic>>> topicsByClassSubject = new HashMap<>();
		List<Long> topicIds = new ArrayList<>();
		for (SyllabusTopic t : topicRepository.findBySchoolClassIdInAndStatus(classIds, SyllabusTopicStatus.ACTIVE)) {
			topicsByClassSubject.computeIfAbsent(t.getSchoolClass().getId(), k -> new HashMap<>())
					.computeIfAbsent(t.getSubject().getId(), k -> new ArrayList<>()).add(t);
			topicIds.add(t.getId());
		}
		// topicId -> sections that completed it
		Map<Long, Set<Long>> doneSections = new HashMap<>();
		if (!topicIds.isEmpty()) {
			for (SyllabusProgress p : progressRepository.findByTopicIdIn(topicIds)) {
				doneSections.computeIfAbsent(p.getTopic().getId(), k -> new HashSet<>()).add(p.getSection().getId());
			}
		}
		LocalDate today = LocalDate.now();
		List<SummaryRow> rows = new ArrayList<>();
		for (Section section : sections) {
			Map<Long, List<SyllabusTopic>> bySubject = topicsByClassSubject.getOrDefault(section.getSchoolClass().getId(), Map.of());
			for (List<SyllabusTopic> topics : bySubject.values()) {
				int completed = 0;
				int behind = 0;
				for (SyllabusTopic t : topics) {
					boolean done = doneSections.getOrDefault(t.getId(), Set.of()).contains(section.getId());
					if (done) {
						completed++;
					} else if (t.getPlannedDate() != null && t.getPlannedDate().isBefore(today)) {
						behind++;
					}
				}
				rows.add(new SummaryRow(section, topics.get(0).getSubject(), topics.size(), completed, behind));
			}
		}
		rows.sort(Comparator.comparing((SummaryRow r) -> r.section().getSchoolClass().getId())
				.thenComparing(r -> r.section().getName()).thenComparing(r -> r.subject().getName()));
		return rows;
	}

	/** Only sections still in use count: an active section of an active class in an academic year that is not closed. */
	private static boolean current(Section s) {
		return LearningOverviewService.open(s);
	}

	// ---- helpers -------------------------------------------------------------------------------------------

	private SyllabusView view(LearningActor actor, Long classId, Long subjectId) {
		List<SyllabusTopic> topics = activeTopics(classId, subjectId);
		Map<Long, List<SyllabusProgress>> progressByTopic = new HashMap<>();
		if (!topics.isEmpty()) {
			for (SyllabusProgress p : progressRepository.findByTopicIdIn(topics.stream().map(SyllabusTopic::getId).toList())) {
				if (actor.canReadSection(p.getSection().getId())) {
					progressByTopic.computeIfAbsent(p.getTopic().getId(), k -> new ArrayList<>()).add(p);
				}
			}
		}
		List<TopicView> views = topics.stream().map(t -> new TopicView(t,
				progressByTopic.getOrDefault(t.getId(), List.of()).stream()
						.sorted(Comparator.comparing(p -> p.getSection().getId())).toList())).toList();
		return new SyllabusView(classId, subjectId, canEdit(actor, classId, subjectId), views);
	}

	private List<SyllabusTopic> activeTopics(Long classId, Long subjectId) {
		return topicRepository.findBySchoolClassIdAndSubjectIdAndStatusOrderByOrdinalAscIdAsc(classId, subjectId,
				SyllabusTopicStatus.ACTIVE);
	}

	/** A manager (within their campus limit, so at least one allowed section in the class) or a teacher who writes this subject in some section of the class. */
	private boolean canEdit(LearningActor actor, Long classId, Long subjectId) {
		if (actor.manager() && actor.allowedSectionIds() == null) {
			return true;
		}
		return sectionRepository.findBySchoolClassId(classId).stream().anyMatch(s -> actor.canWrite(s.getId(), subjectId));
	}

	private void requireCanEdit(LearningActor actor, Long classId, Long subjectId) {
		if (!canEdit(actor, classId, subjectId)) {
			throw new AuthorizationDeniedException("You are not assigned to teach this class and subject");
		}
	}

	private void requireReadable(LearningActor actor, Long classId) {
		if (sectionRepository.findBySchoolClassId(classId).stream().noneMatch(s -> actor.canReadSection(s.getId()))) {
			throw new AuthorizationDeniedException("You have no access to this class");
		}
	}

	private SchoolClass loadClass(Long classId) {
		if (classId == null) {
			throw new InvalidRequestException("A class is required");
		}
		return schoolClassRepository.findById(classId).orElseThrow(() -> new IllegalArgumentException("Class not found: " + classId));
	}

	private Subject loadSubject(Long subjectId) {
		if (subjectId == null) {
			throw new InvalidRequestException("A subject is required");
		}
		return subjectRepository.findById(subjectId).orElseThrow(() -> new IllegalArgumentException("Subject not found: " + subjectId));
	}

	private SyllabusTopic find(Long topicId) {
		return topicRepository.findById(topicId).orElseThrow(() -> new IllegalArgumentException("Syllabus topic not found: " + topicId));
	}

	private SyllabusTopic activeTopic(Long topicId) {
		SyllabusTopic topic = find(topicId);
		if (!topic.isActive()) {
			throw new InvalidRequestException("That syllabus topic has been archived");
		}
		return topic;
	}

	private static TopicInput clean(TopicInput input) {
		if (input == null || input.title() == null || input.title().isBlank()) {
			throw new InvalidRequestException("Topic title is required");
		}
		String title = input.title().trim();
		String chapter = input.chapter() == null ? "" : input.chapter().trim();
		if (title.length() > MAX_TITLE) {
			throw new InvalidRequestException("A topic title can be at most " + MAX_TITLE + " characters");
		}
		if (chapter.length() > MAX_CHAPTER) {
			throw new InvalidRequestException("A chapter name can be at most " + MAX_CHAPTER + " characters");
		}
		return new TopicInput(chapter, title, input.plannedDate());
	}
}
