package com.operion.attendance.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.attendance.PeriodAttendanceService;
import com.operion.attendance.api.PeriodAttendanceResponses.Mode;
import com.operion.attendance.api.PeriodAttendanceResponses.PeriodRoster;
import com.operion.attendance.api.PeriodAttendanceResponses.PeriodSlot;
import com.operion.attendance.api.PeriodAttendanceResponses.SavePeriodMarksRequest;
import com.operion.attendance.api.PeriodAttendanceResponses.SubjectPercentageRow;
import com.operion.authorization.RequirePermission;
import com.operion.common.TenantContext;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Period-wise attendance (alongside daily). Every endpoint except /period-mode is a 400 while the organisation has it off. */
@RestController
@RequestMapping("/api/v1/attendance")
@RequirePermission("ATTENDANCE_VIEW")
public class PeriodAttendanceController {

	private final PeriodAttendanceService service;
	private final SectionRepository sectionRepository;

	public PeriodAttendanceController(PeriodAttendanceService service, SectionRepository sectionRepository) {
		this.service = service;
		this.sectionRepository = sectionRepository;
	}

	@GetMapping("/period-mode")
	public Mode mode() {
		return new Mode(service.isEnabled());
	}

	@GetMapping("/period-registers")
	public List<PeriodSlot> day(@RequestParam Long sectionId, @RequestParam LocalDate date) {
		return service.daySlots(section(sectionId), date).stream().map(s -> PeriodSlot.of(s, date)).toList();
	}

	@GetMapping("/my-periods")
	@RequirePermission(anyOf = { "ATTENDANCE_MARK", "ATTENDANCE_MARK_ANY_SECTION" })
	public List<PeriodSlot> myPeriods(@RequestParam LocalDate date) {
		return service.myPeriods(date, service.callerFor(TenantContext.getActorId())).stream()
				.map(s -> PeriodSlot.of(s, date)).toList();
	}

	@GetMapping("/period-registers/{sectionId}/{date}/{periodId}")
	@RequirePermission(anyOf = { "ATTENDANCE_MARK", "ATTENDANCE_MARK_ANY_SECTION" })
	public PeriodRoster load(@PathVariable Long sectionId, @PathVariable LocalDate date, @PathVariable Long periodId) {
		return PeriodRoster.of(service.load(section(sectionId), date, periodId, service.callerFor(TenantContext.getActorId())), date);
	}

	@PutMapping("/period-registers/{sectionId}/{date}/{periodId}")
	@RequirePermission(anyOf = { "ATTENDANCE_MARK", "ATTENDANCE_MARK_ANY_SECTION" })
	public PeriodRoster save(@PathVariable Long sectionId, @PathVariable LocalDate date, @PathVariable Long periodId,
			@Valid @RequestBody SavePeriodMarksRequest request) {
		var marks = request.marks().stream().map(PeriodAttendanceResponses::toEntry).toList();
		return PeriodRoster.of(service.saveDraft(section(sectionId), date, periodId, marks,
				service.callerFor(TenantContext.getActorId())), date);
	}

	@PostMapping("/period-registers/{sectionId}/{date}/{periodId}/submit")
	@RequirePermission(anyOf = { "ATTENDANCE_MARK", "ATTENDANCE_MARK_ANY_SECTION" })
	public PeriodRoster submit(@PathVariable Long sectionId, @PathVariable LocalDate date, @PathVariable Long periodId) {
		return PeriodRoster.of(service.submit(section(sectionId), date, periodId, service.callerFor(TenantContext.getActorId())), date);
	}

	@GetMapping("/reports/subject-percentage")
	public List<SubjectPercentageRow> subjectPercentage(@RequestParam Long sectionId, @RequestParam LocalDate from,
			@RequestParam LocalDate to) {
		return service.subjectPercentages(section(sectionId), from, to).stream().map(SubjectPercentageRow::of).toList();
	}

	private Section section(Long sectionId) {
		return sectionRepository.findById(sectionId)
				.orElseThrow(() -> new IllegalArgumentException("No section with id " + sectionId));
	}
}
