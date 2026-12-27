package com.operion.performance.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.performance.AppraisalGroupService;
import com.operion.performance.KpiService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Compares colleagues, so even reading it is permission-gated; it is never exposed to guardians. */
@RestController
@RequestMapping("/api/v1/performance")
@RequirePermission("KPI_VIEW")
public class KpiController {

	private static final int DEFAULT_PERIOD_DAYS = 30;

	private final KpiService kpiService;
	private final AppraisalGroupService groupService;

	public KpiController(KpiService kpiService, AppraisalGroupService groupService) {
		this.kpiService = kpiService;
		this.groupService = groupService;
	}

	/** Every group with its metrics, designations and rules; the default group is created on first read when missing. */
	@GetMapping("/groups")
	public List<AppraisalGroupResponse> groups(@RequestParam(required = false) Long campusId) {
		return groupService.list(campusId).stream().map(AppraisalGroupResponse::from).toList();
	}

	@PostMapping("/groups")
	@RequirePermission("KPI_MANAGE")
	public AppraisalGroupResponse createGroup(@Valid @RequestBody AppraisalGroupRequest request) {
		return AppraisalGroupResponse.from(groupService.create(request.toInput()));
	}

	@PutMapping("/groups/{id}")
	@RequirePermission("KPI_MANAGE")
	public AppraisalGroupResponse updateGroup(@PathVariable Long id, @Valid @RequestBody AppraisalGroupRequest request) {
		return AppraisalGroupResponse.from(groupService.update(id, request.toInput()));
	}

	@DeleteMapping("/groups/{id}")
	@RequirePermission("KPI_MANAGE")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteGroup(@PathVariable Long id) {
		groupService.delete(id);
	}

	@GetMapping("/scorecard")
	public ScorecardResponse scorecard(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
			@RequestParam(required = false) Long campusId) {
		LocalDate end = to != null ? to : LocalDate.now();
		LocalDate start = from != null ? from : end.minusDays(DEFAULT_PERIOD_DAYS - 1);
		return ScorecardResponse.from(kpiService.scorecard(start, end, campusId));
	}
}
