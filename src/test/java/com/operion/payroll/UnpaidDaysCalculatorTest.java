package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import com.operion.attendance.AttendanceStatus;
import com.operion.attendance.StaffAttendance;
import com.operion.attendance.StaffAttendanceRepository;
import com.operion.calendar.WorkingDayService;
import com.operion.hr.EmploymentType;
import com.operion.hr.LeaveRequest;
import com.operion.hr.LeaveRequestRepository;
import com.operion.hr.LeaveType;
import com.operion.hr.StaffProfile;
import com.operion.identity.Person;
import com.operion.organisation.Designation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * March 2026: the 1st is a Sunday. Working days are Monday-Friday except the holiday on Tuesday the 10th.
 */
class UnpaidDaysCalculatorTest {

	private static final LocalDate MARCH_1 = LocalDate.of(2026, 3, 1);
	private static final LocalDate MARCH_31 = LocalDate.of(2026, 3, 31);
	private static final Set<LocalDate> HOLIDAYS = Set.of(LocalDate.of(2026, 3, 10));

	private final List<LeaveRequest> leaves = new ArrayList<>();
	private final List<StaffAttendance> attendance = new ArrayList<>();
	private final LeaveType unpaidType = new LeaveType("LOP", "Loss of pay", null, true);
	private final LeaveType paidType = new LeaveType("CL", "Casual", 12.0, false);
	private final Person person = new Person("Asha", "Rao");
	private UnpaidDaysCalculator calculator;
	private StaffProfile staff;

	@BeforeEach
	void setUp() {
		WorkingDayService workingDays = mock(WorkingDayService.class);
		when(workingDays.workingDays(any(), any(), any())).thenAnswer(invocation -> {
			LocalDate from = invocation.getArgument(0);
			LocalDate to = invocation.getArgument(1);
			List<LocalDate> days = new ArrayList<>();
			for (LocalDate date = from; !date.isAfter(to); date = date.plusDays(1)) {
				boolean weekend = date.getDayOfWeek() == DayOfWeek.SATURDAY || date.getDayOfWeek() == DayOfWeek.SUNDAY;
				if (!weekend && !HOLIDAYS.contains(date)) {
					days.add(date);
				}
			}
			return days;
		});
		LeaveRequestRepository leaveRepository = mock(LeaveRequestRepository.class);
		when(leaveRepository.findByStaffProfileIdAndStatusAndStartDateLessThanEqualAndEndDateGreaterThanEqual(any(), any(), any(), any()))
				.thenAnswer(invocation -> leaves);
		StaffAttendanceRepository attendanceRepository = mock(StaffAttendanceRepository.class);
		when(attendanceRepository.findByPersonIdAndAttendanceDateBetween(any(), any(), any())).thenAnswer(invocation -> attendance);
		calculator = new UnpaidDaysCalculator(workingDays, leaveRepository, attendanceRepository);
		staff = new StaffProfile(person, null, "EMP-1", new Designation("Teacher"), null, LocalDate.of(2025, 1, 1),
				EmploymentType.PERMANENT);
	}

	private void leave(LeaveType type, int fromDay, int toDay, double days) {
		leaves.add(new LeaveRequest(staff, type, null, LocalDate.of(2026, 3, fromDay), LocalDate.of(2026, 3, toDay), days, null));
	}

	private void mark(int day, AttendanceStatus status) {
		attendance.add(new StaffAttendance(person, null, LocalDate.of(2026, 3, day), status, null, null));
	}

	private BigDecimal compute() {
		return calculator.unpaidDays(staff, MARCH_1, MARCH_31);
	}

	@Test
	void unpaidLeaveOnWeekdaysIsCounted() {
		leave(unpaidType, 4, 5, 2); // Wednesday, Thursday

		assertThat(compute()).isEqualByComparingTo("2");
	}

	@Test
	void paidLeaveCostsNothing() {
		leave(paidType, 4, 5, 2);

		assertThat(compute()).isEqualByComparingTo("0");
	}

