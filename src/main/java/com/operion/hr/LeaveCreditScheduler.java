package com.operion.hr;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.operion.common.TenantContext;
import com.operion.common.persistence.TenantDatabaseUnavailableException;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Nightly, and once shortly after startup: adds each MONTHLY leave type's days for every month that is due and not yet
 * credited, so a night the server was off is caught up. Once per tenant under its TenantContext, like
 * StaffLeaveStatusScheduler. Each staff member's month is its own transaction: one failure is logged and retried next run.
 */
@Component
public class LeaveCreditScheduler {

	private static final Logger log = LoggerFactory.getLogger(LeaveCreditScheduler.class);

	/** Someone who joins after this day of a month gets their first credit the month after. */
	static final int LAST_JOINING_DAY_FOR_CREDIT = 15;

	private final OrganisationRepository organisationRepository;
	private final LeaveTypeRepository leaveTypeRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final AcademicYearRepository academicYearRepository;
	private final LeaveCreditRepository leaveCreditRepository;
	private final LeaveCreditService leaveCreditService;

	public LeaveCreditScheduler(OrganisationRepository organisationRepository, LeaveTypeRepository leaveTypeRepository,
			StaffProfileRepository staffProfileRepository, AcademicYearRepository academicYearRepository,
			LeaveCreditRepository leaveCreditRepository, LeaveCreditService leaveCreditService) {
		this.organisationRepository = organisationRepository;
		this.leaveTypeRepository = leaveTypeRepository;
		this.staffProfileRepository = staffProfileRepository;
		this.academicYearRepository = academicYearRepository;
		this.leaveCreditRepository = leaveCreditRepository;
		this.leaveCreditService = leaveCreditService;
	}

	@Scheduled(cron = "${app.leave-credit.cron:0 0 1 * * *}", zone = "${app.leave-credit.zone:}")
	@Scheduled(initialDelayString = "${app.leave-credit.startup-delay-millis:60000}")
	public void creditDueMonths() {
		creditDueMonths(LocalDate.now());
	}

	/** Runs one pass as of {@code today}; public so it can be driven directly (tests, an ops trigger). */
	public void creditDueMonths(LocalDate today) {
		for (Organisation organisation : organisationRepository.findAll()) {
			TenantContext.set(organisation.getId(), null);
			try {
				int credited = creditOrganisation(today);
				if (credited > 0) {
					log.info("Monthly leave for organisation {}: {} credit(s) added", organisation.getId(), credited);
				}
			} catch (RuntimeException e) {
				if (TenantDatabaseUnavailableException.isCause(e)) {
					log.warn("Skipping organisation {}: its database is unavailable", organisation.getId());
				} else {
					log.error("Monthly leave failed for organisation {}", organisation.getId(), e);
				}
			} finally {
				TenantContext.clear();
			}
		}
	}

	private int creditOrganisation(LocalDate today) {
		List<LeaveType> types = leaveTypeRepository.findByStatus(LeaveTypeStatus.ACTIVE).stream().filter(LeaveType::isCreditedMonthly).toList();
		if (types.isEmpty()) {
			return 0;
		}
		List<AcademicYear> years = academicYearRepository.findAll();
		List<StaffProfile> staff = staffProfileRepository.findByStatusIn(List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE));
		int credited = 0;
		for (LeaveType type : types) {
			Set<String> done = new HashSet<>();
			for (LeaveCredit credit : leaveCreditRepository.findByLeaveTypeIdAndCreditMonthGreaterThanEqual(type.getId(), type.getCreditFrom())) {
				done.add(credit.getStaffProfile().getId() + ":" + credit.getCreditMonth());
			}
			for (LocalDate month = type.getCreditFrom(); !month.isAfter(today); month = month.plusMonths(1)) {
				AcademicYear year = yearOf(month, years);
				// A month between two academic years earns nothing; a closed year no longer changes.
				if (year == null || year.isClosed() || year.getStartDate().isAfter(today)) {
					continue;
				}
				for (StaffProfile profile : staff) {
					if (joinedInTimeFor(month, profile.getDateOfJoining(), today) && !done.contains(profile.getId() + ":" + month)
							&& credit(profile, type, year, month)) {
						credited++;
					}
				}
			}
		}
		return credited;
	}

	private boolean credit(StaffProfile profile, LeaveType type, AcademicYear year, LocalDate month) {
		try {
			return leaveCreditService.creditMonth(profile.getId(), type.getId(), year.getId(), month);
		} catch (RuntimeException e) {
			if (TenantDatabaseUnavailableException.isCause(e)) {
				throw e;
			}
			log.error("Could not credit leave type {} for staff {} for {}", type.getId(), profile.getId(), month, e);
			return false;
		}
	}

	private static boolean joinedInTimeFor(LocalDate month, LocalDate joined, LocalDate today) {
		return joined == null || (!joined.isAfter(today) && !joined.isAfter(month.withDayOfMonth(LAST_JOINING_DAY_FOR_CREDIT)));
	}

	/** The academic year running on the 1st of the month, else one that starts during it. */
	private static AcademicYear yearOf(LocalDate month, List<AcademicYear> years) {
		LocalDate lastDay = month.plusMonths(1).minusDays(1);
		return years.stream().filter(y -> !y.getStartDate().isAfter(month) && !y.getEndDate().isBefore(month)).findFirst()
				.or(() -> years.stream().filter(y -> y.getStartDate().isAfter(month) && !y.getStartDate().isAfter(lastDay)).findFirst())
				.orElse(null);
	}
}
