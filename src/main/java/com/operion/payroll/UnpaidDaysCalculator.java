package com.operion.payroll;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.operion.attendance.AttendanceStatus;
import com.operion.attendance.StaffAttendance;
import com.operion.attendance.StaffAttendanceRepository;
import com.operion.calendar.WorkingDayService;
import com.operion.hr.LeaveRequest;
import com.operion.hr.LeaveRequestRepository;
import com.operion.hr.LeaveRequestStatus;
import com.operion.hr.StaffProfile;
import org.springframework.stereotype.Component;

/**
 * Loss-of-pay days for one staff member inside a window (the staff's payable window in the pay month). Two sources, counted as
 * a set of dates so a day is never counted twice:
 * (a) approved leave of a type flagged unpaid, on working days (a half-day request counts 0.5);
 * (b) staff attendance ABSENT (1) or HALF_DAY (0.5) on the part of a working day that approved leave (share s, 1 or 0.5) does
 * not cover: ABSENT adds 1 - s, HALF_DAY adds max(0, 0.5 - s). Paid or unpaid leave both cover their share, so a day never
 * exceeds 1 and is never counted twice.
 * Holidays and weekly offs never count. Read-only; PayrollService decides what to do with the figure.
 */
@Component
public class UnpaidDaysCalculator {

	private static final BigDecimal HALF = new BigDecimal("0.5");

	private final WorkingDayService workingDayService;
	private final LeaveRequestRepository leaveRequestRepository;
	private final StaffAttendanceRepository staffAttendanceRepository;

	public UnpaidDaysCalculator(WorkingDayService workingDayService, LeaveRequestRepository leaveRequestRepository,
			StaffAttendanceRepository staffAttendanceRepository) {
		this.workingDayService = workingDayService;
		this.leaveRequestRepository = leaveRequestRepository;
		this.staffAttendanceRepository = staffAttendanceRepository;
	}

	/** Unpaid days in [from, to] (inclusive), a multiple of 0.5, scale 1. Zero when the window is empty. */
	public BigDecimal unpaidDays(StaffProfile staff, LocalDate from, LocalDate to) {
		if (to.isBefore(from)) {
			return zero();
		}
		Long campusId = staff.getCampus() == null ? null : staff.getCampus().getId();
		Set<LocalDate> workingInWindow = new HashSet<>(workingDayService.workingDays(from, to, campusId));
		if (workingInWindow.isEmpty()) {
			return zero();
		}
		Map<LocalDate, BigDecimal> unpaidLeave = new HashMap<>();
		Map<LocalDate, BigDecimal> coveredByLeave = new HashMap<>();
		List<LeaveRequest> leaves = leaveRequestRepository
				.findByStaffProfileIdAndStatusAndStartDateLessThanEqualAndEndDateGreaterThanEqual(staff.getId(),
						LeaveRequestStatus.APPROVED, to, from);
		for (LeaveRequest leave : leaves) {
			// Spread the request's days over the working days of its whole range (not only the window): full days first, a
			// trailing half day last - so a 0.5-day request is one half day and a 2.5-day request on 3 working days is 1, 1, 0.5.
			BigDecimal remaining = BigDecimal.valueOf(leave.getNumberOfDays());
			for (LocalDate date : workingDayService.workingDays(leave.getStartDate(), leave.getEndDate(), campusId)) {
				if (remaining.signum() <= 0) {
					break;
				}
				BigDecimal share = remaining.min(BigDecimal.ONE);
				remaining = remaining.subtract(share);
				if (!workingInWindow.contains(date)) {
					continue;
				}
				coveredByLeave.merge(date, share, (a, b) -> a.add(b).min(BigDecimal.ONE));
				if (leave.getLeaveType().isUnpaid()) {
					unpaidLeave.merge(date, share, (a, b) -> a.add(b).min(BigDecimal.ONE));
				}
			}
		}
		BigDecimal total = unpaidLeave.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
		for (StaffAttendance row : staffAttendanceRepository.findByPersonIdAndAttendanceDateBetween(staff.getPerson().getId(), from, to)) {
			LocalDate date = row.getAttendanceDate();
			if (!workingInWindow.contains(date)) {
				continue;
			}
			// The part of the day approved leave covers is settled by the leave (paid or unpaid); attendance only
			// adds what the leave leaves uncovered, so a day never exceeds 1.
			BigDecimal share = coveredByLeave.getOrDefault(date, BigDecimal.ZERO);
			if (row.getAttendanceStatus() == AttendanceStatus.ABSENT) {
				total = total.add(BigDecimal.ONE.subtract(share).max(BigDecimal.ZERO));
			} else if (row.getAttendanceStatus() == AttendanceStatus.HALF_DAY) {
				total = total.add(HALF.subtract(share).max(BigDecimal.ZERO));
			}
		}
		return total.setScale(1, RoundingMode.HALF_UP);
	}

	private static BigDecimal zero() {
		return BigDecimal.ZERO.setScale(1);
	}
}
