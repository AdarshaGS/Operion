package com.operion.billing.pricing;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import com.operion.audit.AuditLogService;
import com.operion.billing.PlatformCompanyProfile;
import com.operion.billing.PlatformCompanyProfileRepository;
import com.operion.billing.pricing.PriceCalculator.Quote;
import com.operion.common.InvalidRequestException;
import com.operion.common.StaleUpdateException;
import com.operion.common.TenantContext;
import com.operion.common.persistence.PlatformTransactional;
import com.operion.modules.AppModule;
import com.operion.platform.PlatformAdmin;
import com.operion.platform.PlatformAdminRepository;
import org.springframework.stereotype.Service;

/** The platform price list: immutable published versions of packs, slabs and quote terms. Operator-owned, platform-wide. */
@Service
public class PriceListService {

	static final String ENTITY = "PriceList";

	private static final Pattern PACK_CODE = Pattern.compile("^[A-Z][A-Z0-9_]{1,29}$");
	private static final Set<Integer> TERMS = Set.of(1, 2, 3, 4, 6, 12);
	private static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000");
	private static final BigDecimal MAX_PACK_PRICE = new BigDecimal("100000");
	private static final int MAX_PACKS = 10;
	private static final int MAX_SLABS = 5;

	public record PackInput(String code, String name, String description, boolean core, BigDecimal pricePerStudentPerYear, Integer sortOrder,
			List<String> modules) {
	}

	public record SlabInput(Integer minStudents, BigDecimal discountPercent) {
	}

	public record PublishPriceListCommand(Integer basedOnVersion, BigDecimal minimumAnnualAmount, BigDecimal setupFee, Integer termsPerYear,
			String quoteTerms, String changeNote, List<PackInput> packs, List<SlabInput> discountSlabs) {
	}

	private final PriceListRepository repository;
	private final PlatformAdminRepository platformAdminRepository;
	private final PlatformCompanyProfileRepository companyProfileRepository;
	private final AuditLogService auditLogService;
	private final Clock clock;

	public PriceListService(PriceListRepository repository, PlatformAdminRepository platformAdminRepository,
			PlatformCompanyProfileRepository companyProfileRepository, AuditLogService auditLogService, Clock clock) {
		this.repository = repository;
		this.platformAdminRepository = platformAdminRepository;
		this.companyProfileRepository = companyProfileRepository;
		this.auditLogService = auditLogService;
		this.clock = clock;
	}

	@PlatformTransactional(readOnly = true)
	public PriceList current() {
		return repository.findTopByOrderByListVersionDesc().orElseThrow(() -> new IllegalArgumentException("No price list published"));
	}

	@PlatformTransactional(readOnly = true)
	public List<PriceList> history() {
		return repository.findAllByOrderByListVersionDesc();
	}

	@PlatformTransactional(readOnly = true)
	public PriceList get(int listVersion) {
		return repository.findByListVersion(listVersion)
				.orElseThrow(() -> new IllegalArgumentException("Price list version " + listVersion + " not found"));
	}

	/** Email of the platform admin who published the list, or null if unknown. */
	@PlatformTransactional(readOnly = true)
	public String publishedByEmail(PriceList list) {
		Long adminId = list.getPublishedByPlatformAdminId();
		return adminId == null ? null : platformAdminRepository.findById(adminId).map(PlatformAdmin::getEmail).orElse(null);
	}

	/** The GST rate shown next to public prices: the company profile default, 18 if no profile exists yet. */
	@PlatformTransactional(readOnly = true)
	public BigDecimal defaultGstRate() {
		return companyProfileRepository.findFirstByOrderByIdAsc().map(PlatformCompanyProfile::getDefaultGstRate)
				.orElse(new BigDecimal("18.00"));
	}

	@PlatformTransactional(readOnly = true)
	public Quote quote(Integer listVersion, Set<String> packCodes, int students, BigDecimal discountOverride) {
		PriceList list = listVersion == null ? current() : get(listVersion);
		return PriceCalculator.quote(list, packCodes, students, discountOverride);
	}

