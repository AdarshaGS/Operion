package com.operion.search;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import com.operion.academic.SchoolClass;
import com.operion.academic.Section;
import com.operion.authorization.CampusScope;
import com.operion.authorization.PermissionChecker;
import com.operion.common.InvalidRequestException;
import com.operion.common.LikePattern;
import com.operion.common.TenantContext;
import com.operion.hr.StaffProfile;
import com.operion.identity.Person;
import com.operion.modules.AppModule;
import com.operion.modules.ModuleAccessService;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.parent.StudentGuardian;
import com.operion.search.api.SearchResultResponse;
import com.operion.student.Student;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Top-bar search over students, guardians, staff, classes and sections. It covers every campus the caller may see (the
 * campus picked in the top bar does not narrow it), so each row names its campus. Each kind of result needs the same
 * permission and module as its own screen; without them that kind is left out. Only current records are searched, and
 * a guardian's phone number can be searched but is returned with only its last four digits.
 */
@Service
public class GlobalSearchService {

	static final int PER_GROUP = 5;
	private static final int MIN_LENGTH = 2;
	private static final int MAX_LENGTH = 100;
	private static final int MIN_PHONE_DIGITS = 4;
	private static final int LOCAL_PHONE_DIGITS = 10;
	private static final Pageable LIMIT = PageRequest.of(0, PER_GROUP);

	private final GlobalSearchRepository searchRepository;
	private final StudentEnrollmentRepository enrollmentRepository;
	private final AcademicYearRepository academicYearRepository;
	private final PermissionChecker permissionChecker;
	private final ModuleAccessService moduleAccessService;
	private final CampusScope campusScope;

	public GlobalSearchService(GlobalSearchRepository searchRepository, StudentEnrollmentRepository enrollmentRepository,
			AcademicYearRepository academicYearRepository, PermissionChecker permissionChecker,
			ModuleAccessService moduleAccessService, CampusScope campusScope) {
		this.searchRepository = searchRepository;
		this.enrollmentRepository = enrollmentRepository;
		this.academicYearRepository = academicYearRepository;
		this.permissionChecker = permissionChecker;
		this.moduleAccessService = moduleAccessService;
		this.campusScope = campusScope;
	}

	/** At most {@link #PER_GROUP} students, guardians, staff, and classes and sections together. {@code academicYearId}
	 * (null = the current year) only affects classes and sections. */
	@Transactional(readOnly = true)
	public List<SearchResultResponse> search(String rawQuery, Long academicYearId) {
		String query = rawQuery.strip().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
		if (query.length() > MAX_LENGTH) {
			throw new InvalidRequestException("Search text can be at most " + MAX_LENGTH + " characters");
		}
		if (query.length() < MIN_LENGTH) {
			return List.of();
		}
		Set<AppModule> disabled = moduleAccessService.disabledModules(TenantContext.getOrganisationId());
		boolean studentsAllowed = !disabled.contains(AppModule.STUDENTS) && holds("STUDENT_VIEW");
		boolean unrestricted = campusScope.isUnrestricted();
		Set<Long> campusIds = campusScope.campusIdsForQuery();
		String contains = LikePattern.words(query);
		String prefix = LikePattern.escape(query) + "%";

		List<SearchResultResponse> results = new ArrayList<>();
		if (studentsAllowed) {
			results.addAll(studentRows(searchRepository.students(contains, prefix, unrestricted, campusIds, LIMIT)));
			// A guardian row names the child and opens the child's page, so it needs both permissions.
			if (holds("GUARDIAN_VIEW")) {
				searchRepository.guardians(contains, prefix, phonePattern(query), unrestricted, campusIds, LIMIT).stream()
						.map(GlobalSearchService::guardianRow).forEach(results::add);
			}
		}
		if (!disabled.contains(AppModule.HR) && holds("HR_VIEW")) {
			searchRepository.staff(contains, prefix, unrestricted, campusIds, LIMIT).stream()
					.map(GlobalSearchService::staffRow).forEach(results::add);
		}
		if (!disabled.contains(AppModule.ACADEMICS) && holds("CLASS_VIEW")) {
			results.addAll(classRows(query, academicYearId, unrestricted, campusIds));
		}
		return results;
	}

	private boolean holds(String permission) {
		return permissionChecker.holdsAny(TenantContext.getActorId(), Set.of(permission));
	}

