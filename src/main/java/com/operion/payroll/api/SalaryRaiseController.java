package com.operion.payroll.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.payroll.SalaryRaiseService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Raising salaries of many staff at once, not tied to an appraisal. */
@RestController
@RequestMapping("/api/v1/payroll/salary-structures")
@RequirePermission("PAYROLL_MANAGE")
public class SalaryRaiseController {

	private final SalaryRaiseService service;

	public SalaryRaiseController(SalaryRaiseService service) {
		this.service = service;
	}

	@GetMapping("/raise-candidates")
	public List<RaiseCandidateResponse> candidates(@RequestParam(required = false) Long campusId) {
		return service.candidates(campusId).stream().map(RaiseCandidateResponse::from).toList();
	}

	@PostMapping("/bulk-raise")
	public RaiseAppliedResponse bulkRaise(@Valid @RequestBody SalaryRaiseRequest request) {
		List<SalaryRaiseService.Item> items = request.raises().stream()
				.map(r -> new SalaryRaiseService.Item(r.staffProfileId(), r.currentBasic(), r.newBasic())).toList();
		return new RaiseAppliedResponse(service.applyGeneral(items, request.effectiveFrom(), Boolean.TRUE.equals(request.payArrears())));
	}
}
