package com.operion.payroll.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.payroll.SalaryComponent;
import com.operion.payroll.SalaryComponentRepository;
import com.operion.payroll.SalaryService;
import com.operion.payroll.SalaryStructure;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequirePermission("PAYROLL_VIEW")
public class SalaryController {

	private final SalaryService salaryService;
	private final SalaryComponentRepository componentRepository;
	private final StaffProfileRepository staffProfileRepository;

	public SalaryController(SalaryService salaryService, SalaryComponentRepository componentRepository,
			StaffProfileRepository staffProfileRepository) {
		this.salaryService = salaryService;
		this.componentRepository = componentRepository;
		this.staffProfileRepository = staffProfileRepository;
	}

	@GetMapping("/api/v1/payroll/components")
	public List<SalaryComponentResponse> listComponents() {
		return salaryService.listComponents().stream().map(SalaryComponentResponse::from).toList();
	}

	@PostMapping("/api/v1/payroll/components")
	@RequirePermission("PAYROLL_MANAGE")
	public SalaryComponentResponse createComponent(@Valid @RequestBody CreateSalaryComponentRequest request) {
		return SalaryComponentResponse
				.from(salaryService.createComponent(request.name(), request.type(), request.calculationBasis()));
	}

	@PostMapping("/api/v1/payroll/components/{id}/status")
	@RequirePermission("PAYROLL_MANAGE")
	public SalaryComponentResponse changeComponentStatus(@PathVariable Long id,
			@Valid @RequestBody ChangeSalaryComponentStatusRequest request) {
		return SalaryComponentResponse.from(salaryService.changeComponentStatus(findComponent(id), request.status()));
	}

	/** Newest first; the first row is the structure currently (or next) in force. */
	@GetMapping("/api/v1/hr/staff/{staffId}/salary-structures")
	public List<SalaryStructureResponse> history(@PathVariable Long staffId) {
		findStaff(staffId);
		return salaryService.historyFor(staffId).stream().map(this::toResponse).toList();
	}

	@PostMapping("/api/v1/hr/staff/{staffId}/salary-structures")
	@RequirePermission("PAYROLL_MANAGE")
	public SalaryStructureResponse createStructure(@PathVariable Long staffId,
			@Valid @RequestBody CreateSalaryStructureRequest request) {
		StaffProfile staff = findStaff(staffId);
		List<CreateSalaryStructureRequest.Line> requested = request.lines() == null ? List.of() : request.lines();
		List<SalaryService.LineInput> lines = requested.stream()
				.map(line -> new SalaryService.LineInput(findComponent(line.componentId()), line.value())).toList();
		return toResponse(salaryService.createStructure(staff, request.effectiveFrom(), request.basicAmount(), lines,
				Boolean.TRUE.equals(request.payArrears())));
	}

	/** Active staff for the bulk setup picker, each flagged with whether any salary structure exists yet. */
	@GetMapping("/api/v1/payroll/salary-structures/staff")
	@RequirePermission("PAYROLL_MANAGE")
	public List<StructureStaffResponse> staffForStructures() {
		java.util.Set<Long> withStructure = salaryService.staffIdsWithAnyStructure();
		return staffProfileRepository
				.findByStatusIn(List.of(com.operion.hr.StaffProfileStatus.ACTIVE, com.operion.hr.StaffProfileStatus.ON_LEAVE))
				.stream()
				.map(staff -> new StructureStaffResponse(staff.getId(), staff.getEmployeeCode(),
						(staff.getPerson().getFirstName() + " "
								+ (staff.getPerson().getLastName() == null ? "" : staff.getPerson().getLastName())).trim(),
						withStructure.contains(staff.getId())))
				.sorted(java.util.Comparator.comparing(StructureStaffResponse::name, String.CASE_INSENSITIVE_ORDER)).toList();
	}

	/** One structure for up to 500 staff, all-or-nothing. Never pays arrears. */
	@PostMapping("/api/v1/payroll/salary-structures/bulk")
	@RequirePermission("PAYROLL_MANAGE")
	public BulkSalaryStructureResponse createStructures(@Valid @RequestBody BulkSalaryStructureRequest request) {
		List<Long> ids = request.staffProfileIds().stream().distinct().toList();
		java.util.Map<Long, StaffProfile> found = new java.util.HashMap<>();
		staffProfileRepository.findAllById(ids).forEach(staff -> found.put(staff.getId(), staff));
		List<StaffProfile> staff = new java.util.ArrayList<>();
		for (Long id : ids) {
			StaffProfile member = found.get(id);
			if (member == null) {
				throw new IllegalArgumentException("No staff member with id " + id);
			}
			staff.add(member);
		}
		List<CreateSalaryStructureRequest.Line> requested = request.lines() == null ? List.of() : request.lines();
		List<SalaryService.LineInput> lines = requested.stream()
				.map(line -> new SalaryService.LineInput(findComponent(line.componentId()), line.value())).toList();
		return BulkSalaryStructureResponse.from(salaryService.createStructures(staff, request.effectiveFrom(),
				request.basicAmount(), lines, !Boolean.FALSE.equals(request.skipStaffWithStructure())));
	}

	private SalaryStructureResponse toResponse(SalaryStructure structure) {
		return SalaryStructureResponse.from(structure, salaryService.linesOf(structure));
	}

	private StaffProfile findStaff(Long id) {
		return staffProfileRepository.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("No staff member with id " + id));
	}

	private SalaryComponent findComponent(Long id) {
		return componentRepository.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("No salary component with id " + id));
	}
}
