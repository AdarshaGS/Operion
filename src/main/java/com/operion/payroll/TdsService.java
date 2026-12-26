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
import com.operion.payroll.TdsCalculator.Regime;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Organisation-level, effective-dated TDS settings and per-financial-year income-tax slabs, and the TDS working for a payslip.
 * An organisation with no saved row has TDS disabled. A month uses the latest settings version effective on or before its first
 * day, and the slabs of its financial year (or, when that year has none, of the latest earlier year). Year-to-date figures are
 * derived from FINALIZED payslips every time and never stored, so superseded runs drop out automatically. All numbers are
 * unverified defaults until the CA confirms them (see {@link TdsDefaults}).
 */
@Service
public class TdsService {

	private final TdsSettingsRepository settingsRepository;
	private final TdsSlabRepository slabRepository;
	private final PayslipRepository payslipRepository;
	private final PayslipLineRepository lineRepository;
	private final StaffStatutoryDetailService detailService;
	private final AuditLogService auditLogService;

	public TdsService(TdsSettingsRepository settingsRepository, TdsSlabRepository slabRepository, PayslipRepository payslipRepository,
			PayslipLineRepository lineRepository, StaffStatutoryDetailService detailService, AuditLogService auditLogService) {
		this.settingsRepository = settingsRepository;
		this.slabRepository = slabRepository;
		this.payslipRepository = payslipRepository;
		this.lineRepository = lineRepository;
		this.detailService = detailService;
		this.auditLogService = auditLogService;
	}

	/** The settings in force; effectiveFrom and financialYearStart are null when none are saved (the numbers are then the editable defaults). */
	public record Effective(LocalDate effectiveFrom, LocalDate financialYearStart, TdsCalculator.Settings settings) {
	}

	@Transactional(readOnly = true)
	public Effective effectiveAt(LocalDate date) {
		return settingsRepository.findFirstByEffectiveFromLessThanEqualOrderByEffectiveFromDesc(date)
				.map(row -> new Effective(row.getEffectiveFrom(), row.getFinancialYearStart(), row.toSettings()))
				.orElseGet(() -> new Effective(null, null, TdsDefaults.settings()));
	}

	@Transactional(readOnly = true)
	public List<LocalDate> versions() {
		return settingsRepository.findAllByOrderByEffectiveFromDesc().stream().map(TdsSettings::getEffectiveFrom).toList();
	}

	/** The slabs of a regime for a financial year, falling back to the latest earlier year that has some; empty when none are saved. */
	@Transactional(readOnly = true)
	public List<TdsCalculator.Slab> slabsFor(LocalDate financialYearStart, Regime regime) {
		LocalDate year = slabRepository.latestFinancialYear(regime.name(), financialYearStart);
		if (year == null) {
			return List.of();
		}
		return slabRepository.findByFinancialYearStartAndRegimeOrderByMinIncomeAsc(year, regime.name()).stream().map(TdsSlab::toSlab).toList();
	}

	/** The financial year whose slabs are actually used for the given year (may be an earlier one), or null. */
	@Transactional(readOnly = true)
	public LocalDate slabsYear(LocalDate financialYearStart, Regime regime) {
		return slabRepository.latestFinancialYear(regime.name(), financialYearStart);
	}

	/** Slabs to show in the editor: the saved ones, or the built-in defaults when the organisation has none yet. */
	@Transactional(readOnly = true)
	public List<TdsCalculator.Slab> slabsOrDefaults(LocalDate financialYearStart, Regime regime) {
		List<TdsCalculator.Slab> saved = slabsFor(financialYearStart, regime);
		return saved.isEmpty() ? TdsDefaults.slabs(regime) : saved;
	}

