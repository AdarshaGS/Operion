package com.operion.learning;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.operion.academic.AcademicStructureYearGuard;
import com.operion.academic.ClassSubject;
import com.operion.academic.ClassSubjectRepository;
import com.operion.academic.ClassSubjectStatus;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.common.InvalidRequestException;
import com.operion.identity.PersonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Class diary: per section and day, what each subject teacher taught, shown next to the homework given that day. Read by
 * anyone who may read the section; written by whoever may write that section and subject. A diary entry never marks
 * syllabus progress - the topic link is only a reference.
 *
 * <p>The day homework was given is its creation time in the server's default time zone (the same convention
 * HomeworkService uses for due dates).
 */
@Service
@Transactional
public class ClassDiaryService {

	static final int MAX_TAUGHT = 2000;

	/** One subject of the day. taughtEntry is null when nothing is written yet. */
	public record EntryView(Subject subject, boolean canWrite, ClassDiaryEntry entry, List<Homework> homework) {
	}

	public record DiaryView(Section section, LocalDate date, List<EntryView> entries) {
	}

	private final ClassDiaryEntryRepository entryRepository;
	private final HomeworkRepository homeworkRepository;
	private final SectionRepository sectionRepository;
	private final SubjectRepository subjectRepository;
	private final ClassSubjectRepository classSubjectRepository;
	private final SyllabusTopicRepository topicRepository;
	private final PersonRepository personRepository;

	public ClassDiaryService(ClassDiaryEntryRepository entryRepository, HomeworkRepository homeworkRepository,
			SectionRepository sectionRepository, SubjectRepository subjectRepository, ClassSubjectRepository classSubjectRepository,
			SyllabusTopicRepository topicRepository, PersonRepository personRepository) {
		this.entryRepository = entryRepository;
		this.homeworkRepository = homeworkRepository;
		this.sectionRepository = sectionRepository;
		this.subjectRepository = subjectRepository;
		this.classSubjectRepository = classSubjectRepository;
		this.topicRepository = topicRepository;
		this.personRepository = personRepository;
	}

	@Transactional(readOnly = true)
	public DiaryView get(LearningActor actor, Long sectionId, LocalDate date) {
		if (sectionId == null) {
			throw new InvalidRequestException("A section is required");
		}
		if (date == null) {
			throw new InvalidRequestException("A date is required");
		}
		actor.requireReadSection(sectionId);
		return view(actor, loadSection(sectionId), date);
	}

	/** Blank taught with no topic removes the entry. */
	public DiaryView save(LearningActor actor, Long sectionId, Long subjectId, LocalDate date, String taught, Long syllabusTopicId) {
		if (sectionId == null || subjectId == null) {
			throw new InvalidRequestException("A section and a subject are required");
		}
		Section section = loadSection(sectionId);
		Subject subject = subjectRepository.findById(subjectId)
				.orElseThrow(() -> new IllegalArgumentException("Subject not found: " + subjectId));
		actor.requireWrite(sectionId, subjectId);
		if (date == null) {
			throw new InvalidRequestException("A date is required");
		}
		if (date.isAfter(LocalDate.now())) {
			throw new InvalidRequestException("The diary date cannot be in the future");
		}
		String text = taught == null || taught.isBlank() ? null : taught.trim();
		if (text != null && text.length() > MAX_TAUGHT) {
			throw new InvalidRequestException("What was taught can be at most " + MAX_TAUGHT + " characters");
		}
		Long classId = section.getSchoolClass().getId();
		boolean onClass = classSubjectRepository.findBySchoolClassId(classId).stream()
				.anyMatch(cs -> cs.getStatus() == ClassSubjectStatus.ACTIVE && cs.getSubject().getId().equals(subjectId));
		if (!onClass) {
			throw new InvalidRequestException("The class does not take " + subject.getName());
		}
		AcademicStructureYearGuard.requireOpen(section, "writing the class diary");
		var existing = entryRepository.findBySectionIdAndSubjectIdAndEntryDate(sectionId, subjectId, date);
		SyllabusTopic topic = SyllabusLinks.resolve(topicRepository, syllabusTopicId, classId, subjectId,
				existing.map(ClassDiaryEntry::getSyllabusTopic).orElse(null));
		if (text == null && topic == null) {
			existing.ifPresent(entryRepository::delete);
		} else {
			var writer = personRepository.findById(actor.personId()).orElseThrow();
			if (existing.isPresent()) {
				existing.get().record(text, topic, writer);
			} else {
				entryRepository.save(new ClassDiaryEntry(section, subject, date, text, topic, writer));
			}
		}
		entryRepository.flush();
		return view(actor, section, date);
	}

	private DiaryView view(LearningActor actor, Section section, LocalDate date) {
		Long sectionId = section.getId();
		Map<Long, Subject> subjects = new HashMap<>();
		for (ClassSubject cs : classSubjectRepository.findBySchoolClassId(section.getSchoolClass().getId())) {
			if (cs.getStatus() == ClassSubjectStatus.ACTIVE) {
				subjects.put(cs.getSubject().getId(), cs.getSubject());
			}
		}
		Map<Long, ClassDiaryEntry> entries = new HashMap<>();
		for (ClassDiaryEntry e : entryRepository.findBySectionIdAndEntryDate(sectionId, date)) {
			entries.put(e.getSubject().getId(), e);
			subjects.putIfAbsent(e.getSubject().getId(), e.getSubject());
		}
		ZoneId zone = ZoneId.systemDefault();
		Map<Long, List<Homework>> homework = new HashMap<>();
		for (Homework h : homeworkRepository.findBySectionIdAndStatusAndCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByIdAsc(
				sectionId, HomeworkStatus.ACTIVE, date.atStartOfDay(zone).toInstant(), date.plusDays(1).atStartOfDay(zone).toInstant())) {
			homework.computeIfAbsent(h.getSubject().getId(), k -> new ArrayList<>()).add(h);
			subjects.putIfAbsent(h.getSubject().getId(), h.getSubject());
		}
		List<EntryView> views = subjects.values().stream()
				.sorted(Comparator.comparing(Subject::getName, String.CASE_INSENSITIVE_ORDER).thenComparing(Subject::getId))
				.map(s -> new EntryView(s, actor.canWrite(sectionId, s.getId()), entries.get(s.getId()),
						homework.getOrDefault(s.getId(), List.of())))
				.toList();
		return new DiaryView(section, date, views);
	}

	private Section loadSection(Long sectionId) {
		return sectionRepository.findById(sectionId).orElseThrow(() -> new IllegalArgumentException("Section not found: " + sectionId));
	}
}
