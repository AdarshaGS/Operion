package com.operion.billing;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import com.operion.billing.api.SavePricingModelRequest;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.common.persistence.PlatformTransactional;
import com.operion.platform.PlatformAdmin;
import com.operion.platform.PlatformAdminRepository;
import org.springframework.stereotype.Service;

/** Platform-level pricing model. Versions are immutable: a save always inserts version = max + 1. */
@Service
public class PricingModelService {

	private static final int MAX_SLABS = 10;
	private static final int MAX_NOTES = 10;
	private static final int MAX_NOTE_LENGTH = 300;
	private static final int MAX_LABEL_LENGTH = 50;

	private final PricingModelRepository pricingModelRepository;
	private final PlatformAdminRepository platformAdminRepository;

	public PricingModelService(PricingModelRepository pricingModelRepository, PlatformAdminRepository platformAdminRepository) {
		this.pricingModelRepository = pricingModelRepository;
		this.platformAdminRepository = platformAdminRepository;
	}

	@PlatformTransactional(readOnly = true)
	public PricingModel current() {
		return pricingModelRepository.findTopByOrderByVersionDesc()
				.orElseThrow(() -> new IllegalStateException("No pricing model has been configured"));
	}

	@PlatformTransactional(readOnly = true)
	public List<PricingModel> history() {
		return pricingModelRepository.findAllByOrderByVersionDesc();
	}

	/** Email of the platform admin who saved the model, or null if unknown. */
	@PlatformTransactional(readOnly = true)
	public String createdByEmail(PricingModel model) {
		Long adminId = model.getCreatedByPlatformAdminId();
		return adminId == null ? null : platformAdminRepository.findById(adminId).map(PlatformAdmin::getEmail).orElse(null);
	}

	@PlatformTransactional
	public PricingModel save(SavePricingModelRequest request) {
		PricingCalculationMethod method = parseMethod(request.calculationMethod());
		if (request.minimumAnnualPrice() == null || request.minimumAnnualPrice().signum() < 0) {
			throw new InvalidRequestException("Minimum annual price must be 0 or more");
		}
		if (request.termsPerYear() == null || request.termsPerYear() < 1 || request.termsPerYear() > 12) {
			throw new InvalidRequestException("Terms per year must be between 1 and 12");
		}
		List<PricingModelSlab> slabs = validatedSlabs(request.slabs());
		String notes = validatedNotes(request.notes());

		int nextVersion = pricingModelRepository.findTopByOrderByVersionDesc().map(m -> m.getVersion() + 1).orElse(1);
		// TenantContext's actor slot carries the platform admin id (set by PlatformAuthenticationInterceptor).
		Long adminId = TenantContext.getActorId();
		return pricingModelRepository.save(new PricingModel(nextVersion, method, request.minimumAnnualPrice(), request.termsPerYear(),
				notes, adminId, slabs));
	}

	private PricingCalculationMethod parseMethod(String value) {
		try {
			return PricingCalculationMethod.valueOf(value == null ? "" : value);
		} catch (IllegalArgumentException e) {
			throw new InvalidRequestException("Calculation method must be WHOLE_SCHOOL or PER_BAND");
		}
	}

	private List<PricingModelSlab> validatedSlabs(List<SavePricingModelRequest.Slab> input) {
		if (input == null || input.isEmpty() || input.size() > MAX_SLABS) {
			throw new InvalidRequestException("A pricing model needs between 1 and " + MAX_SLABS + " slabs");
		}
		List<PricingModelSlab> slabs = new ArrayList<>();
		Integer previousMax = null;
		for (int i = 0; i < input.size(); i++) {
			SavePricingModelRequest.Slab s = input.get(i);
			int n = i + 1;
			boolean last = i == input.size() - 1;
			if (s == null || s.label() == null || s.label().isBlank()) {
				throw new InvalidRequestException("Slab " + n + ": label is required");
			}
			if (s.label().trim().length() > MAX_LABEL_LENGTH) {
				throw new InvalidRequestException("Slab " + n + ": label must be at most " + MAX_LABEL_LENGTH + " characters");
			}
			if (s.perStudentPerMonth() == null || s.perStudentPerMonth().signum() < 0) {
				throw new InvalidRequestException("Slab " + n + ": per-student monthly price must be 0 or more");
			}
			if (s.setupFee() == null || s.setupFee().signum() < 0) {
				throw new InvalidRequestException("Slab " + n + ": setup fee must be 0 or more");
			}
			if (s.minStudents() == null) {
				throw new InvalidRequestException("Slab " + n + ": minimum students is required");
			}
			int expectedMin = previousMax == null ? 1 : previousMax + 1;
			if (s.minStudents() != expectedMin) {
				throw new InvalidRequestException("Slab " + n + ": minimum students must be " + expectedMin
						+ (i == 0 ? " (the first slab starts at 1)" : " (one more than the previous slab's maximum)"));
			}
			if (last) {
				if (s.maxStudents() != null) {
					throw new InvalidRequestException("Slab " + n + ": the last slab must be open-ended (no maximum students)");
				}
			} else {
				if (s.maxStudents() == null) {
					throw new InvalidRequestException("Slab " + n + ": only the last slab may be open-ended");
				}
				if (s.maxStudents() < s.minStudents()) {
					throw new InvalidRequestException("Slab " + n + ": maximum students must be at least the minimum");
				}
			}
			previousMax = s.maxStudents();
			slabs.add(new PricingModelSlab(n, s.label().trim(), s.minStudents(), s.maxStudents(), s.perStudentPerMonth(), s.setupFee()));
		}
		return slabs;
	}

	private String validatedNotes(List<String> input) {
		List<String> lines = new ArrayList<>();
		if (input != null) {
			for (String line : input) {
				if (line != null && !line.isBlank()) {
					String trimmed = line.trim();
					if (trimmed.length() > MAX_NOTE_LENGTH) {
						throw new InvalidRequestException("Each note must be at most " + MAX_NOTE_LENGTH + " characters");
					}
					lines.add(trimmed);
				}
			}
		}
		if (lines.size() > MAX_NOTES) {
			throw new InvalidRequestException("At most " + MAX_NOTES + " notes are allowed");
		}
		return String.join("\n", lines);
	}
}