	@Transactional
	public Effective save(LocalDate effectiveFrom, TdsCalculator.Settings requested) {
		if (effectiveFrom == null || effectiveFrom.getDayOfMonth() != 1) {
			throw new InvalidRequestException("Settings take effect from the 1st of a month");
		}
		TdsCalculator.Settings settings = validated(requested);
		LocalDate year = TdsCalculator.financialYearStart(YearMonth.from(effectiveFrom));
		TdsSettings row = settingsRepository.findByEffectiveFrom(effectiveFrom).orElse(null);
		Map<String, Object> before = row == null ? null : audit(row.toSettings());
		if (row == null) {
			row = new TdsSettings(effectiveFrom, year);
		}
		row.apply(settings);
		row = settingsRepository.save(row);
		// First time this organisation saves TDS settings: copy the built-in slabs (unverified) so they can be edited.
		if (slabRepository.count() == 0) {
			for (Regime regime : Regime.values()) {
				for (TdsCalculator.Slab slab : TdsDefaults.slabs(regime)) {
					slabRepository.save(new TdsSlab(year, regime, slab));
				}
			}
		}
		auditLogService.record("TdsSettings", row.getId(), before == null ? "CREATE" : "UPDATE", before, audit(settings));
		return effectiveAt(effectiveFrom);
	}

	/** Replaces the slab set of one regime for one financial year. */
	@Transactional
	public List<TdsCalculator.Slab> saveSlabs(LocalDate financialYearStart, Regime regime, List<TdsCalculator.Slab> slabs) {
		if (financialYearStart == null || financialYearStart.getMonthValue() != 4 || financialYearStart.getDayOfMonth() != 1) {
			throw new InvalidRequestException("A financial year starts on 1 April");
		}
		List<TdsCalculator.Slab> sorted = validatedSlabs(slabs);
		int previous = slabsFor(financialYearStart, regime).size();
		slabRepository.deleteByFinancialYearStartAndRegime(financialYearStart, regime.name());
		slabRepository.flush();
		Long auditId = 0L;
		for (TdsCalculator.Slab slab : sorted) {
			Long id = slabRepository.save(new TdsSlab(financialYearStart, regime, slab)).getId();
			auditId = auditId == 0L ? id : auditId;
		}
		auditLogService.record("TdsSlab", auditId, "REPLACE", Map.of("regime", regime.name(), "slabCount", previous),
				Map.of("regime", regime.name(), "financialYearStart", financialYearStart.toString(), "slabCount", sorted.size()));
		return sorted;
	}

	/** Whether TDS is switched on for the month (the settings in force on its first day). */
	@Transactional(readOnly = true)
	public boolean isEnabled(YearMonth period) {
		return effectiveAt(period.atDay(1)).settings().enabled();
	}

	/**
	 * The TDS working for one staff member in a run month, or empty when TDS is not enabled for the month. Reads the finalized
	 * payslips of the financial year before the month; the payslip being worked out is never part of its own year-to-date.
	 *
	 * @param currentGross earned gross of the month: every earning line, arrears and manual earning adjustments included
	 * @param fullMonthlyGross the salary structure's full monthly gross (before proration)
	 */
	@Transactional(readOnly = true)
	public Optional<TdsCalculator.Result> compute(Payslip payslip, YearMonth period, BigDecimal currentGross, BigDecimal fullMonthlyGross) {
		Effective effective = effectiveAt(period.atDay(1));
		if (!effective.settings().enabled()) {
			return Optional.empty();
		}
		StaffStatutoryDetail detail = detailService.find(payslip.getStaffProfile().getId()).orElse(null);
		Regime regime = detail == null ? Regime.NEW : Regime.of(detail.getTaxRegime());
		boolean hasPan = detail != null && detail.getPan() != null && !detail.getPan().isBlank();
		LocalDate yearStart = TdsCalculator.financialYearStart(period);
		BigDecimal ytdTaxable = BigDecimal.ZERO;
		BigDecimal ytdTds = BigDecimal.ZERO;
		List<Long> earlierIds = new ArrayList<>();
		for (Payslip past : payslipRepository
				.findByStaffProfileIdAndPayrollRunStatusOrderByPayrollRunPayYearDescPayrollRunPayMonthDesc(
						payslip.getStaffProfile().getId(), PayrollRunStatus.FINALIZED)) {
			YearMonth month = past.getPayrollRun().period();
			if (month.isBefore(period) && !month.atDay(1).isBefore(yearStart)) {
				ytdTaxable = ytdTaxable.add(past.getGrossEarnings());
				earlierIds.add(past.getId());
			}
		}
		if (!earlierIds.isEmpty()) {
			// One query for every earlier TDS line of the year, not one per past payslip.
			for (PayslipLine line : lineRepository.findByPayslipIdInAndSource(earlierIds, PayslipLineSource.TDS)) {
				ytdTds = ytdTds.add(line.getAmount());
			}
		}
		int after = TdsCalculator.monthsAfter(period, payslip.getStaffProfile().getDateOfLeaving());
		TdsCalculator.Input input = new TdsCalculator.Input(regime, hasPan, detail == null ? null : detail.getOldRegimeAnnualDeclared(),
				ytdTaxable, ytdTds, currentGross, fullMonthlyGross, after);
		return Optional.of(TdsCalculator.calculate(effective.settings(), slabsFor(yearStart, regime), input));
	}

