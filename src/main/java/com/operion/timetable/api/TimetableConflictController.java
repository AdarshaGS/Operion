package com.operion.timetable.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.timetable.TimetableConflictService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequirePermission("TIMETABLE_VIEW")
public class TimetableConflictController {

	private final TimetableConflictService conflictService;

	public TimetableConflictController(TimetableConflictService conflictService) {
		this.conflictService = conflictService;
	}

	/** Read-only audit of the year's timetable (default: the current year); empty list means no conflicts. */
	@GetMapping("/api/v1/timetable/conflicts")
	public List<TimetableConflictService.Conflict> conflicts(@RequestParam(required = false) Long academicYearId) {
		return conflictService.conflicts(academicYearId);
	}
}
