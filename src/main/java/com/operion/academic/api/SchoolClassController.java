package com.operion.academic.api;

import java.util.List;

import com.operion.academic.AcademicService;
import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.SchoolClassStatus;
import com.operion.authorization.CampusScope;
import com.operion.authorization.RequirePermission;
import com.operion.common.EnumParam;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.organisation.CampusRepository;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/school-classes")
@RequirePermission("CLASS_VIEW")
public class SchoolClassController {

	private final AcademicService academicService;
	private final SchoolClassRepository schoolClassRepository;
	private final AcademicYearRepository academicYearRepository;
	private final CampusRepository campusRepository;
	private final GradeLevelRepository gradeLevelRepository;
	private final StudentEnrollmentRepository studentEnrollmentRepository;
	private final CampusScope campusScope;

	public SchoolClassController(AcademicService academicService, SchoolClassRepository schoolClassRepository,
			AcademicYearRepository academicYearRepository, CampusRepository campusRepository,
			GradeLevelRepository gradeLevelRepository, StudentEnrollmentRepository studentEnrollmentRepository,
			CampusScope campusScope) {
		this.studentEnrollmentRepository = studentEnrollmentRepository;
		this.academicService = academicService;
		this.schoolClassRepository = schoolClassRepository;
		this.academicYearRepository = academicYearRepository;
		this.campusRepository = campusRepository;
		this.gradeLevelRepository = gradeLevelRepository;
		this.campusScope = campusScope;
	}

	@PostMapping
	@RequirePermission("CLASS_MANAGE")
	public SchoolClassResponse create(@Valid @RequestBody CreateSchoolClassRequest request) {
		campusScope.requireCampus(request.campusId(), "No campus with id " + request.campusId());
		AcademicYear academicYear = academicYearRepository.findById(request.academicYearId())
				.orElseThrow(() -> new IllegalArgumentException("No academic year with id " + request.academicYearId()));
		Campus campus = campusRepository.findById(request.campusId())
				.orElseThrow(() -> new IllegalArgumentException("No campus with id " + request.campusId()));
		GradeLevel gradeLevel = gradeLevelRepository.findById(request.gradeLevelId())
				.orElseThrow(() -> new IllegalArgumentException("No grade level with id " + request.gradeLevelId()));

		SchoolClass schoolClass = academicService.createSchoolClass(academicYear, campus, gradeLevel, request.displayName());
		return SchoolClassResponse.from(schoolClass);
	}

	@GetMapping
	public List<SchoolClassResponse> list(@RequestParam(required = false) Long academicYearId,
			@RequestParam(required = false) Long campusId) {
		List<SchoolClass> schoolClasses = schoolClassRepository.findScoped(academicYearId, campusId);
		return schoolClasses.stream().filter(sc -> campusScope.allows(sc.getCampus().getId())).map(SchoolClassResponse::from).toList();
	}

	@PostMapping("/{classId}/status")
	@RequirePermission("CLASS_MANAGE")
	public SchoolClassResponse changeStatus(@PathVariable Long classId, @RequestBody ChangeStatusRequest request) {
		SchoolClass schoolClass = schoolClassRepository.findById(classId)
				.orElseThrow(() -> new IllegalArgumentException("No school class with id " + classId));
		SchoolClassStatus status = EnumParam.parse(SchoolClassStatus.class, request.status());
		if (status == SchoolClassStatus.INACTIVE && studentEnrollmentRepository.existsBySectionSchoolClassIdAndCurrentTrue(classId)) {
			throw new IllegalStateException("Class has students currently enrolled and cannot be deactivated");
		}
		return SchoolClassResponse.from(academicService.changeSchoolClassStatus(schoolClass, status));
	}

	@PatchMapping("/{classId}")
	@RequirePermission("CLASS_MANAGE")
	public SchoolClassResponse update(@PathVariable Long classId, @Valid @RequestBody UpdateSchoolClassRequest request) {
		SchoolClass schoolClass = schoolClassRepository.findById(classId)
				.orElseThrow(() -> new IllegalArgumentException("No school class with id " + classId));
		return SchoolClassResponse.from(academicService.updateSchoolClassDisplayName(schoolClass, request.displayName()));
	}
}
