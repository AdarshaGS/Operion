package com.operion.student.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.common.EnumParam;
import com.operion.common.TenantContext;
import com.operion.student.Student;
import com.operion.student.StudentRepository;
import com.operion.student.StudentSuspension;
import com.operion.student.StudentSuspensionKind;
import com.operion.student.StudentSuspensionRepository;
import com.operion.student.StudentSuspensionService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/students/{studentId}/suspensions")
@RequirePermission("STUDENT_VIEW")
public class StudentSuspensionController {

	private final StudentSuspensionService service;
	private final StudentRepository studentRepository;
	private final StudentSuspensionRepository repository;

	public StudentSuspensionController(
			StudentSuspensionService service, StudentRepository studentRepository, StudentSuspensionRepository repository) {
		this.service = service;
		this.studentRepository = studentRepository;
		this.repository = repository;
	}

	@GetMapping
	public List<StudentSuspensionResponse> list(@PathVariable Long studentId) {
		findStudent(studentId);
		return service.history(studentId).stream().map(StudentSuspensionResponse::from).toList();
	}

	/** The record covering today, or 204 if the student is not currently suspended / on leave. */
	@GetMapping("/active")
	public ResponseEntity<StudentSuspensionResponse> active(@PathVariable Long studentId) {
		findStudent(studentId);
		return service.activeOn(studentId, LocalDate.now())
				.map(s -> ResponseEntity.ok(StudentSuspensionResponse.from(s)))
				.orElseGet(() -> ResponseEntity.noContent().build());
	}

	@PostMapping
	@RequirePermission("STUDENT_SUSPEND")
	public StudentSuspensionResponse record(@PathVariable Long studentId, @Valid @RequestBody RecordSuspensionRequest request) {
		Student student = findStudent(studentId);
		return StudentSuspensionResponse.from(service.record(student,
				EnumParam.parse(StudentSuspensionKind.class, request.kind()), request.fromDate(), request.toDate(),
				request.reason(), TenantContext.getActorId()));
	}

	@PostMapping("/{suspensionId}/end")
	@RequirePermission("STUDENT_SUSPEND")
	public StudentSuspensionResponse end(@PathVariable Long studentId, @PathVariable Long suspensionId,
			@Valid @RequestBody EndSuspensionRequest request) {
		StudentSuspension suspension = repository.findById(suspensionId)
				.filter(s -> s.getStudent().getId().equals(studentId))
				.orElseThrow(() -> new IllegalArgumentException("No suspension " + suspensionId + " for student " + studentId));
		return StudentSuspensionResponse.from(service.end(suspension, request.endedOn()));
	}

	private Student findStudent(Long studentId) {
		return studentRepository.findById(studentId)
				.orElseThrow(() -> new IllegalArgumentException("No student with id " + studentId));
	}
}
