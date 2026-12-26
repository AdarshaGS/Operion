package com.operion.student.api;

import com.operion.authorization.RequirePermission;
import com.operion.student.StudentAdmissionFeeRecordService;
import com.operion.student.StudentAdmissionFeeRecordService.AdmissionFeeRecord;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Read-only: the admission fee noted on the applicant a student was admitted from (for records only; the real
 * charge is the fee-clearance flow). Financial data, so it needs the fee-view permission, not just STUDENT_VIEW. */
@RestController
@RequestMapping("/api/v1/students/{studentId}/admission-fee-record")
@RequirePermission("FEE_VIEW")
public class StudentAdmissionFeeRecordController {

	private final StudentAdmissionFeeRecordService service;

	public StudentAdmissionFeeRecordController(StudentAdmissionFeeRecordService service) {
		this.service = service;
	}

	@GetMapping
	public AdmissionFeeRecord get(@PathVariable Long studentId) {
		return service.get(studentId);
	}
}
