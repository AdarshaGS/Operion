package com.operion.hostel.api;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.authorization.RequirePermission;
import com.operion.common.InvalidRequestException;
import com.operion.hostel.HostelSetupService;
import com.operion.hostel.HostelStay;
import com.operion.hostel.HostelStayRepository;
import com.operion.hostel.HostelStayService;
import com.operion.student.StudentCampusAccess;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Who stays where. Student ids arrive as parameters or in the body, so the campus check is made here explicitly. */
@RestController
@RequestMapping("/api/v1/hostels")
@RequirePermission("HOSTEL_VIEW")
public class HostelStayController {

	private final HostelStayService stayService;
	private final HostelSetupService setupService;
	private final HostelStayRepository stayRepository;
	private final StudentEnrollmentRepository enrollmentRepository;
	private final StudentCampusAccess campusAccess;

	public HostelStayController(HostelStayService stayService, HostelSetupService setupService, HostelStayRepository stayRepository,
			StudentEnrollmentRepository enrollmentRepository, StudentCampusAccess campusAccess) {
		this.stayService = stayService;
		this.setupService = setupService;
		this.stayRepository = stayRepository;
		this.enrollmentRepository = enrollmentRepository;
		this.campusAccess = campusAccess;
	}

	/** Exactly one of the two: a hostel's current residents, or one student's whole history. */
	@GetMapping("/stays")
	public List<HostelStayResponse> stays(@RequestParam(required = false) Long hostelId, @RequestParam(required = false) Long studentId) {
		if ((hostelId == null) == (studentId == null)) {
			throw new InvalidRequestException("Give either a hostel or a student");
		}
		if (hostelId != null) {
			setupService.get(hostelId);
			List<HostelStay> residents = stayRepository.findResidents(hostelId);
			Map<Long, StudentEnrollment> current = enrollmentRepository
					.findByStudentIdInAndCurrentTrue(residents.stream().map(stay -> stay.getStudent().getId()).toList()).stream()
					.collect(Collectors.toMap(enrollment -> enrollment.getStudent().getId(), Function.identity()));
			return residents.stream().map(stay -> HostelStayResponse.from(stay,
					current.getOrDefault(stay.getStudent().getId(), stay.getStudentEnrollment()))).toList();
		}
		campusAccess.requireStudent(studentId);
		return stayService.history(studentId).stream().map(HostelStayResponse::from).toList();
	}

	/** Students at the hostel's campus who have no bed yet and are not ruled out by who the hostel is for. */
	@GetMapping("/{id}/candidates")
	@RequirePermission("HOSTEL_ALLOCATE")
	public List<HostelCandidateResponse> candidates(@PathVariable Long id) {
		return stayService.candidates(id).stream().map(HostelCandidateResponse::from).toList();
	}

	/** Gives each student the next free bed. All or nothing. */
	@PostMapping("/{id}/stays")
	@RequirePermission("HOSTEL_ALLOCATE")
	public List<HostelStayResponse> allotStudents(@PathVariable Long id, @Valid @RequestBody AllotStudentsRequest request) {
		setupService.get(id);
		request.studentIds().forEach(campusAccess::requireStudent);
		return stayService.allotMany(id, request.roomId(), request.bedId(), request.studentIds(), request.fromDate(), request.feeCategoryId(),
				Boolean.TRUE.equals(request.genderConfirmed())).stream().map(HostelStayResponse::from).toList();
	}

	@PostMapping("/stays/{id}/change-bed")
	@RequirePermission("HOSTEL_ALLOCATE")
	public HostelStayResponse changeBed(@PathVariable Long id, @Valid @RequestBody ChangeBedRequest request) {
		stayService.requireVisible(id);
		return HostelStayResponse.from(
				stayService.changeBed(id, request.bedId(), request.date(), Boolean.TRUE.equals(request.genderConfirmed())));
	}

	@PostMapping("/stays/{id}/vacate")
	@RequirePermission("HOSTEL_ALLOCATE")
	public HostelStayResponse vacate(@PathVariable Long id, @Valid @RequestBody VacateBedRequest request) {
		return HostelStayResponse.from(stayService.vacate(id, request.toDate(), request.reason()));
	}

	@GetMapping("/stays/{id}/open-invoices")
	@RequirePermission("HOSTEL_ALLOCATE")
	public List<OpenInvoiceResponse> openInvoices(@PathVariable Long id) {
		return stayService.openInvoices(id).stream().map(OpenInvoiceResponse::from).toList();
	}

	/** The hostel fees that can be given while allotting, with the amount set for each class. */
	@GetMapping("/{id}/fees")
	@RequirePermission("HOSTEL_ALLOCATE")
	public List<HostelFeeResponse> fees(@PathVariable Long id) {
		return stayService.hostelFees(id).stream().map(HostelFeeResponse::from).toList();
	}
}
