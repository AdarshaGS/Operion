package com.operion.academic.api;

import java.util.List;

import com.operion.academic.WorkingCalendarEntry;
import com.operion.academic.WorkingCalendarEntryRepository;
import com.operion.academic.WorkingCalendarEntryType;
import com.operion.authorization.RequirePermission;
import com.operion.common.EnumParam;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.timetable.TimetableSubstitutionRepository;
import jakarta.validation.Valid;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** No dedicated service - a working calendar entry has no business rules beyond "save the
 * row", same as CampusController. Entries are hard-deletable (unlike most entities in this
 * codebase, which use a status field instead): nothing else ever references a
 * WorkingCalendarEntry id, so there's no history to preserve by keeping a cancelled row. */
@RestController
@RequestMapping("/api/v1/academic/working-calendar")
@RequirePermission("WORKING_CALENDAR_VIEW")
public class WorkingCalendarController {

	private final WorkingCalendarEntryRepository entryRepository;
	private final AcademicYearRepository academicYearRepository;
	private final CampusRepository campusRepository;
	private final TimetableSubstitutionRepository substitutionRepository;

	public WorkingCalendarController(WorkingCalendarEntryRepository entryRepository,
			AcademicYearRepository academicYearRepository, CampusRepository campusRepository,
			TimetableSubstitutionRepository substitutionRepository) {
		this.entryRepository = entryRepository;
		this.academicYearRepository = academicYearRepository;
		this.campusRepository = campusRepository;
		this.substitutionRepository = substitutionRepository;
	}

	@GetMapping
	public List<WorkingCalendarEntryResponse> list(@RequestParam Long academicYearId) {
		return entryRepository.findByAcademicYearIdOrderByDateAsc(academicYearId).stream()
				.map(WorkingCalendarEntryResponse::from).toList();
	}

	@PostMapping
	@RequirePermission("WORKING_CALENDAR_MANAGE")
	public WorkingCalendarEntryResponse create(@Valid @RequestBody CreateWorkingCalendarEntryRequest request) {
		AcademicYear academicYear = academicYearRepository.findById(request.academicYearId())
				.orElseThrow(() -> new IllegalArgumentException("No academic year with id " + request.academicYearId()));
		Campus campus = request.campusId() != null
				? campusRepository.findById(request.campusId())
						.orElseThrow(() -> new IllegalArgumentException("No campus with id " + request.campusId()))
				: null;
		WorkingCalendarEntryType type = EnumParam.parse(WorkingCalendarEntryType.class, request.type());
		if (request.date().isBefore(academicYear.getStartDate()) || request.date().isAfter(academicYear.getEndDate())) {
			throw new InvalidRequestException("Date " + request.date() + " is outside the academic year ("
					+ academicYear.getStartDate() + " to " + academicYear.getEndDate() + ")");
		}
		boolean taken = campus == null
				? entryRepository.existsByAcademicYearIdAndDateAndCampusIsNull(academicYear.getId(), request.date())
				: entryRepository.existsByAcademicYearIdAndDateAndCampusId(academicYear.getId(), request.date(), campus.getId());
		if (taken) {
			throw new IllegalStateException("A working calendar rule already exists for " + request.date());
		}
		if (type == WorkingCalendarEntryType.HOLIDAY) {
			long booked = substitutionRepository.findByOrganisationIdAndDate(TenantContext.getOrganisationId(), request.date()).stream()
					.filter(sub -> campus == null || campus.getId().equals(sub.getEntry().getSection().getSchoolClass().getCampus().getId()))
					.count();
			if (booked > 0) {
				throw new IllegalStateException(booked + " substitution(s) are already booked on " + request.date()
						+ " - remove them before marking it a holiday");
			}
		}
		WorkingCalendarEntry entry = new WorkingCalendarEntry(academicYear, campus, request.date(), request.label(), type);
		return WorkingCalendarEntryResponse.from(entryRepository.save(entry));
	}

	@DeleteMapping("/{id}")
	@RequirePermission("WORKING_CALENDAR_MANAGE")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@PathVariable Long id) {
		entryRepository.deleteById(id);
	}
}