	@PlatformTransactional
	public PriceList publish(PublishPriceListCommand command) {
		if (command == null) {
			throw new InvalidRequestException("Price list is required");
		}
		PriceList latest = repository.findTopByOrderByListVersionDesc().orElse(null);
		int currentVersion = latest == null ? 0 : latest.getListVersion();
		if (command.basedOnVersion() == null) {
			throw new InvalidRequestException("basedOnVersion is required");
		}
		if (command.basedOnVersion() != currentVersion) {
			throw new StaleUpdateException(
					"The price list changed since you opened it (now version " + currentVersion + "). Reload and try again.");
		}
		validateAmount(command.minimumAnnualAmount(), "Minimum annual amount", MAX_AMOUNT);
		validateAmount(command.setupFee(), "Setup fee", MAX_AMOUNT);
		if (command.termsPerYear() == null || !TERMS.contains(command.termsPerYear())) {
			throw new InvalidRequestException("Terms per year must be one of 1, 2, 3, 4, 6 or 12");
		}
		String quoteTerms = command.quoteTerms() == null ? "" : command.quoteTerms().trim();
		if (quoteTerms.isEmpty() || quoteTerms.length() > 2000) {
			throw new InvalidRequestException("Quote terms must be 1 to 2000 characters");
		}
		String changeNote = command.changeNote() == null || command.changeNote().isBlank() ? null : command.changeNote().trim();
		if (changeNote != null && changeNote.length() > 300) {
			throw new InvalidRequestException("Change note must be at most 300 characters");
		}
		List<PriceListPack> packs = validatedPacks(command.packs());
		List<PriceList.DiscountSlab> slabs = validatedSlabs(command.discountSlabs());

		int nextVersion = currentVersion + 1;
		// TenantContext's actor slot carries the platform admin id (set by PlatformAuthenticationInterceptor).
		PriceList saved = repository.save(new PriceList(nextVersion, command.minimumAnnualAmount(), command.setupFee(),
				command.termsPerYear(), quoteTerms, changeNote, clock.instant(), TenantContext.getActorId(), packs, slabs));
		audit(saved.getId(), "PUBLISH", currentVersion, nextVersion);
		return saved;
	}

	private List<PriceListPack> validatedPacks(List<PackInput> input) {
		if (input == null || input.isEmpty() || input.size() > MAX_PACKS) {
			throw new InvalidRequestException("A price list needs between 1 and " + MAX_PACKS + " packs");
		}
		if (input.stream().filter(p -> p != null && p.core()).count() != 1) {
			throw new InvalidRequestException("Exactly one pack must be the core pack");
		}
		Set<String> codes = new HashSet<>();
		Map<AppModule, String> owner = new java.util.EnumMap<>(AppModule.class);
		Map<String, Set<AppModule>> modulesByPack = new java.util.LinkedHashMap<>();
		List<PriceListPack> packs = new ArrayList<>();
		int position = 0;
		for (PackInput p : input) {
			position++;
			if (p == null || p.code() == null || !PACK_CODE.matcher(p.code()).matches()) {
				throw new InvalidRequestException("Pack " + position + ": code must be 2 to 30 characters, A-Z, 0-9 and underscore, starting with a letter");
			}
			if (!codes.add(p.code())) {
				throw new InvalidRequestException("Duplicate pack code " + p.code());
			}
			String name = p.name() == null ? "" : p.name().trim();
			if (name.isEmpty() || name.length() > 100) {
				throw new InvalidRequestException("Pack " + p.code() + ": name must be 1 to 100 characters");
			}
			String description = p.description() == null || p.description().isBlank() ? null : p.description().trim();
			if (description != null && description.length() > 300) {
				throw new InvalidRequestException("Pack " + p.code() + ": description must be at most 300 characters");
			}
			validateAmount(p.pricePerStudentPerYear(), "Pack " + p.code() + ": price", MAX_PACK_PRICE);
			Set<AppModule> modules = EnumSet.noneOf(AppModule.class);
			for (String moduleCode : p.modules() == null ? List.<String>of() : p.modules()) {
				AppModule module = AppModule.fromCode(moduleCode)
						.orElseThrow(() -> new InvalidRequestException("Unknown module: " + moduleCode));
				String previous = owner.put(module, p.code());
				if (previous != null) {
					throw new InvalidRequestException("Module " + module.name() + " is in more than one pack (" + previous + ", " + p.code() + ")");
				}
				modules.add(module);
			}
			modulesByPack.put(p.code(), modules);
			Set<String> moduleCodes = new java.util.LinkedHashSet<>();
			modules.forEach(m -> moduleCodes.add(m.name()));
			packs.add(new PriceListPack(p.code(), name, description, p.core(), p.pricePerStudentPerYear().setScale(2),
					p.sortOrder() == null ? position : p.sortOrder(), moduleCodes));
		}
		for (AppModule module : AppModule.values()) {
			if (!owner.containsKey(module)) {
				throw new InvalidRequestException("Module " + module.name() + " is not assigned to any pack");
			}
		}
		Set<AppModule> coreModules = EnumSet.noneOf(AppModule.class);
		input.stream().filter(PackInput::core).findFirst().ifPresent(core -> coreModules.addAll(modulesByPack.get(core.code())));
		for (Map.Entry<String, Set<AppModule>> entry : modulesByPack.entrySet()) {
			Set<AppModule> allowed = EnumSet.copyOf(coreModules);
			allowed.addAll(entry.getValue());
			Set<AppModule> closure = entry.getValue().isEmpty() ? EnumSet.noneOf(AppModule.class)
					: AppModule.withDependencies(entry.getValue());
			for (AppModule needed : closure) {
				if (!allowed.contains(needed)) {
					throw new InvalidRequestException("Pack " + entry.getKey() + " needs " + needed.name()
							+ ", which is outside that pack and the core pack");
				}
			}
		}
		return packs;
	}

