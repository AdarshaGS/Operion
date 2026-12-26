package com.operion.academic.api;

import java.util.List;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.operion.academic.AcademicTermService;
import com.operion.authorization.RequirePermission;

import jakarta.validation.Valid;

/** Same permission as managing the academic year itself; listing is open like the year listing. */
@RestController
@RequestMapping("/api/v1/academic-years/{yearId}/terms")
public class AcademicTermController {

	private final AcademicTermService termService;

	public AcademicTermController(AcademicTermService termService) {
		this.termService = termService;
	}

	@GetMapping
	public List<AcademicTermResponse> list(@PathVariable Long yearId) {
		return termService.list(yearId).stream().map(AcademicTermResponse::from).toList();
	}

	@PostMapping
	@RequirePermission("ORGANISATION_MANAGE")
	public AcademicTermResponse create(@PathVariable Long yearId, @Valid @RequestBody AcademicTermRequest request) {
		return AcademicTermResponse.from(termService.create(yearId, request.name(), request.sequenceNo(), request.startDate(), request.endDate()));
	}

	@PutMapping("/{termId}")
	@RequirePermission("ORGANISATION_MANAGE")
	public AcademicTermResponse update(@PathVariable Long yearId, @PathVariable Long termId, @Valid @RequestBody AcademicTermRequest request) {
		return AcademicTermResponse.from(
				termService.update(yearId, termId, request.name(), request.sequenceNo(), request.startDate(), request.endDate()));
	}

	@DeleteMapping("/{termId}")
	@RequirePermission("ORGANISATION_MANAGE")
	public void delete(@PathVariable Long yearId, @PathVariable Long termId) {
		termService.delete(yearId, termId);
	}
}
