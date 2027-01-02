package com.operion.hostel.api;

import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.authorization.RequirePermission;
import com.operion.hostel.Hostel;
import com.operion.hostel.HostelBed;
import com.operion.hostel.HostelBedRepository;
import com.operion.hostel.HostelRoom;
import com.operion.hostel.HostelRoomRepository;
import com.operion.hostel.HostelSetupService;
import com.operion.hostel.HostelStay;
import com.operion.hostel.HostelStayRepository;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Hostels, rooms, beds and wardens. HostelSetupService limits every call to the hostels the caller may see;
 * the check before a change refuses the others before any lock is taken. */
@RestController
@RequestMapping("/api/v1/hostels")
@RequirePermission("HOSTEL_VIEW")
public class HostelController {

	private final HostelSetupService setupService;
	private final HostelRoomRepository roomRepository;
	private final HostelBedRepository bedRepository;
	private final HostelStayRepository stayRepository;

	public HostelController(HostelSetupService setupService, HostelRoomRepository roomRepository, HostelBedRepository bedRepository,
			HostelStayRepository stayRepository) {
		this.setupService = setupService;
		this.roomRepository = roomRepository;
		this.bedRepository = bedRepository;
		this.stayRepository = stayRepository;
	}

	@GetMapping
	public List<HostelResponse> list(@RequestParam(required = false) Long campusId) {
		return respond(setupService.list(campusId));
	}

	@PostMapping
	@RequirePermission("HOSTEL_SETUP")
	public HostelResponse create(@Valid @RequestBody CreateHostelRequest request) {
		return respond(setupService.create(request.campusId(), request.name(), request.genderPolicy()));
	}

	@PutMapping("/{id}")
	@RequirePermission("HOSTEL_SETUP")
	public HostelResponse update(@PathVariable Long id, @Valid @RequestBody UpdateHostelRequest request) {
		setupService.get(id);
		return respond(setupService.update(id, request.name(), request.genderPolicy()));
	}

	@PostMapping("/{id}/status")
	@RequirePermission("HOSTEL_SETUP")
	public HostelResponse changeStatus(@PathVariable Long id, @Valid @RequestBody ChangeHostelStatusRequest request) {
		setupService.get(id);
		return respond(setupService.changeStatus(id, request.status()));
	}

	@GetMapping("/{id}/rooms")
	public List<HostelRoomResponse> rooms(@PathVariable Long id) {
		setupService.get(id);
		return respondRooms(id, roomRepository.findByHostelId(id));
	}

	@PostMapping("/{id}/rooms")
	@RequirePermission("HOSTEL_SETUP")
	public List<HostelRoomResponse> addRooms(@PathVariable Long id, @Valid @RequestBody AddRoomsRequest request) {
		return respondRooms(id, setupService.addRooms(id, request.floor(), request.firstRoomNumber(), request.roomType(), request.roomCount(),
				request.bedsPerRoom()));
	}

	@PutMapping("/rooms/{roomId}")
	@RequirePermission("HOSTEL_SETUP")
	public HostelRoomResponse updateRoom(@PathVariable Long roomId, @Valid @RequestBody UpdateRoomRequest request) {
		return respond(setupService.updateRoom(roomId, request.floor(), request.roomNumber(), request.roomType()));
	}

	@PostMapping("/rooms/{roomId}/status")
	@RequirePermission("HOSTEL_SETUP")
	public HostelRoomResponse changeRoomStatus(@PathVariable Long roomId, @Valid @RequestBody ChangeHostelStatusRequest request) {
		setupService.requireRoomVisible(roomId);
		return respond(setupService.changeRoomStatus(roomId, request.status()));
	}

	@PostMapping("/rooms/{roomId}/beds")
	@RequirePermission("HOSTEL_SETUP")
	public HostelRoomResponse addBed(@PathVariable Long roomId, @Valid @RequestBody AddBedRequest request) {
		setupService.requireRoomVisible(roomId);
		return respond(setupService.addBed(roomId, request.label()));
	}

	@PostMapping("/beds/{bedId}/status")
	@RequirePermission("HOSTEL_SETUP")
	public HostelRoomResponse changeBedStatus(@PathVariable Long bedId, @Valid @RequestBody ChangeBedStatusRequest request) {
		return respond(setupService.changeBedStatus(bedId, request.status()));
	}

	@GetMapping("/{id}/wardens")
	public List<HostelWardenResponse> wardens(@PathVariable Long id) {
		return setupService.wardens(id).stream().map(HostelWardenResponse::from).toList();
	}

	@GetMapping("/{id}/warden-options")
	@RequirePermission("HOSTEL_SETUP")
	public List<WardenOptionResponse> wardenOptions(@PathVariable Long id) {
		return setupService.wardenOptions(id).stream().map(WardenOptionResponse::from)
				.sorted(Comparator.comparing(WardenOptionResponse::name)).toList();
	}

	@PostMapping("/{id}/wardens")
	@RequirePermission("HOSTEL_SETUP")
	public HostelWardenResponse addWarden(@PathVariable Long id, @Valid @RequestBody AddWardenRequest request) {
		return HostelWardenResponse.from(setupService.addWarden(id, request.staffProfileId(), request.role(), request.fromDate()));
	}

	@PostMapping("/wardens/{wardenId}/end")
	@RequirePermission("HOSTEL_SETUP")
	public HostelWardenResponse endWarden(@PathVariable Long wardenId, @Valid @RequestBody EndWardenRequest request) {
		return HostelWardenResponse.from(setupService.endWarden(wardenId, request.toDate()));
	}

	private HostelResponse respond(Hostel hostel) {
		return respond(List.of(hostel)).get(0);
	}

	private List<HostelResponse> respond(List<Hostel> hostels) {
		if (hostels.isEmpty()) {
			return List.of();
		}
		List<Long> ids = hostels.stream().map(Hostel::getId).toList();
		Map<Long, Long> beds = counts(bedRepository.countUsableByHostel(ids));
		Map<Long, Long> residents = counts(stayRepository.countResidentsByHostel(ids));
		return hostels.stream().map(hostel -> HostelResponse.from(hostel, beds.getOrDefault(hostel.getId(), 0L),
				residents.getOrDefault(hostel.getId(), 0L))).toList();
	}

	private static Map<Long, Long> counts(Collection<Object[]> rows) {
		Map<Long, Long> counts = new HashMap<>();
		rows.forEach(row -> counts.put((Long) row[0], (Long) row[1]));
		return counts;
	}

	private HostelRoomResponse respond(HostelRoom room) {
		return respondRooms(room.getHostel().getId(), List.of(room)).get(0);
	}

	private List<HostelRoomResponse> respondRooms(Long hostelId, List<HostelRoom> rooms) {
		Map<Long, HostelStay> stayByBed = stayRepository.findResidents(hostelId).stream()
				.collect(Collectors.toMap(stay -> stay.getBed().getId(), Function.identity()));
		Map<Long, List<HostelBed>> bedsByRoom = bedRepository.findByHostel(hostelId).stream()
				.collect(Collectors.groupingBy(bed -> bed.getRoom().getId()));
		return rooms.stream().map(room -> HostelRoomResponse.from(room, bedsByRoom.getOrDefault(room.getId(), List.of()).stream()
				.map(bed -> HostelBedResponse.from(bed, stayByBed.get(bed.getId()))).toList())).toList();
	}
}
