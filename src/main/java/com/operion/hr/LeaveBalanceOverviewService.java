package com.operion.hr;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.operion.common.InvalidRequestException;
import com.operion.hr.api.ApplyDefaultLeaveDaysResponse;
import com.operion.hr.api.BulkAllocateLeaveBalanceResponse;
import com.operion.hr.api.LeaveBalanceOverviewResponse;
import com.operion.hr.api.LeaveBalanceOverviewResponse.Balance;
import com.operion.hr.api.LeaveBalanceOverviewResponse.StaffLeaveBalancesResponse;
import com.operion.hr.api.LeaveTypeResponse;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearGuard;
import com.operion.organisation.AcademicYearRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Leave balances for many staff at once. Reads use three batch queries (allocations, request totals, staff) however many
 * staff there are; every repository query is tenant-scoped by the @TenantId filter. The balance maths is HrService's
 * ({@link HrService#remainingDays}), and bulk allocation calls HrService.allocateBalance per staff member so every
 * existing rule and message applies.
 */
@Service
public class LeaveBalanceOverviewService {

	/** Staff shown in the overview: those still employed. Staff who have left cannot be allocated leave anyway. */
	private static final List<StaffProfileStatus> CURRENT_STATUSES = List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE);

	private final HrService hrService;
	private final StaffProfileRepository staffProfileRepository;
	private final LeaveTypeRepository leaveTypeRepository;
	private final LeaveBalanceRepository leaveBalanceRepository;
	private final LeaveRequestRepository leaveRequestRepository;
	private final AcademicYearRepository academicYearRepository;

	public LeaveBalanceOverviewService(HrService hrService, StaffProfileRepository staffProfileRepository,
			LeaveTypeRepository leaveTypeRepository, LeaveBalanceRepository leaveBalanceRepository,
			LeaveRequestRepository leaveRequestRepository, AcademicYearRepository academicYearRepository) {
		this.hrService = hrService;
		this.staffProfileRepository = staffProfileRepository;
		this.leaveTypeRepository = leaveTypeRepository;
		this.leaveBalanceRepository = leaveBalanceRepository;
		this.leaveRequestRepository = leaveRequestRepository;
		this.academicYearRepository = academicYearRepository;
	}

	/** The year to show when none is requested: the current academic year, else the most recent one by start date. */
	private AcademicYear resolveYear(Long academicYearId) {
		if (academicYearId != null) {
			return academicYearRepository.findById(academicYearId)
					.orElseThrow(() -> new IllegalArgumentException("No academic year with id " + academicYearId));
		}
		return academicYearRepository.findByCurrentTrue()
				.or(() -> academicYearRepository.findAll().stream().max(java.util.Comparator.comparing(AcademicYear::getStartDate)))
				.orElseThrow(() -> new InvalidRequestException("No academic year exists yet - create one first"));
	}

	@Transactional(readOnly = true)
	public LeaveBalanceOverviewResponse overview(Long academicYearId, Long departmentId) {
		AcademicYear year = resolveYear(academicYearId);
		List<StaffProfile> staff = staffProfileRepository.findByStatusIn(CURRENT_STATUSES).stream()
				.filter(s -> departmentId == null || (s.getDepartment() != null && departmentId.equals(s.getDepartment().getId())))
				.sorted(java.util.Comparator.comparing((StaffProfile s) -> s.getPerson().getFirstName() + " " + s.getPerson().getLastName(),
						String.CASE_INSENSITIVE_ORDER))
				.toList();
		return build(year, staff);
	}

	@Transactional(readOnly = true)
	public LeaveBalanceOverviewResponse forStaff(Long staffProfileId, Long academicYearId) {
		AcademicYear year = resolveYear(academicYearId);
		StaffProfile staff = staffProfileRepository.findById(staffProfileId)
				.orElseThrow(() -> new IllegalArgumentException("No staff profile with id " + staffProfileId));
		return build(year, List.of(staff));
	}

	private LeaveBalanceOverviewResponse build(AcademicYear year, List<StaffProfile> staff) {
		Map<String, Double> allocated = new HashMap<>();
		for (LeaveBalance balance : leaveBalanceRepository.findByAcademicYearId(year.getId())) {
			allocated.put(key(balance.getStaffProfile().getId(), balance.getLeaveType().getId()), balance.getAllocatedDays());
		}
		Map<String, Double> used = new HashMap<>();
		Map<String, Double> pending = new HashMap<>();
		Set<Long> typesWithLeave = new HashSet<>();
		for (LeaveDaysTotal total : leaveRequestRepository.sumDaysByAcademicYearGrouped(year.getId(),
				Set.of(LeaveRequestStatus.APPROVED, LeaveRequestStatus.PENDING))) {
			(total.status() == LeaveRequestStatus.APPROVED ? used : pending)
					.put(key(total.staffProfileId(), total.leaveTypeId()), total.days());
			typesWithLeave.add(total.leaveTypeId());
		}

		// A deleted (retired) type stays visible only in years where leave of that type was taken.
		List<LeaveType> types = leaveTypeRepository.findAll().stream()
				.filter(t -> t.getStatus() == LeaveTypeStatus.ACTIVE || typesWithLeave.contains(t.getId()))
				.sorted(java.util.Comparator.comparing(LeaveType::getName, String.CASE_INSENSITIVE_ORDER)).toList();

		List<StaffLeaveBalancesResponse> rows = new ArrayList<>();
		for (StaffProfile profile : staff) {
			List<Balance> balances = new ArrayList<>();
			for (LeaveType type : types) {
				String key = key(profile.getId(), type.getId());
				double alloc = allocated.getOrDefault(key, 0.0);
				double usedDays = used.getOrDefault(key, 0.0);
				balances.add(new Balance(type.getId(), alloc, usedDays, pending.getOrDefault(key, 0.0), HrService.remainingDays(alloc, usedDays),
						allocated.containsKey(key)));
			}
			rows.add(new StaffLeaveBalancesResponse(profile.getId(),
					profile.getPerson().getFirstName() + " " + profile.getPerson().getLastName(), profile.getEmployeeCode(),
					profile.getDepartment() == null ? null : profile.getDepartment().getId(),
					profile.getDepartment() == null ? null : profile.getDepartment().getName(), profile.getStatus().name(), balances));
		}
		return new LeaveBalanceOverviewResponse(year.getId(), types.stream().map(LeaveTypeResponse::from).toList(), rows);
	}

	/** All-or-nothing: one transaction, so the first staff member HrService.allocateBalance rejects rolls every allocation back. */
	@Transactional
	public BulkAllocateLeaveBalanceResponse bulkAllocate(List<Long> staffProfileIds, Long leaveTypeId, Long academicYearId, Double allocatedDays) {
		if (staffProfileIds == null || staffProfileIds.isEmpty() || leaveTypeId == null || academicYearId == null) {
			throw new InvalidRequestException("staffProfileIds, leaveTypeId and academicYearId are required");
		}
		if (allocatedDays == null) {
			throw new InvalidRequestException("allocatedDays is required");
		}
		LeaveType type = leaveTypeRepository.findById(leaveTypeId)
				.orElseThrow(() -> new IllegalArgumentException("No leave type with id " + leaveTypeId));
		AcademicYear year = academicYearRepository.findById(academicYearId)
				.orElseThrow(() -> new IllegalArgumentException("No academic year with id " + academicYearId));
		List<Long> done = new ArrayList<>();
		for (Long id : staffProfileIds.stream().distinct().toList()) {
			StaffProfile profile = staffProfileRepository.findById(id)
					.orElseThrow(() -> new IllegalArgumentException("No staff profile with id " + id));
			try {
				hrService.allocateBalance(profile, type, year, allocatedDays);
			} catch (InvalidRequestException e) {
				throw new InvalidRequestException(profile.getPerson().getFirstName() + " " + profile.getPerson().getLastName() + " ("
						+ profile.getEmployeeCode() + "): " + e.getMessage() + ". Nothing was allocated.");
			}
			done.add(id);
		}
		return new BulkAllocateLeaveBalanceResponse(type.getId(), year.getId(), allocatedDays, done.size(), done);
	}

	/**
	 * Gives each staff member the default annual days of every active leave type they have no allocation for. Existing
	 * allocations, including an explicit 0, are never touched, and leave types without default days are skipped.
	 * All-or-nothing, like {@link #bulkAllocate}.
	 */
	@Transactional
	public ApplyDefaultLeaveDaysResponse applyDefaults(List<Long> staffProfileIds, Long academicYearId) {
		if (staffProfileIds == null || staffProfileIds.isEmpty() || academicYearId == null) {
			throw new InvalidRequestException("staffProfileIds and academicYearId are required");
		}
		AcademicYear year = academicYearRepository.findById(academicYearId)
				.orElseThrow(() -> new IllegalArgumentException("No academic year with id " + academicYearId));
		AcademicYearGuard.requireOpen(year, "applying default leave days");
		List<LeaveType> types = leaveTypeRepository.findByStatus(LeaveTypeStatus.ACTIVE).stream()
				.filter(t -> t.getDefaultAnnualDays() != null).toList();
		if (types.isEmpty()) {
			throw new InvalidRequestException("No leave type has default annual days yet - set them in HR settings first");
		}
		int staffUpdated = 0;
		int added = 0;
		// Always lock staff in id order, so two people applying defaults at once cannot deadlock each other.
		for (Long id : staffProfileIds.stream().distinct().sorted().toList()) {
			StaffProfile profile = staffProfileRepository.findById(id)
					.orElseThrow(() -> new IllegalArgumentException("No staff profile with id " + id));
			int addedForStaff = 0;
			for (LeaveType type : types) {
				try {
					if (hrService.allocateIfMissing(profile, type, year, type.getDefaultAnnualDays())) {
						addedForStaff++;
					}
				} catch (InvalidRequestException e) {
					throw new InvalidRequestException(profile.getPerson().getFirstName() + " " + profile.getPerson().getLastName() + " ("
							+ profile.getEmployeeCode() + "), " + type.getName() + ": " + e.getMessage() + ". Nothing was allocated.");
				}
			}
			added += addedForStaff;
			if (addedForStaff > 0) {
				staffUpdated++;
			}
		}
		return new ApplyDefaultLeaveDaysResponse(year.getId(), staffUpdated, added);
	}

	private static String key(Long staffProfileId, Long leaveTypeId) {
		return staffProfileId + ":" + leaveTypeId;
	}
}
