package com.operion.learning;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;

import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.SectionStatus;
import com.operion.academic.SchoolClassStatus;
import com.operion.academic.TeacherAssignment;
import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentStatus;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.identity.Person;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The principal's overview: lesson plans waiting for review, teachers who have not assigned homework lately and the
 * sections furthest behind on the syllabus. Only for managers and viewers; every figure is limited to the sections the
 * caller's campus limit allows and, when a campus is chosen, to that campus. A fixed number of queries regardless of size.
 */
@Service
@Transactional(readOnly = true)
public class LearningOverviewService {

	static final int HOMEWORK_DAYS = 14;

	public record TeacherWithoutHomework(Long personId, String name, List<String> sections, LocalDate lastAssignedOn) {
	}

	public record Overview(long plansAwaitingReview, int homeworkDays, List<SyllabusService.SummaryRow> syllabusBehind,
			List<TeacherWithoutHomework> teachersWithoutHomework) {
	}

	private final SectionRepository sectionRepository;
	private final LessonPlanRepository lessonPlanRepository;
	private final HomeworkRepository homeworkRepository;
	private final TeacherAssignmentRepository teacherAssignmentRepository;
	private final SyllabusService syllabusService;

	public LearningOverviewService(SectionRepository sectionRepository, LessonPlanRepository lessonPlanRepository,
			HomeworkRepository homeworkRepository, TeacherAssignmentRepository teacherAssignmentRepository,
			SyllabusService syllabusService) {
		this.sectionRepository = sectionRepository;
		this.lessonPlanRepository = lessonPlanRepository;
		this.homeworkRepository = homeworkRepository;
		this.teacherAssignmentRepository = teacherAssignmentRepository;
		this.syllabusService = syllabusService;
	}

	/**
	 * @param campusId null = every campus the caller may see.
	 * @param academicYearId null = every academic year.
	 */
	public Overview overview(LearningActor actor, Long campusId, Long academicYearId) {
		if (!actor.manager() && !actor.viewer()) {
			throw new AuthorizationDeniedException("Only learning managers and viewers can see the overview");
		}
		List<Section> inScope = sectionRepository.findAll().stream()
				.filter(s -> actor.allowsSection(s.getId()))
				.filter(s -> campusId == null || campusId.equals(s.getSchoolClass().getCampus().getId()))
				.filter(s -> academicYearId == null || academicYearId.equals(s.getSchoolClass().getAcademicYear().getId()))
				.toList();
		if (inScope.isEmpty()) {
			return new Overview(0, HOMEWORK_DAYS, List.of(), List.of());
		}
		Set<Long> scopeIds = inScope.stream().map(Section::getId).collect(Collectors.toSet());

		// A plan in a closed year or an inactive section is no longer waiting for anyone.
		Set<Long> openIds = inScope.stream().filter(LearningOverviewService::open).map(Section::getId).collect(Collectors.toSet());
		long plans = openIds.isEmpty() ? 0 : lessonPlanRepository.countBySectionIdInAndStatus(openIds, LessonPlanStatus.SUBMITTED);

		List<SyllabusService.SummaryRow> behind = syllabusService.summary(actor).stream()
				.filter(r -> r.behind() > 0 && scopeIds.contains(r.section().getId()))
				.sorted(Comparator.comparingInt(SyllabusService.SummaryRow::behind).reversed()
						.thenComparing(r -> r.section().getSchoolClass().getId())
						.thenComparing(r -> r.section().getName()).thenComparing(r -> r.subject().getName()))
				.toList();

		return new Overview(plans, HOMEWORK_DAYS, behind, teachersWithoutHomework(inScope, scopeIds));
	}

	private List<TeacherWithoutHomework> teachersWithoutHomework(List<Section> inScope, Set<Long> scopeIds) {
		Set<Long> teachable = inScope.stream().filter(LearningOverviewService::open).map(Section::getId).collect(Collectors.toSet());
		// teacher person id -> readable labels of the open sections they teach
		Map<Long, TreeSet<String>> sectionsByTeacher = new LinkedHashMap<>();
		Map<Long, Person> people = new HashMap<>();
		for (TeacherAssignment a : teacherAssignmentRepository.findByStatus(TeacherAssignmentStatus.ACTIVE)) {
			if (!teachable.contains(a.getSection().getId())) {
				continue;
			}
			Person teacher = a.getTeacherPerson();
			people.put(teacher.getId(), teacher);
			sectionsByTeacher.computeIfAbsent(teacher.getId(), k -> new TreeSet<>())
					.add(Labels.className(a.getSection()) + " \u2013 " + a.getSection().getName());
		}
		if (sectionsByTeacher.isEmpty()) {
			return List.of();
		}
		ZoneId zone = ZoneId.systemDefault();
		Map<Long, LocalDate> lastByTeacher = new HashMap<>();
		for (Object[] row : homeworkRepository.latestAssignedBySectionsAndStatus(scopeIds, HomeworkStatus.ACTIVE)) {
			lastByTeacher.put((Long) row[0], ((Instant) row[1]).atZone(zone).toLocalDate());
		}
		LocalDate cutoff = LocalDate.now().minusDays(HOMEWORK_DAYS);
		List<TeacherWithoutHomework> result = new ArrayList<>();
		for (Map.Entry<Long, TreeSet<String>> e : sectionsByTeacher.entrySet()) {
			LocalDate last = lastByTeacher.get(e.getKey());
			if (last != null && !last.isBefore(cutoff)) {
				continue;
			}
			result.add(new TeacherWithoutHomework(e.getKey(), Labels.personName(people.get(e.getKey())),
					List.copyOf(e.getValue()), last));
		}
		result.sort(Comparator.comparing(TeacherWithoutHomework::lastAssignedOn, Comparator.nullsFirst(Comparator.<LocalDate>naturalOrder()))
				.thenComparing(TeacherWithoutHomework::name));
		return result;
	}

	/** An active section of an active class in a year that is not closed. */
	static boolean open(Section s) {
		return s.getStatus() == SectionStatus.ACTIVE && s.getSchoolClass().getStatus() == SchoolClassStatus.ACTIVE
				&& (s.getSchoolClass().getAcademicYear() == null || !s.getSchoolClass().getAcademicYear().isClosed());
	}
}
