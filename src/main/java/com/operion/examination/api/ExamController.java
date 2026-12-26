package com.operion.examination.api;

import java.util.List;

import com.operion.academic.AcademicTerm;
import com.operion.academic.AcademicTermRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.authorization.RequirePermission;
import com.operion.examination.Exam;
import com.operion.examination.ExamRepository;
import com.operion.examination.ExamSchedule;
import com.operion.examination.ExamScheduleRepository;
import com.operion.examination.ExamType;
import com.operion.examination.ExaminationService;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.common.EnumParam;
import com.operion.common.InvalidRequestException;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/examinations/exams")
@RequirePermission("EXAM_VIEW")
public class ExamController {

	private final ExaminationService examinationService;
	private final ExamRepository examRepository;
	private final ExamScheduleRepository examScheduleRepository;
	private final AcademicYearRepository academicYearRepository;
	private final SchoolClassRepository schoolClassRepository;
	private final SectionRepository sectionRepository;
	private final SubjectRepository subjectRepository;
	private final AcademicTermRepository academicTermRepository;

	public ExamController(ExaminationService examinationService, ExamRepository examRepository,
			ExamScheduleRepository examScheduleRepository, AcademicYearRepository academicYearRepository,
			SchoolClassRepository schoolClassRepository, SectionRepository sectionRepository, SubjectRepository subjectRepository,
			AcademicTermRepository academicTermRepository) {
		this.examinationService = examinationService;
		this.examRepository = examRepository;
		this.examScheduleRepository = examScheduleRepository;
		this.academicYearRepository = academicYearRepository;
		this.schoolClassRepository = schoolClassRepository;
		this.sectionRepository = sectionRepository;
		this.subjectRepository = subjectRepository;
		this.academicTermRepository = academicTermRepository;
	}

	@PostMapping
	@RequirePermission("EXAM_MANAGE")
	public ExamResponse create(@Valid @RequestBody CreateExamRequest request) {
		AcademicYear academicYear = academicYearRepository.findById(request.academicYearId())
				.orElseThrow(() -> new IllegalArgumentException("No academic year with id " + request.academicYearId()));

		AcademicTerm term = request.termId() == null ? null : academicTermRepository.findById(request.termId())
				.orElseThrow(() -> new IllegalArgumentException("No term with id " + request.termId()));
		Exam exam = examinationService.createExam(academicYear, request.name(), EnumParam.parse(ExamType.class, request.examType()), term);
		return ExamResponse.from(exam);
	}

	@GetMapping
	public List<ExamResponse> list(@RequestParam Long academicYearId) {
		return examRepository.findByAcademicYearId(academicYearId).stream().map(ExamResponse::from).toList();
	}

	@GetMapping("/{examId}")
	public ExamResponse get(@PathVariable Long examId) {
		return ExamResponse.from(findExam(examId));
	}

	@PostMapping("/{examId}/schedules")
	@RequirePermission("EXAM_MANAGE")
	public ExamScheduleResponse addSchedule(@PathVariable Long examId, @Valid @RequestBody CreateExamScheduleRequest request) {
		Exam exam = findExam(examId);
		SchoolClass schoolClass = schoolClassRepository.findById(request.schoolClassId())
				.orElseThrow(() -> new IllegalArgumentException("No school class with id " + request.schoolClassId()));
		Section section = request.sectionId() == null ? null : sectionRepository.findById(request.sectionId())
				.orElseThrow(() -> new IllegalArgumentException("No section with id " + request.sectionId()));
		Subject subject = subjectRepository.findById(request.subjectId())
				.orElseThrow(() -> new IllegalArgumentException("No subject with id " + request.subjectId()));
		requireConsistentSchedule(exam, schoolClass, section, request);

		ExamSchedule schedule = examinationService.addSchedule(
				exam, schoolClass, section, subject, request.examDate(), request.maxMarks(), request.passMarks());
		return ExamScheduleResponse.from(schedule);
	}

	@GetMapping("/{examId}/schedules")
	public List<ExamScheduleResponse> listSchedules(@PathVariable Long examId) {
		findExam(examId);
		return examScheduleRepository.findByExamId(examId).stream().map(ExamScheduleResponse::from).toList();
	}

	private void requireConsistentSchedule(Exam exam, SchoolClass schoolClass, Section section, CreateExamScheduleRequest request) {
		if (request.passMarks() > request.maxMarks()) {
			throw new InvalidRequestException("Pass marks cannot be more than the maximum marks");
		}
		AcademicYear year = exam.getAcademicYear();
		if (!schoolClass.getAcademicYear().getId().equals(year.getId())) {
			throw new InvalidRequestException("Class " + schoolClass.getId() + " belongs to a different academic year than this exam");
		}
		if (section != null && !section.getSchoolClass().getId().equals(schoolClass.getId())) {
			throw new InvalidRequestException("Section " + section.getId() + " does not belong to class " + schoolClass.getId());
		}
		if (request.examDate().isBefore(year.getStartDate()) || request.examDate().isAfter(year.getEndDate())) {
			throw new InvalidRequestException("The exam date must fall within the academic year " + year.getName()
					+ " (" + year.getStartDate() + " to " + year.getEndDate() + ")");
		}
	}

	private Exam findExam(Long examId) {
		return examRepository.findById(examId).orElseThrow(() -> new IllegalArgumentException("No exam with id " + examId));
	}
}
