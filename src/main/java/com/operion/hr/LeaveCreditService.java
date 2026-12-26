package com.operion.hr;

import java.time.LocalDate;
import java.util.List;

import com.operion.hr.api.LeaveCreditHistoryResponse;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Credits one month of a MONTHLY leave type to one staff member; {@link LeaveCreditScheduler} decides which are due. */
@Service
public class LeaveCreditService {

	private final HrService hrService;
	private final StaffProfileRepository staffProfileRepository;
	private final LeaveTypeRepository leaveTypeRepository;
	private final LeaveBalanceRepository leaveBalanceRepository;
	private final LeaveCreditRepository leaveCreditRepository;
	private final AcademicYearRepository academicYearRepository;

	public LeaveCreditService(HrService hrService, StaffProfileRepository staffProfileRepository, LeaveTypeRepository leaveTypeRepository,
			LeaveBalanceRepository leaveBalanceRepository, LeaveCreditRepository leaveCreditRepository,
			AcademicYearRepository academicYearRepository) {
		this.hrService = hrService;
		this.staffProfileRepository = staffProfileRepository;
		this.leaveTypeRepository = leaveTypeRepository;
		this.leaveBalanceRepository = leaveBalanceRepository;
		this.leaveCreditRepository = leaveCreditRepository;
		this.academicYearRepository = academicYearRepository;
	}

	@Transactional(readOnly = true)
	public LeaveCreditHistoryResponse history(Long staffProfileId, Long leaveTypeId, Long academicYearId) {
		if (!staffProfileRepository.existsById(staffProfileId)) {
			throw new IllegalArgumentException("No staff profile with id " + staffProfileId);
		}
		List<LeaveCreditHistoryResponse.Credit> credits = leaveCreditRepository
				.findByStaffProfileIdAndLeaveTypeIdAndAcademicYearIdOrderByCreditMonth(staffProfileId, leaveTypeId, academicYearId).stream()
				.map(c -> new LeaveCreditHistoryResponse.Credit(c.getCreditMonth(), c.getDays())).toList();
		double allocated = leaveBalanceRepository.findByStaffProfileIdAndLeaveTypeIdAndAcademicYearId(staffProfileId, leaveTypeId, academicYearId)
				.map(LeaveBalance::getAllocatedDays).orElse(0.0);
		double credited = credits.stream().mapToDouble(LeaveCreditHistoryResponse.Credit::days).sum();
		return new LeaveCreditHistoryResponse(allocated, allocated - credited, credits);
	}

	/** Returns whether the month was credited now. The staff lock comes before any other read (see HrService.approve), so an
	 * approval or allocation running at the same time is seen here, and everything is re-read under it. */
	@Transactional
	public boolean creditMonth(Long staffProfileId, Long leaveTypeId, Long academicYearId, LocalDate month) {
		StaffProfile staff = staffProfileRepository.findWithLockById(staffProfileId).orElse(null);
		if (staff == null || staff.getStatus() == StaffProfileStatus.RESIGNED || staff.getStatus() == StaffProfileStatus.TERMINATED) {
			return false;
		}
		LeaveType type = leaveTypeRepository.findById(leaveTypeId).orElse(null);
		AcademicYear year = academicYearRepository.findById(academicYearId).orElse(null);
		if (type == null || !type.isCreditedMonthly() || year == null || year.isClosed()
				|| leaveCreditRepository.existsByStaffProfileIdAndLeaveTypeIdAndCreditMonth(staffProfileId, leaveTypeId, month)) {
			return false;
		}
		double allocated = leaveBalanceRepository.findByStaffProfileIdAndLeaveTypeIdAndAcademicYearId(staffProfileId, leaveTypeId, academicYearId)
				.map(LeaveBalance::getAllocatedDays).orElse(0.0);
		double days = type.getMonthlyDays();
		if (type.getMaxBalance() != null) {
			double room = type.getMaxBalance() - hrService.getRemainingBalance(staff, type, year);
			days = Math.max(0, Math.min(days, room));
		}
		hrService.allocateBalance(staff, type, year, allocated + days);
		leaveCreditRepository.save(new LeaveCredit(staff, type, year, month, days));
		return true;
	}
}