	@Test
	void weekendsAndHolidaysInsideUnpaidLeaveAreNotCounted() {
		leave(unpaidType, 6, 8, 1); // Friday to Sunday: only the Friday is a working day
		leave(unpaidType, 9, 11, 2); // Monday to Wednesday with the Tuesday holiday: 2 working days

		assertThat(compute()).isEqualByComparingTo("3");
	}

	@Test
	void aHalfDayLeaveCountsHalf() {
		leave(unpaidType, 4, 4, 0.5);

		assertThat(compute()).isEqualByComparingTo("0.5");
	}

	@Test
	void anAbsenceWithoutLeaveIsCountedAndAHalfDayAttendanceCountsHalf() {
		mark(4, AttendanceStatus.ABSENT);
		mark(5, AttendanceStatus.HALF_DAY);
		mark(6, AttendanceStatus.PRESENT);
		mark(7, AttendanceStatus.ABSENT); // Saturday: not a working day
		mark(10, AttendanceStatus.ABSENT); // holiday

		assertThat(compute()).isEqualByComparingTo("1.5");
	}

	@Test
	void anAbsenceCoveredByPaidLeaveIsNotCounted() {
		leave(paidType, 4, 4, 1);
		mark(4, AttendanceStatus.ABSENT);

		assertThat(compute()).isEqualByComparingTo("0");
	}

	@Test
	void anAbsenceOnAnUnpaidLeaveDayIsNotCountedTwice() {
		leave(unpaidType, 4, 4, 1);
		mark(4, AttendanceStatus.ABSENT);

		assertThat(compute()).isEqualByComparingTo("1");
	}

	@Test
	void overlappingUnpaidLeaveRequestsNeverCountADayMoreThanOnce() {
		leave(unpaidType, 4, 5, 2);
		leave(unpaidType, 5, 6, 2);

		assertThat(compute()).isEqualByComparingTo("3");
	}

	@Test
	void daysOutsideThePayableWindowAreIgnored() {
		leave(unpaidType, 9, 12, 3); // working days 9, 11, 12; only 11 and 12 fall in the window
		leave(unpaidType, 2, 3, 2); // entirely before the window
		mark(4, AttendanceStatus.ABSENT); // before the window
		mark(13, AttendanceStatus.ABSENT); // inside

		assertThat(calculator.unpaidDays(staff, LocalDate.of(2026, 3, 11), MARCH_31)).isEqualByComparingTo("3");
	}

	@Test
	void anEmptyWindowIsZero() {
		leave(unpaidType, 4, 5, 2);

		assertThat(calculator.unpaidDays(staff, LocalDate.of(2026, 3, 20), LocalDate.of(2026, 3, 19))).isEqualByComparingTo("0");
	}

	@Test
	void anAbsenceOnTheOtherHalfOfAHalfDayLeaveCountsTheRemainingHalf() {
		leave(paidType, 4, 4, 0.5);
		mark(4, AttendanceStatus.ABSENT);

		assertThat(compute()).isEqualByComparingTo("0.5");
	}

	@Test
	void aHalfDayUnpaidLeaveWithAnAbsenceIsOneDayInTotal() {
		leave(unpaidType, 4, 4, 0.5);
		mark(4, AttendanceStatus.ABSENT);

		assertThat(compute()).isEqualByComparingTo("1");
	}

	@Test
	void aHalfDayAttendanceUnderHalfDayPaidLeaveCostsNothing() {
		leave(paidType, 4, 4, 0.5);
		mark(4, AttendanceStatus.HALF_DAY);

		assertThat(compute()).isEqualByComparingTo("0");
	}

	@Test
	void aFullDayLeaveAbsorbsAnAbsenceAndNeverExceedsOneDay() {
		leave(paidType, 4, 4, 1);
		leave(unpaidType, 5, 5, 1);
		mark(4, AttendanceStatus.ABSENT);
		mark(5, AttendanceStatus.ABSENT);

		assertThat(compute()).isEqualByComparingTo("1");
	}
}