	private List<SearchResultResponse> studentRows(List<Student> students) {
		if (students.isEmpty()) {
			return List.of();
		}
		Map<Long, StudentEnrollment> placements = enrollmentRepository
				.findByStudentIdInAndCurrentTrue(students.stream().map(Student::getId).toList()).stream()
				.collect(Collectors.toMap(enrollment -> enrollment.getStudent().getId(), enrollment -> enrollment));
		return students.stream().map(student -> {
			StudentEnrollment placement = placements.get(student.getId());
			Section section = placement == null ? null : placement.getSection();
			return new SearchResultResponse(SearchResultType.STUDENT, student.getId(), null, fullName(student.getPerson()),
					join(student.getAdmissionNumber() != null ? student.getAdmissionNumber() : student.getStudentId(),
							section == null ? null : sectionLabel(section),
							section == null ? null : section.getSchoolClass().getCampus().getName()));
		}).toList();
	}

	private static SearchResultResponse guardianRow(StudentGuardian link) {
		Person guardian = link.getGuardian().getPerson();
		String relationship = link.getRelationshipType().name().toLowerCase(Locale.ROOT).replace('_', ' ');
		String sentence = Character.toUpperCase(relationship.charAt(0)) + relationship.substring(1) + " of "
				+ fullName(link.getStudent().getPerson());
		return new SearchResultResponse(SearchResultType.GUARDIAN, link.getStudent().getId(), null, fullName(guardian),
				join(sentence, maskPhone(guardian.getPhone())));
	}

	private static SearchResultResponse staffRow(StaffProfile staff) {
		Campus campus = staff.getCampus();
		return new SearchResultResponse(SearchResultType.STAFF, staff.getId(), null, fullName(staff.getPerson()),
				join(staff.getEmployeeCode(), staff.getDesignation().getName(), campus == null ? null : campus.getName()));
	}

	private List<SearchResultResponse> classRows(String query, Long academicYearId, boolean unrestricted,
			Collection<Long> campusIds) {
		Long yearId = academicYearId != null ? academicYearId
				: academicYearRepository.findByCurrentTrue().map(AcademicYear::getId).orElse(null);
		String compact = query.replaceAll("[\\s-]", "");
		if (yearId == null || compact.isEmpty()) {
			return List.of();
		}
		String contains = "%" + LikePattern.escape(compact) + "%";
		Stream<SearchResultResponse> classes = searchRepository.classes(contains, yearId, unrestricted, campusIds, LIMIT).stream()
				.map(schoolClass -> new SearchResultResponse(SearchResultType.CLASS, schoolClass.getId(), null,
						schoolClass.label(), schoolClass.getCampus().getName()));
		Stream<SearchResultResponse> sections = searchRepository.sections(contains, yearId, unrestricted, campusIds, LIMIT).stream()
				.map(section -> {
					SchoolClass schoolClass = section.getSchoolClass();
					return new SearchResultResponse(SearchResultType.SECTION, section.getId(), schoolClass.getId(),
							sectionLabel(section), schoolClass.getCampus().getName());
				});
		return Stream.concat(classes, sections).limit(PER_GROUP).toList();
	}

	/** Null unless the whole query looks like a phone number of at least four digits. A country code or leading zero in
	 * front of a full number is dropped, because it may not have been saved with one. */
	private static String phonePattern(String query) {
		if (!query.matches("[+\\d\\s()-]+")) {
			return null;
		}
		String digits = query.replaceAll("\\D", "");
		if (digits.length() < MIN_PHONE_DIGITS) {
			return null;
		}
		return "%" + digits.substring(Math.max(0, digits.length() - LOCAL_PHONE_DIGITS)) + "%";
	}

	private static String maskPhone(String phone) {
		String digits = phone == null ? "" : phone.replaceAll("\\D", "");
		return digits.length() <= 4 ? null : "••••••" + digits.substring(digits.length() - 4);
	}

	private static String sectionLabel(Section section) {
		return section.getSchoolClass().label() + " " + section.getName();
	}

	private static String fullName(Person person) {
		return Stream.of(person.getFirstName(), person.getLastName()).filter(Objects::nonNull).collect(Collectors.joining(" "));
	}

	private static String join(String... parts) {
		return Stream.of(parts).filter(part -> part != null && !part.isBlank()).collect(Collectors.joining(" · "));
	}
}
