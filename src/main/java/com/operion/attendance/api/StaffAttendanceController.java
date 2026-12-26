package com.operion.attendance.api;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.attendance.AttendanceService;
import com.operion.attendance.AttendanceStatus;
import com.operion.attendance.StaffAttendance;
import com.operion.attendance.StaffAttendanceRepository;
import com.operion.authorization.RequirePermission;
import com.operion.calendar.NonWorkingDay;
import com.operion.calendar.WorkingDayService;
import com.operion.common.EnumParam;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import jakarta.validation.Valid;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/attendance/staff")
@RequirePermission("STAFF_ATTENDANCE_VIEW")
public class StaffAttendanceController {

	private final AttendanceService attendanceService;
	private final PersonRepository personRepository;
	private final CampusRepository campusRepository;
	private final StaffAttendanceRepository staffAttendanceRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final WorkingDayService workingDayService;

	public StaffAttendanceController(AttendanceService attendanceService, PersonRepository personRepository,
			CampusRepository campusRepository, StaffAttendanceRepository staffAttendanceRepository,
			StaffProfileRepository staffProfileRepository, WorkingDayService workingDayService) {
		this.staffProfileRepository = staffProfileRepository;
		this.workingDayService = workingDayService;
		this.attendanceService = attendanceService;
		this.personRepository = personRepository;
		this.campusRepository = campusRepository;
		this.staffAttendanceRepository = staffAttendanceRepository;
	}

	@PostMapping
	@RequirePermission("STAFF_ATTENDANCE_MARK")
	public StaffAttendanceResponse mark(@Valid @RequestBody CheckInStaffRequest request) {
		Person person = personRepository.findById(request.personId())
				.orElseThrow(() -> new IllegalArgumentException("No person with id " + request.personId()));
		Campus campus = campusRepository.findById(request.campusId())
				.orElseThrow(() -> new IllegalArgumentException("No campus with id " + request.campusId()));
		requireWorkingDay(campus, request.attendanceDate());

		StaffAttendance attendance = attendanceService.markStaffAttendance(person, campus, request.attendanceDate(),
				EnumParam.parse(AttendanceStatus.class, request.status()), request.checkInTime(), request.remarks());
		return StaffAttendanceResponse.from(attendance);
	}

	@PatchMapping("/{attendanceId}/check-out")
	@RequirePermission("STAFF_ATTENDANCE_MARK")
	public StaffAttendanceResponse checkOut(@PathVariable Long attendanceId, @Valid @RequestBody CheckOutStaffRequest request) {
		StaffAttendance attendance = staffAttendanceRepository.findById(attendanceId)
				.orElseThrow(() -> new IllegalArgumentException("No staff attendance with id " + attendanceId));

		return StaffAttendanceResponse.from(attendanceService.checkOutStaff(attendance, request.checkOutTime()));
	}

	@GetMapping
	public List<StaffAttendanceResponse> list(@RequestParam Long campusId, @RequestParam LocalDate date) {
		return staffAttendanceRepository.findByCampusIdAndAttendanceDate(campusId, date).stream()
				.map(StaffAttendanceResponse::from)
				.toList();
	}

	/** Teaching staff (an ACTIVE teacher assignment in the year) of the campus, with that day's attendance if any. */
	@GetMapping("/roster")
	public List<StaffRosterRowResponse> roster(@RequestParam Long campusId, @RequestParam Long academicYearId,
			@RequestParam LocalDate date) {
		List<StaffProfile> teachers = staffProfileRepository.findTeachingStaffForRoster(campusId, academicYearId,
				List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE));
		Map<Long, StaffAttendance> marked = staffAttendanceRepository.findByAttendanceDate(date).stream()
				.collect(Collectors.toMap(a -> a.getPerson().getId(), Function.identity(), (a, b) -> a));
		return teachers.stream().map(profile -> {
			Person person = profile.getPerson();
			StaffAttendance attendance = marked.get(person.getId());
			return new StaffRosterRowResponse(person.getId(), person.getFirstName() + " " + person.getLastName(),
					profile.getEmployeeCode(), profile.getDesignation().getName(),
					attendance == null ? null : StaffAttendanceResponse.from(attendance));
		}).toList();
	}

	/** Marks several staff at once, all or nothing; a person already marked that day rejects the whole batch. */
	@PostMapping("/bulk")
	@RequirePermission("STAFF_ATTENDANCE_MARK")
	@Transactional
	public List<StaffAttendanceResponse> markBulk(@Valid @RequestBody BulkStaffMarkRequest request) {
		Campus campus = campusRepository.findById(request.campusId())
				.orElseThrow(() -> new IllegalArgumentException("No campus with id " + request.campusId()));
		requireWorkingDay(campus, request.attendanceDate());
		List<AttendanceService.StaffMark> marks = request.marks().stream().map(mark -> {
			StaffProfile profile = staffProfileRepository.findByPersonId(mark.personId())
					.orElseThrow(() -> new IllegalArgumentException("Person " + mark.personId() + " is not a staff member"));
			if (profile.getStatus() != StaffProfileStatus.ACTIVE && profile.getStatus() != StaffProfileStatus.ON_LEAVE) {
				throw new IllegalArgumentException("Person " + mark.personId() + " is not an active staff member");
			}
			return new AttendanceService.StaffMark(profile.getPerson(),
					EnumParam.parse(AttendanceStatus.class, mark.status()), mark.checkInTime(), mark.remarks());
		}).toList();
		return attendanceService.markStaffAttendanceBulk(campus, request.attendanceDate(), marks).stream()
				.map(StaffAttendanceResponse::from).toList();
	}

	/** Whether staff attendance can be taken on this day for the campus: not on a holiday or a weekly off. */
	@GetMapping("/day-status")
	public AttendanceDayStatusResponse dayStatus(@RequestParam Long campusId, @RequestParam LocalDate date) {
		NonWorkingDay off = workingDayService.nonWorkingDays(date, date, campusId).get(date);
		return off == null ? new AttendanceDayStatusResponse(date, true, null, null)
				: new AttendanceDayStatusResponse(date, false, off.kind().name(), off.label());
	}

	/** Same rule as the student register: no attendance on a holiday or a weekly off for this campus. */
	private void requireWorkingDay(Campus campus, LocalDate date) {
		NonWorkingDay off = workingDayService.nonWorkingDays(date, date, campus.getId()).get(date);
		if (off != null) {
			throw new IllegalStateException("Attendance cannot be marked on " + date + ": "
					+ (off.kind() == NonWorkingDay.Kind.HOLIDAY ? "it is a holiday (" + off.label() + ")" : "it is a weekly off"));
		}
	}
}