	private List<PriceList.DiscountSlab> validatedSlabs(List<SlabInput> input) {
		List<PriceList.DiscountSlab> slabs = new ArrayList<>();
		if (input == null || input.isEmpty()) {
			return slabs;
		}
		if (input.size() > MAX_SLABS) {
			throw new InvalidRequestException("At most " + MAX_SLABS + " discount slabs are allowed");
		}
		Set<Integer> seen = new HashSet<>();
		for (SlabInput s : input) {
			if (s == null || s.minStudents() == null || s.minStudents() < 1) {
				throw new InvalidRequestException("Discount slab: minimum students must be 1 or more");
			}
			if (!seen.add(s.minStudents())) {
				throw new InvalidRequestException("Discount slab: duplicate minimum students " + s.minStudents());
			}
			if (s.discountPercent() == null || s.discountPercent().signum() <= 0
					|| s.discountPercent().compareTo(PriceCalculator.MAX_DISCOUNT) > 0 || s.discountPercent().stripTrailingZeros().scale() > 2) {
				throw new InvalidRequestException("Discount slab: percent must be above 0 and at most 90, with at most 2 decimals");
			}
			slabs.add(new PriceList.DiscountSlab(s.minStudents(), s.discountPercent().setScale(2)));
		}
		slabs.sort((a, b) -> Integer.compare(a.minStudents(), b.minStudents()));
		return slabs;
	}

	private static void validateAmount(BigDecimal value, String label, BigDecimal max) {
		if (value == null || value.signum() < 0 || value.compareTo(max) > 0) {
			throw new InvalidRequestException(label + " must be between 0 and " + max.toPlainString());
		}
		if (value.stripTrailingZeros().scale() > 2) {
			throw new InvalidRequestException(label + " must have at most 2 decimals");
		}
	}

	/** Operator-owned rows audit with organisation null, whatever tenant the thread last carried. */
	private void audit(Long id, String action, Object before, Object after) {
		Long previousOrganisationId = TenantContext.getOrganisationId();
		Long previousActorId = TenantContext.getActorId();
		try {
			TenantContext.set(null, previousActorId);
			auditLogService.record(ENTITY, id, action, before, after);
		} finally {
			TenantContext.set(previousOrganisationId, previousActorId);
		}
	}
}
