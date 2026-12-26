package com.operion.payroll.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.payroll.StaffLoan;
import com.operion.payroll.StaffLoanService;
import com.operion.payroll.StaffLoanStatus;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Staff loans and salary advances, recovered through payroll. */
@RestController
@RequestMapping("/api/v1/payroll/loans")
@RequirePermission("PAYROLL_VIEW")
public class StaffLoanController {

	private final StaffLoanService loanService;
	private final StaffProfileRepository staffProfileRepository;

	public StaffLoanController(StaffLoanService loanService, StaffProfileRepository staffProfileRepository) {
		this.loanService = loanService;
		this.staffProfileRepository = staffProfileRepository;
	}

	@GetMapping
	public List<StaffLoanResponse> list(@RequestParam(required = false) Long staffProfileId,
			@RequestParam(required = false) StaffLoanStatus status) {
		return loanService.list(staffProfileId, status).stream().map(loan -> StaffLoanResponse.from(loan, List.of())).toList();
	}

	@GetMapping("/{id}")
	public StaffLoanResponse get(@PathVariable Long id) {
		return detail(find(id));
	}

	@PostMapping
	@RequirePermission("PAYROLL_MANAGE")
	public StaffLoanResponse create(@Valid @RequestBody CreateStaffLoanRequest request) {
		StaffProfile staff = staffProfileRepository.findById(request.staffProfileId())
				.orElseThrow(() -> new IllegalArgumentException("No staff member with id " + request.staffProfileId()));
		return detail(loanService.create(staff, request.loanType(), request.principal(), request.monthlyInstallment(),
				request.startMonth(), request.note()));
	}

	@PostMapping("/{id}/cancel")
	@RequirePermission("PAYROLL_MANAGE")
	public StaffLoanResponse cancel(@PathVariable Long id) {
		return detail(loanService.cancel(find(id)));
	}

	@PostMapping("/{id}/close")
	@RequirePermission("PAYROLL_MANAGE")
	public StaffLoanResponse close(@PathVariable Long id, @Valid @RequestBody CloseStaffLoanRequest request) {
		return detail(loanService.close(find(id), request.note()));
	}

	private StaffLoanResponse detail(StaffLoan loan) {
		return StaffLoanResponse.from(loan, loanService.recoveriesOf(loan));
	}

	private StaffLoan find(Long id) {
		return loanService.find(id).orElseThrow(() -> new IllegalArgumentException("No loan with id " + id));
	}
}
