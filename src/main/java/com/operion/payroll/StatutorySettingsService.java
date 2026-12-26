package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Organisation-level, effective-dated statutory settings (PF, ESI, Professional Tax) and the Professional Tax slabs of the
 * organisation's state. An organisation with no saved row has everything disabled. Saving never edits history silently: a
 * save for an effective date that already has a row replaces that row, any other date adds a new version; a month uses the
 * latest version effective on or before its first day. Every rate and slab is an unverified default until the CA confirms it.
 */
@Service
public class StatutorySettingsService {

	/** Effective date of the seeded default slabs: early enough to cover any back-dated settings version. */
	static final LocalDate DEFAULT_SLABS_FROM = LocalDate.of(2000, 1, 1);

	private final PayrollStatutorySettingsRepository settingsRepository;
	private final PtSlabRepository slabRepository;
	private final AuditLogService auditLogService;

	public StatutorySettingsService(PayrollStatutorySettingsRepository settingsRepository, PtSlabRepository slabRepository,
			AuditLogService auditLogService) {
		this.settingsRepository = settingsRepository;
		this.slabRepository = slabRepository;
		this.auditLogService = auditLogService;
	}

	/** The settings in force for a month, with the slabs of its PT state; everything disabled when none are saved. */
	public record Effective(LocalDate effectiveFrom, StatutoryCalculator.Settings settings, List<StatutoryCalculator.Slab> slabs) {
	}

	@Transactional(readOnly = true)
	public Effective effectiveFor(YearMonth month) {
		return effectiveAt(month.atDay(1));
	}

	@Transactional(readOnly = true)
	public Effective effectiveAt(LocalDate date) {
		Optional<PayrollStatutorySettings> row = settingsRepository.findFirstByEffectiveFromLessThanEqualOrderByEffectiveFromDesc(date);
		if (row.isEmpty()) {
			return new Effective(null, StatutoryCalculator.Settings.disabled(), List.of());
		}
		StatutoryCalculator.Settings settings = row.get().toSettings();
		return new Effective(row.get().getEffectiveFrom(), settings, settings.ptState() == null ? List.of() : slabsFor(settings.ptState(), date));
	}

	@Transactional(readOnly = true)
	public List<LocalDate> versions() {
		return settingsRepository.findAllByOrderByEffectiveFromDesc().stream().map(PayrollStatutorySettings::getEffectiveFrom).toList();
	}

	@Transactional(readOnly = true)
	public List<StatutoryCalculator.Slab> slabsFor(String state, LocalDate date) {
		LocalDate from = slabRepository.latestEffectiveFrom(state, date);
		if (from == null) {
			return List.of();
		}
		return slabRepository.findByStateAndEffectiveFromOrderByMinGrossAsc(state, from).stream().map(PtSlab::toSlab).toList();
	}

	/** The effective-from date of the slab set in force for a state on a date, or null when the state has no slabs. */
	@Transactional(readOnly = true)
	public LocalDate slabsEffectiveFrom(String state, LocalDate date) {
		return slabRepository.latestEffectiveFrom(state, date);
	}

	/** The PT state of the latest settings version that has one (one state per organisation). */
	@Transactional(readOnly = true)
	public Optional<String> currentPtState() {
		return settingsRepository.findAllByOrderByEffectiveFromDesc().stream().map(PayrollStatutorySettings::getPtState)
				.filter(state -> state != null).findFirst();
	}

	public List<String> defaultStates() {
		return PtSlabDefaults.states();
	}

	@Transactional
	public Effective save(LocalDate effectiveFrom, StatutoryCalculator.Settings requested) {
		if (effectiveFrom == null || effectiveFrom.getDayOfMonth() != 1) {
			throw new InvalidRequestException("Settings take effect from the 1st of a month");
		}
		StatutoryCalculator.Settings settings = validated(requested);
		PayrollStatutorySettings row = settingsRepository.findByEffectiveFrom(effectiveFrom).orElse(null);
		Map<String, Object> before = row == null ? null : audit(row.toSettings());
		if (row == null) {
			row = new PayrollStatutorySettings(effectiveFrom);
		}
		row.apply(settings);
		row = settingsRepository.save(row);
		// First time this organisation picks a built-in state: copy its default slabs (unverified) so they can be edited.
		// They are dated far back so settings versions back-dated before the first one saved still find slabs.
		if (settings.ptState() != null && !slabRepository.existsByState(settings.ptState())) {
			for (StatutoryCalculator.Slab slab : PtSlabDefaults.forState(settings.ptState())) {
				slabRepository.save(new PtSlab(settings.ptState(), DEFAULT_SLABS_FROM, slab));
			}
		}
		auditLogService.record("PayrollStatutorySettings", row.getId(), before == null ? "CREATE" : "UPDATE", before, audit(settings));
		return effectiveAt(effectiveFrom);
	}

