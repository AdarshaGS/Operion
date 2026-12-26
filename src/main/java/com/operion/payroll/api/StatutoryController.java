package com.operion.payroll.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.authorization.PermissionChecker;
import com.operion.authorization.RequirePermission;
import com.operion.common.TenantContext;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.payroll.StaffStatutoryDetailService;
import com.operion.payroll.StatutoryCalculator;
import com.operion.payroll.StatutorySettingsService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Statutory (PF, ESI, Professional Tax) settings, PT slabs and per-staff statutory details.
 * Settings and slabs change what every payslip deducts, so changing them needs PAYROLL_MANAGE (the people who run payroll;
 * a run still needs PAYROLL_APPROVE to finalize). Staff details: HR_PAYROLL_VIEW reads them (like bank details, PAN included);
 * HR_STAFF_MANAGE or PAYROLL_MANAGE changes them. The list endpoint is PAYROLL_VIEW and always masks PAN.
 */
@RestController
@RequestMapping("/api/v1/payroll")
public class StatutoryController {

	private static final String PAYROLL_FULL_PAN = "HR_PAYROLL_VIEW";

	private final StatutorySettingsService settingsService;
	private final StaffStatutoryDetailService detailService;
	private final StaffProfileRepository staffProfileRepository;
	private final PermissionChecker permissionChecker;

	public StatutoryController(StatutorySettingsService settingsService, StaffStatutoryDetailService detailService,
			StaffProfileRepository staffProfileRepository, PermissionChecker permissionChecker) {
		this.settingsService = settingsService;
		this.detailService = detailService;
		this.staffProfileRepository = staffProfileRepository;
		this.permissionChecker = permissionChecker;
	}

	/** The version in force on {@code asOf} (default: the latest version saved). */
	@GetMapping("/statutory-settings")
	@RequirePermission("PAYROLL_VIEW")
	public StatutorySettingsResponse getSettings(@RequestParam(name = "asOf", required = false) String asOfDate) {
		LocalDate asOf = PayrollRequestParams.asOf(asOfDate);
		return response(settingsService.effectiveAt(asOf == null ? LocalDate.of(9999, 12, 1) : asOf));
	}

	@PutMapping("/statutory-settings")
	@RequirePermission("PAYROLL_MANAGE")
	public StatutorySettingsResponse saveSettings(@Valid @RequestBody SaveStatutorySettingsRequest r) {
		StatutoryCalculator.Settings settings = new StatutoryCalculator.Settings(r.pfEnabled(), r.esiEnabled(), r.ptEnabled(),
				r.pfEmployeeRate(), r.pfEmployerRate(), r.pfWageCeiling(), r.pfCapAtCeiling(), r.esiEmployeeRate(), r.esiEmployerRate(),
				r.esiWageThreshold(), r.ptState());
		return response(settingsService.save(r.effectiveFrom(), settings));
	}

	@GetMapping("/pt-slabs")
	@RequirePermission("PAYROLL_VIEW")
	public PtSlabsResponse getSlabs() {
		String state = settingsService.currentPtState().orElse(null);
		if (state == null) {
			return PtSlabsResponse.of(null, null, List.of());
		}
		LocalDate latest = LocalDate.of(9999, 12, 1);
		return PtSlabsResponse.of(state, settingsService.slabsEffectiveFrom(state, latest), settingsService.slabsFor(state, latest));
	}

	@PutMapping("/pt-slabs")
	@RequirePermission("PAYROLL_MANAGE")
	public PtSlabsResponse saveSlabs(@Valid @RequestBody PtSlabsRequest request) {
		List<StatutoryCalculator.Slab> slabs = request.slabs().stream().map(s -> new StatutoryCalculator.Slab(s.minGross(), s.maxGross(),
				s.monthlyAmount(), s.monthOverride(), s.monthOverrideAmount())).toList();
		List<StatutoryCalculator.Slab> saved = settingsService.saveSlabs(request.effectiveFrom(), slabs);
		return PtSlabsResponse.of(settingsService.currentPtState().orElse(null), request.effectiveFrom(), saved);
	}

	/** Everyone who has statutory details, PAN masked. */
	@GetMapping("/staff-statutory")
	@RequirePermission("PAYROLL_VIEW")
	public List<StaffStatutoryResponse> list() {
		return detailService.list().stream().map(detail -> StaffStatutoryResponse.from(detail, false)).toList();
	}

	@GetMapping("/staff/{staffProfileId}/statutory")
	@RequirePermission("HR_PAYROLL_VIEW")
	public StaffStatutoryResponse getDetail(@PathVariable Long staffProfileId) {
		StaffProfile staff = staffProfileRepository.findById(staffProfileId)
				.orElseThrow(() -> new IllegalArgumentException("No staff member with id " + staffProfileId));
		return detailService.find(staffProfileId).map(detail -> StaffStatutoryResponse.from(detail, true))
				.orElseGet(() -> StaffStatutoryResponse.empty(staff));
	}

	@PutMapping("/staff/{staffProfileId}/statutory")
	@RequirePermission(anyOf = { "HR_STAFF_MANAGE", "PAYROLL_MANAGE" })
	public StaffStatutoryResponse upsertDetail(@PathVariable Long staffProfileId, @Valid @RequestBody UpsertStaffStatutoryRequest r) {
		StaffProfile staff = staffProfileRepository.findById(staffProfileId)
				.orElseThrow(() -> new IllegalArgumentException("No staff member with id " + staffProfileId));
		boolean fullPan = permissionChecker.holdsAny(TenantContext.getActorId(), java.util.Set.of(PAYROLL_FULL_PAN));
		return StaffStatutoryResponse.from(detailService.upsert(staff, r.pan(), r.clearPan(), r.uan(), r.clearUan(), r.esiNumber(),
				r.clearEsiNumber(), r.pfOptOut(), r.taxRegime(), r.oldRegimeAnnualDeclared()), fullPan);
	}

	private StatutorySettingsResponse response(StatutorySettingsService.Effective effective) {
		return StatutorySettingsResponse.from(effective, settingsService.defaultStates(), settingsService.versions());
	}
}