	private TdsCalculator.Settings validated(TdsCalculator.Settings s) {
		requireRate(s.cessRate(), "Cess rate");
		requireRate(s.noPanRate(), "No-PAN rate");
		requireAmount(s.newRegimeStandardDeduction(), "New regime standard deduction");
		requireAmount(s.oldRegimeStandardDeduction(), "Old regime standard deduction");
		requireAmount(s.rebate87aNewLimit(), "87A limit (new regime)");
		requireAmount(s.rebate87aNewMax(), "87A maximum (new regime)");
		requireAmount(s.rebate87aOldLimit(), "87A limit (old regime)");
		requireAmount(s.rebate87aOldMax(), "87A maximum (old regime)");
		return s;
	}

	private static void requireRate(BigDecimal rate, String name) {
		if (rate == null || rate.signum() < 0 || rate.compareTo(BigDecimal.valueOf(100)) > 0) {
			throw new InvalidRequestException(name + " must be between 0 and 100");
		}
	}

	private static void requireAmount(BigDecimal value, String name) {
		if (value == null || value.signum() < 0) {
			throw new InvalidRequestException(name + " must be zero or more");
		}
	}

	private static List<TdsCalculator.Slab> validatedSlabs(List<TdsCalculator.Slab> slabs) {
		if (slabs == null || slabs.isEmpty()) {
			throw new InvalidRequestException("At least one slab is required");
		}
		List<TdsCalculator.Slab> sorted = new ArrayList<>(slabs);
		sorted.sort(Comparator.comparing(TdsCalculator.Slab::minIncome));
		for (int i = 0; i < sorted.size(); i++) {
			TdsCalculator.Slab slab = sorted.get(i);
			if (slab.minIncome() == null || slab.minIncome().signum() < 0 || slab.rate() == null) {
				throw new InvalidRequestException("A slab needs a minimum of zero or more and a rate");
			}
			requireRate(slab.rate(), "A slab rate");
			if (slab.maxIncome() != null && slab.maxIncome().compareTo(slab.minIncome()) <= 0) {
				throw new InvalidRequestException("A slab's upper limit must be above its minimum");
			}
			if (slab.maxIncome() == null && i < sorted.size() - 1) {
				throw new InvalidRequestException("Only the last slab can have no upper limit");
			}
			if (i > 0 && sorted.get(i - 1).maxIncome().compareTo(slab.minIncome()) > 0) {
				throw new InvalidRequestException("Slabs cannot overlap: each minimum must be at or above the previous upper limit");
			}
		}
		return sorted;
	}

	private static Map<String, Object> audit(TdsCalculator.Settings s) {
		Map<String, Object> map = new LinkedHashMap<>();
		map.put("enabled", s.enabled());
		map.put("newRegimeStandardDeduction", s.newRegimeStandardDeduction());
		map.put("oldRegimeStandardDeduction", s.oldRegimeStandardDeduction());
		map.put("rebate87aNewLimit", s.rebate87aNewLimit());
		map.put("rebate87aNewMax", s.rebate87aNewMax());
		map.put("rebate87aOldLimit", s.rebate87aOldLimit());
		map.put("rebate87aOldMax", s.rebate87aOldMax());
		map.put("cessRate", s.cessRate());
		map.put("noPanRate", s.noPanRate());
		return map;
	}
}