	/** Replaces the slab set of the organisation's PT state that takes effect on {@code effectiveFrom}. */
	@Transactional
	public List<StatutoryCalculator.Slab> saveSlabs(LocalDate effectiveFrom, List<StatutoryCalculator.Slab> slabs) {
		if (effectiveFrom == null || effectiveFrom.getDayOfMonth() != 1) {
			throw new InvalidRequestException("Slabs take effect from the 1st of a month");
		}
		// The PT state in force on the slabs' effective date (one state per organisation, but it can change between versions).
		String state = settingsRepository.findFirstByEffectiveFromLessThanEqualOrderByEffectiveFromDesc(effectiveFrom)
				.map(PayrollStatutorySettings::getPtState).filter(found -> found != null)
				.or(this::currentPtState)
				.orElseThrow(() -> new InvalidRequestException("Choose the Professional Tax state in the settings first"));
		List<StatutoryCalculator.Slab> sorted = validatedSlabs(slabs);
		List<StatutoryCalculator.Slab> previous = slabsFor(state, effectiveFrom);
		slabRepository.deleteByStateAndEffectiveFrom(state, effectiveFrom);
		slabRepository.flush();
		Long auditId = 0L;
		for (StatutoryCalculator.Slab slab : sorted) {
			Long id = slabRepository.save(new PtSlab(state, effectiveFrom, slab)).getId();
			auditId = auditId == 0L ? id : auditId;
		}
		auditLogService.record("PtSlab", auditId, "REPLACE", Map.of("state", state, "slabCount", previous.size()),
				Map.of("state", state, "effectiveFrom", effectiveFrom.toString(), "slabCount", sorted.size()));
		return sorted;
	}

	private StatutoryCalculator.Settings validated(StatutoryCalculator.Settings s) {
		requireRate(s.pfEmployeeRate(), "PF employee rate");
		requireRate(s.pfEmployerRate(), "PF employer rate");
		requireRate(s.esiEmployeeRate(), "ESI employee rate");
		requireRate(s.esiEmployerRate(), "ESI employer rate");
		requirePositive(s.pfWageCeiling(), "PF wage ceiling");
		requirePositive(s.esiWageThreshold(), "ESI wage threshold");
		String state = s.ptState() == null || s.ptState().isBlank() ? null : s.ptState().trim();
		if (state != null) {
			if (state.length() > 50) {
				throw new InvalidRequestException("The PT state cannot be longer than 50 characters");
			}
			state = PtSlabDefaults.canonicalState(state).orElse(state);
		}
		if (s.ptEnabled() && state == null) {
			throw new InvalidRequestException("Choose a Professional Tax state before enabling it");
		}
		return new StatutoryCalculator.Settings(s.pfEnabled(), s.esiEnabled(), s.ptEnabled(), s.pfEmployeeRate(), s.pfEmployerRate(),
				s.pfWageCeiling(), s.pfCapAtCeiling(), s.esiEmployeeRate(), s.esiEmployerRate(), s.esiWageThreshold(), state);
	}

	private static void requireRate(BigDecimal rate, String name) {
		if (rate == null || rate.signum() < 0 || rate.compareTo(BigDecimal.valueOf(100)) > 0) {
			throw new InvalidRequestException(name + " must be between 0 and 100");
		}
	}

	private static void requirePositive(BigDecimal value, String name) {
		if (value == null || value.signum() <= 0) {
			throw new InvalidRequestException(name + " must be greater than zero");
		}
	}

	private static List<StatutoryCalculator.Slab> validatedSlabs(List<StatutoryCalculator.Slab> slabs) {
		if (slabs == null) {
			throw new InvalidRequestException("Slabs are required");
		}
		List<StatutoryCalculator.Slab> sorted = new ArrayList<>(slabs);
		sorted.sort(Comparator.comparing(StatutoryCalculator.Slab::minGross));
		for (int i = 0; i < sorted.size(); i++) {
			StatutoryCalculator.Slab slab = sorted.get(i);
			if (slab.minGross() == null || slab.minGross().signum() < 0 || slab.monthlyAmount() == null || slab.monthlyAmount().signum() < 0) {
				throw new InvalidRequestException("A slab needs a minimum and an amount of zero or more");
			}
			if (slab.maxGross() != null && slab.maxGross().compareTo(slab.minGross()) < 0) {
				throw new InvalidRequestException("A slab's upper limit cannot be below its minimum");
			}
			if (slab.maxGross() == null && i < sorted.size() - 1) {
				throw new InvalidRequestException("Only the last slab can have no upper limit");
			}
			if (i > 0 && sorted.get(i - 1).maxGross().compareTo(slab.minGross()) >= 0) {
				throw new InvalidRequestException("Slabs cannot overlap: each minimum must be above the previous upper limit");
			}
			boolean hasMonth = slab.monthOverride() != null;
			if (hasMonth != (slab.monthOverrideAmount() != null)
					|| (hasMonth && (slab.monthOverride() < 1 || slab.monthOverride() > 12 || slab.monthOverrideAmount().signum() < 0))) {
				throw new InvalidRequestException("A month override needs a month from 1 to 12 and an amount of zero or more");
			}
		}
		return sorted;
	}

	private static Map<String, Object> audit(StatutoryCalculator.Settings s) {
		Map<String, Object> map = new LinkedHashMap<>();
		map.put("pfEnabled", s.pfEnabled());
		map.put("esiEnabled", s.esiEnabled());
		map.put("ptEnabled", s.ptEnabled());
		map.put("pfEmployeeRate", s.pfEmployeeRate());
		map.put("pfEmployerRate", s.pfEmployerRate());
		map.put("pfWageCeiling", s.pfWageCeiling());
		map.put("pfCapAtCeiling", s.pfCapAtCeiling());
		map.put("esiEmployeeRate", s.esiEmployeeRate());
		map.put("esiEmployerRate", s.esiEmployerRate());
		map.put("esiWageThreshold", s.esiWageThreshold());
		map.put("ptState", s.ptState());
		return map;
	}
}
