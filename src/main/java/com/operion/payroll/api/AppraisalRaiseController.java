package com.operion.payroll.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.payroll.AppraisalRaiseService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Confirming salary raises for people after an appraisal cycle has closed. */
@RestController
@RequestMapping("/api/v1/payroll/appraisal-raises")
@RequirePermission("PAYROLL_MANAGE")
public class AppraisalRaiseController {

	private final AppraisalRaiseService service;

	public AppraisalRaiseController(AppraisalRaiseService service) {
		this.service = service;
	}

	@GetMapping
	public AppraisalRaiseResponse view(@RequestParam Long cycleId, @RequestParam Long personId) {
		return AppraisalRaiseResponse.from(service.view(cycleId, personId));
	}

	@GetMapping("/candidates")
	public AppraisalRaiseResponse.Candidates candidates(@RequestParam Long cycleId, @RequestParam(required = false) Long campusId) {
		return AppraisalRaiseResponse.from(service.candidates(cycleId, campusId));
	}

	@PostMapping
	public RaiseAppliedResponse apply(@Valid @RequestBody AppraisalRaiseRequest request) {
		List<AppraisalRaiseService.Row> rows = request.raises().stream()
				.map(r -> new AppraisalRaiseService.Row(r.personId(), r.currentBasic(), r.newBasic(), r.overrideReason())).toList();
		return new RaiseAppliedResponse(service.apply(request.cycleId(), request.effectiveFrom(), Boolean.TRUE.equals(request.payArrears()), rows));
	}
}
