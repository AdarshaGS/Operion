package com.operion.examination.api;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.operion.authorization.RequirePermission;
import com.operion.examination.SectionResultLock;
import com.operion.examination.YearResult;
import com.operion.examination.YearResultService;
import com.operion.student.Student;
import com.operion.student.StudentRepository;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Year-level results per section: compute, review/override, finalise (locks marks) and reopen. */
@RestController
@RequestMapping("/api/v1/year-results")
@RequirePermission("REPORT_CARD_PUBLISH")
public class YearResultController {

	private final YearResultService yearResultService;
	private final StudentRepository studentRepository;

	public YearResultController(YearResultService yearResultService, StudentRepository studentRepository) {
		this.yearResultService = yearResultService;
		this.studentRepository = studentRepository;
	}

	@PostMapping("/sections/{sectionId}/compute")
	public SectionYearResultsResponse compute(@PathVariable Long sectionId, @RequestParam Long academicYearId) {
		return toResponse(sectionId, academicYearId, yearResultService.compute(sectionId, academicYearId));
	}

	@GetMapping("/sections/{sectionId}")
	public SectionYearResultsResponse get(@PathVariable Long sectionId, @RequestParam Long academicYearId) {
		return toResponse(sectionId, academicYearId, yearResultService.get(sectionId, academicYearId));
	}

	@PutMapping("/{id}/override")
	@RequirePermission("YEAR_RESULT_OVERRIDE")
	public YearResultResponse override(@PathVariable Long id, @Valid @RequestBody OverrideYearResultRequest request) {
		YearResult saved = yearResultService.override(id, request.outcome(), request.reason());
		return YearResultResponse.from(saved, studentRepository.findById(saved.getStudentId()).orElse(null));
	}

	@PostMapping("/sections/{sectionId}/finalise")
	public SectionYearResultsResponse finalise(@PathVariable Long sectionId, @RequestParam Long academicYearId) {
		yearResultService.finalise(sectionId, academicYearId);
		return toResponse(sectionId, academicYearId, yearResultService.get(sectionId, academicYearId));
	}

	@PostMapping("/sections/{sectionId}/unfinalise")
	@RequirePermission("YEAR_RESULT_UNFINALISE")
	public SectionYearResultsResponse unfinalise(@PathVariable Long sectionId, @RequestParam Long academicYearId,
			@Valid @RequestBody UnfinaliseYearResultsRequest request) {
		yearResultService.unfinalise(sectionId, academicYearId, request.reason());
		return toResponse(sectionId, academicYearId, yearResultService.get(sectionId, academicYearId));
	}

	private SectionYearResultsResponse toResponse(Long sectionId, Long academicYearId, YearResultService.SectionResults results) {
		Map<Long, Student> students = new HashMap<>();
		studentRepository.findAllById(results.results().stream().map(YearResult::getStudentId).toList())
				.forEach(s -> students.put(s.getId(), s));
		List<YearResultResponse> rows = results.results().stream()
				.map(r -> YearResultResponse.from(r, students.get(r.getStudentId()))).toList();
		SectionResultLock lock = results.lock().orElse(null);
		return SectionYearResultsResponse.of(sectionId, academicYearId, lock, rows);
	}
}
