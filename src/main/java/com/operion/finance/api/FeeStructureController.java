package com.operion.finance.api;

import java.util.List;

import com.operion.authorization.PermissionChecker;
import com.operion.authorization.RequirePermission;
import com.operion.common.TenantContext;
import com.operion.common.imports.ImportRowResult;
import com.operion.finance.FeeCategory;
import com.operion.finance.FeeCategoryRepository;
import com.operion.finance.FeeApplyService;
import com.operion.finance.FeeApplyService.ApplyRequest;
import com.operion.finance.FeeApplyService.ApplyResult;
import com.operion.finance.FeeService;
import com.operion.finance.FeeService.InstallmentInput;
import com.operion.finance.FeeStructure;
import com.operion.finance.FeeStructureGroup;
import com.operion.finance.FeeStructureGroupRepository;
import com.operion.finance.FeeStructureImportService;
import com.operion.finance.FeeStructureInstallmentRepository;
import com.operion.finance.FeeStructureRepository;
import com.operion.finance.PaymentFrequency;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/fees/structures")
@RequirePermission("FEE_VIEW")
public class FeeStructureController {

	private final FeeService feeService;
	private final FeeStructureRepository feeStructureRepository;
	private final FeeStructureInstallmentRepository feeStructureInstallmentRepository;
	private final FeeStructureGroupRepository feeStructureGroupRepository;
	private final FeeCategoryRepository feeCategoryRepository;
	private final FeeStructureImportService feeStructureImportService;
	private final FeeApplyService feeApplyService;
	private final PermissionChecker permissionChecker;

	public FeeStructureController(FeeService feeService, FeeStructureRepository feeStructureRepository,
			FeeStructureInstallmentRepository feeStructureInstallmentRepository, FeeStructureGroupRepository feeStructureGroupRepository,
			FeeCategoryRepository feeCategoryRepository, FeeStructureImportService feeStructureImportService,
			FeeApplyService feeApplyService, PermissionChecker permissionChecker) {
		this.feeService = feeService;
		this.feeStructureRepository = feeStructureRepository;
		this.feeStructureInstallmentRepository = feeStructureInstallmentRepository;
		this.feeStructureGroupRepository = feeStructureGroupRepository;
		this.feeCategoryRepository = feeCategoryRepository;
		this.feeStructureImportService = feeStructureImportService;
		this.feeApplyService = feeApplyService;
		this.permissionChecker = permissionChecker;
	}

	@PostMapping
	@RequirePermission("FEE_STRUCTURE_MANAGE")
	public FeeStructureResponse create(@RequestBody CreateFeeStructureRequest request) {
		RequestChecks.required(request.feeStructureGroupId(), "feeStructureGroupId");
		RequestChecks.required(request.feeCategoryId(), "feeCategoryId");
		RequestChecks.required(request.amount(), "amount");
		RequestChecks.required(request.installments(), "installments");
		FeeStructureGroup feeStructureGroup = feeStructureGroupRepository.findById(request.feeStructureGroupId())
				.orElseThrow(() -> new IllegalArgumentException("No fee structure group with id " + request.feeStructureGroupId()));
		FeeCategory feeCategory = feeCategoryRepository.findById(request.feeCategoryId())
				.orElseThrow(() -> new IllegalArgumentException("No fee category with id " + request.feeCategoryId()));

		List<InstallmentInput> installments = request.installments().stream()
				.map(entry -> new InstallmentInput(entry.installmentNumber(), entry.dueDate(), entry.amount()))
				.toList();

		FeeStructure structure = feeService.createFeeStructure(feeStructureGroup, feeCategory, request.amount(), installments,
				request.paymentFrequency() == null ? PaymentFrequency.MONTHLY : request.paymentFrequency(), request.oneShotDiscountAmount());
		return toResponse(structure);
	}

	/** Adds a fee for everyone, chosen classes or chosen students; dryRun only reports what would be charged. */
	@PostMapping("/apply")
	@RequirePermission("FEE_STRUCTURE_MANAGE")
	public ApplyResult apply(@RequestBody ApplyRequest request) {
		permissionChecker.requireAll(TenantContext.getActorId(), List.of("FEE_STRUCTURE_MANAGE", "FEE_ASSIGNMENT_MANAGE", "FEE_INVOICE_MANAGE"),
				"Adding a fee needs permission to manage fee structures, assign fees and generate invoices");
		return feeApplyService.apply(request);
	}

	@GetMapping
	public List<FeeStructureResponse> list(@RequestParam Long feeStructureGroupId) {
		return feeStructureRepository.findByFeeStructureGroupId(feeStructureGroupId).stream()
				.map(this::toResponse)
				.toList();
	}

	@GetMapping("/{structureId}")
	public FeeStructureResponse get(@PathVariable Long structureId) {
		FeeStructure structure = feeStructureRepository.findById(structureId)
				.orElseThrow(() -> new IllegalArgumentException("No fee structure with id " + structureId));
		return toResponse(structure);
	}

	private FeeStructureResponse toResponse(FeeStructure structure) {
		return FeeStructureResponse.from(structure, feeStructureInstallmentRepository.findByFeeStructureIdOrderByInstallmentNumber(structure.getId()));
	}

	/** Bulk setup from a .csv/.xlsx upload - both the FeeStructureGroup and FeeCategory a
	 * row references must already exist (see FeeStructureRowImportService); only the
	 * FeeStructure itself is created. validateOnly=true resolves/checks everything without
	 * persisting, for the upload dialog's preview step. */
	@PostMapping("/import")
	@RequirePermission("FEE_STRUCTURE_MANAGE")
	public List<ImportRowResult> importFile(@RequestParam("file") MultipartFile file,
			@RequestParam(defaultValue = "false") boolean validateOnly) {
		return feeStructureImportService.importFile(file, validateOnly);
	}

	@GetMapping("/export")
	public List<FeeStructureExportResponse> export() {
		return feeStructureRepository.findAll().stream().map(FeeStructureExportResponse::from).toList();
	}
}
