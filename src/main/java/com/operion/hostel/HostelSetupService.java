package com.operion.hostel;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.LongStream;

import com.operion.audit.AuditLogService;
import com.operion.authorization.CampusScope;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Hostels, rooms, beds and wardens. Nothing that someone is staying in can be closed, retired or re-purposed. */
@Service
public class HostelSetupService {

	static final int MAX_BEDS_PER_ROOM = 100;
	static final int MAX_ROOMS_AT_ONCE = 100;
	static final int MAX_BEDS_AT_ONCE = 1000;
	private static final int MAX_ROOM_NUMBER_LENGTH = 30;
	/** At most 9 digits, so the number always fits; any earlier ones stay in the prefix. */
	private static final Pattern NUMBER_AT_END = Pattern.compile("(.*?)(\\d{1,9})");

	private final HostelRepository hostelRepository;
	private final HostelRoomRepository roomRepository;
	private final HostelBedRepository bedRepository;
	private final HostelStayRepository stayRepository;
	private final HostelWardenRepository wardenRepository;
	private final CampusRepository campusRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final CampusScope campusScope;
	private final HostelAccess access;
	private final AuditLogService auditLogService;

	public HostelSetupService(HostelRepository hostelRepository, HostelRoomRepository roomRepository, HostelBedRepository bedRepository,
			HostelStayRepository stayRepository, HostelWardenRepository wardenRepository, CampusRepository campusRepository,
			StaffProfileRepository staffProfileRepository, CampusScope campusScope, HostelAccess access, AuditLogService auditLogService) {
		this.hostelRepository = hostelRepository;
		this.roomRepository = roomRepository;
		this.bedRepository = bedRepository;
		this.stayRepository = stayRepository;
		this.wardenRepository = wardenRepository;
		this.campusRepository = campusRepository;
		this.staffProfileRepository = staffProfileRepository;
		this.campusScope = campusScope;
		this.access = access;
		this.auditLogService = auditLogService;
	}

	@Transactional(readOnly = true)
	public List<Hostel> list(Long campusId) {
		return access.visible(hostelRepository.findAllByOrderByNameAsc()).stream()
				.filter(hostel -> campusId == null || hostel.getCampus().getId().equals(campusId)).toList();
	}

	@Transactional(readOnly = true)
	public Hostel get(Long hostelId) {
		String missing = "No hostel with id " + hostelId;
		Hostel hostel = hostelRepository.findById(hostelId).orElseThrow(() -> new IllegalArgumentException(missing));
		access.require(hostel, missing);
		return hostel;
	}

	@Transactional
	public Hostel create(Long campusId, String name, HostelGenderPolicy genderPolicy) {
		String missing = "No campus with id " + campusId;
		Campus campus = campusRepository.findById(campusId).orElseThrow(() -> new IllegalArgumentException(missing));
		campusScope.requireCampus(campusId, missing);
		requireFreeName(campusId, name.trim());
		Hostel hostel = hostelRepository.save(new Hostel(campus, name.trim(), genderPolicy));
		auditLogService.record("Hostel", hostel.getId(), "HOSTEL_CREATED", null, describe(hostel));
		return hostel;
	}

	@Transactional
	public Hostel update(Long hostelId, String name, HostelGenderPolicy genderPolicy) {
		bedRepository.lockByHostel(hostelId);
		Hostel hostel = get(hostelId);
		if (!hostel.getName().equalsIgnoreCase(name.trim())) {
			requireFreeName(hostel.getCampus().getId(), name.trim());
		}
		if (hostel.getGenderPolicy() != genderPolicy && stayRepository.existsByBedRoomHostelIdAndStatus(hostelId, HostelStayStatus.ACTIVE)) {
			throw new IllegalStateException("Students are staying in this hostel, so who it is for cannot be changed");
		}
		Map<String, Object> before = describe(hostel);
		hostel.describe(name.trim(), genderPolicy);
		auditLogService.record("Hostel", hostelId, "HOSTEL_UPDATED", before, describe(hostel));
		return hostelRepository.save(hostel);
	}

	@Transactional
	public Hostel changeStatus(Long hostelId, HostelStatus status) {
		bedRepository.lockByHostel(hostelId);
		Hostel hostel = get(hostelId);
		if (status == HostelStatus.INACTIVE && stayRepository.existsByBedRoomHostelIdAndStatus(hostelId, HostelStayStatus.ACTIVE)) {
			throw new IllegalStateException("Students are still staying in this hostel. Vacate their beds first.");
		}
		Map<String, Object> before = describe(hostel);
		hostel.changeStatus(status);
		auditLogService.record("Hostel", hostelId, "HOSTEL_STATUS_CHANGED", before, describe(hostel));
		return hostelRepository.save(hostel);
	}

	/**
	 * Creates roomCount rooms on one floor, numbered upwards from firstRoomNumber, each with beds labelled 1 to bedsPerRoom.
	 * All or nothing: if any number is taken, no room is created.
	 */
	@Transactional
	public List<HostelRoom> addRooms(Long hostelId, String floor, String firstRoomNumber, String roomType, int roomCount, int bedsPerRoom) {
		Hostel hostel = get(hostelId);
		if (bedsPerRoom < 1 || bedsPerRoom > MAX_BEDS_PER_ROOM) {
			throw new InvalidRequestException("A room can have 1 to " + MAX_BEDS_PER_ROOM + " beds");
		}
		if (roomCount < 1 || roomCount > MAX_ROOMS_AT_ONCE) {
			throw new InvalidRequestException("You can add 1 to " + MAX_ROOMS_AT_ONCE + " rooms at a time");
		}
		if (roomCount * bedsPerRoom > MAX_BEDS_AT_ONCE) {
			throw new InvalidRequestException("You can add up to " + MAX_BEDS_AT_ONCE + " beds at a time. Add the rooms in smaller groups.");
		}
		List<String> numbers = roomNumbers(firstRoomNumber.trim(), roomCount);
		Set<String> taken = roomRepository.findByHostelId(hostelId).stream().map(room -> room.getRoomNumber().toLowerCase(Locale.ROOT))
				.collect(Collectors.toSet());
		List<String> clashes = numbers.stream().filter(number -> taken.contains(number.toLowerCase(Locale.ROOT))).toList();
		if (!clashes.isEmpty()) {
			throw new IllegalStateException("This hostel already has room " + String.join(", ", clashes) + ". No rooms were added.");
		}
		List<HostelRoom> rooms = new ArrayList<>();
		for (String number : numbers) {
			HostelRoom room = roomRepository.save(new HostelRoom(hostel, blankToNull(floor), number, blankToNull(roomType)));
			for (int i = 1; i <= bedsPerRoom; i++) {
				bedRepository.save(new HostelBed(room, String.valueOf(i)));
			}
			auditLogService.record("HostelRoom", room.getId(), "HOSTEL_ROOM_ADDED", null,
					Map.of("hostelId", hostelId, "roomNumber", number, "beds", bedsPerRoom));
			rooms.add(room);
		}
		return rooms;
	}

	/** Counts up the digits at the end and keeps their width: 101, 102 or A-09, A-10. */
	private static List<String> roomNumbers(String first, int count) {
		if (count == 1) {
			return List.of(first);
		}
		Matcher matcher = NUMBER_AT_END.matcher(first);
		if (!matcher.matches()) {
			throw new InvalidRequestException("To add several rooms, the first room number must end in a number, such as 101 or A-1");
		}
		String prefix = matcher.group(1);
		String digits = matcher.group(2);
		long start = Long.parseLong(digits);
		List<String> numbers = LongStream.range(start, start + count)
				.mapToObj(number -> prefix + String.format(Locale.ROOT, "%0" + digits.length() + "d", number)).toList();
		if (numbers.get(count - 1).length() > MAX_ROOM_NUMBER_LENGTH) {
			throw new InvalidRequestException("A room number can have up to " + MAX_ROOM_NUMBER_LENGTH + " characters");
		}
		return numbers;
	}

	@Transactional
	public HostelRoom updateRoom(Long roomId, String floor, String roomNumber, String roomType) {
		HostelRoom room = room(roomId);
		if (!room.getRoomNumber().equalsIgnoreCase(roomNumber.trim())) {
			requireFreeRoomNumber(room.getHostel().getId(), roomNumber.trim());
		}
		Map<String, Object> before = describe(room);
		room.describe(blankToNull(floor), roomNumber.trim(), blankToNull(roomType));
		auditLogService.record("HostelRoom", roomId, "HOSTEL_ROOM_UPDATED", before, describe(room));
		return roomRepository.save(room);
	}

	@Transactional
	public HostelRoom changeRoomStatus(Long roomId, HostelStatus status) {
		bedRepository.lockByRoom(roomId);
		HostelRoom room = room(roomId);
		if (status == HostelStatus.INACTIVE && stayRepository.existsByBedRoomIdAndStatus(roomId, HostelStayStatus.ACTIVE)) {
			throw new IllegalStateException("Students are still staying in this room. Vacate their beds first.");
		}
		String before = room.getStatus().name();
		room.changeStatus(status);
		auditLogService.record("HostelRoom", roomId, "HOSTEL_ROOM_STATUS_CHANGED", before, status.name());
		return roomRepository.save(room);
	}

	@Transactional
	public HostelRoom addBed(Long roomId, String label) {
		int beds = bedRepository.lockByRoom(roomId).size();
		HostelRoom room = room(roomId);
		if (beds >= MAX_BEDS_PER_ROOM) {
			throw new InvalidRequestException("A room can have 1 to " + MAX_BEDS_PER_ROOM + " beds");
		}
		if (bedRepository.existsByRoomIdAndLabelIgnoreCase(roomId, label.trim())) {
			throw new IllegalStateException("This room already has a bed called " + label.trim());
		}
		HostelBed bed = bedRepository.save(new HostelBed(room, label.trim()));
		auditLogService.record("HostelBed", bed.getId(), "HOSTEL_BED_ADDED", null, Map.of("roomId", roomId, "label", label.trim()));
		return room;
	}

	@Transactional
	public HostelRoom changeBedStatus(Long bedId, HostelBedStatus status) {
		String missing = "No hostel bed with id " + bedId;
		HostelBed bed = bedRepository.findByIdForUpdate(bedId).orElseThrow(() -> new IllegalArgumentException(missing));
		access.require(bed.getRoom().getHostel(), missing);
		if (status != HostelBedStatus.ACTIVE && stayRepository.existsByBedIdAndStatus(bedId, HostelStayStatus.ACTIVE)) {
			throw new IllegalStateException("A student is staying in this bed. Move them or vacate it first.");
		}
		String before = bed.getStatus().name();
		bed.changeStatus(status);
		bedRepository.save(bed);
		auditLogService.record("HostelBed", bedId, "HOSTEL_BED_STATUS_CHANGED", before, status.name());
		return bed.getRoom();
	}

	@Transactional(readOnly = true)
	public List<HostelWarden> wardens(Long hostelId) {
		get(hostelId);
		return wardenRepository.findByHostelIdOrderByFromDateDesc(hostelId);
	}

	/** Working staff who can look after the hostel: on its campus, or not tied to one. */
	@Transactional(readOnly = true)
	public List<StaffProfile> wardenOptions(Long hostelId) {
		Hostel hostel = get(hostelId);
		return staffProfileRepository.findByStatusIn(List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE)).stream()
				.filter(staff -> worksAt(staff, hostel)).toList();
	}

	@Transactional
	public HostelWarden addWarden(Long hostelId, Long staffProfileId, HostelWardenRole role, LocalDate fromDate) {
		// Locked before any other read, so two simultaneous requests for the same person wait for each other and the
		// second one sees the first one's row.
		StaffProfile staff = staffProfileRepository.findWithLockById(staffProfileId)
				.orElseThrow(() -> new IllegalArgumentException("No staff member with id " + staffProfileId));
		Hostel hostel = get(hostelId);
		if (staff.getStatus() != StaffProfileStatus.ACTIVE && staff.getStatus() != StaffProfileStatus.ON_LEAVE) {
			throw new IllegalStateException("This staff member no longer works here");
		}
		if (!worksAt(staff, hostel)) {
			throw new InvalidRequestException("This staff member works at a different campus from the hostel");
		}
		if (wardenRepository.existsOnDutyFrom(hostelId, staffProfileId, fromDate)) {
			throw new IllegalStateException("This staff member already looks after this hostel in that period");
		}
		HostelWarden warden = wardenRepository.save(new HostelWarden(hostel, staff, role, fromDate));
		auditLogService.record("HostelWarden", warden.getId(), "HOSTEL_WARDEN_ADDED", null,
				Map.of("hostelId", hostelId, "staffProfileId", staffProfileId, "role", role.name(), "fromDate", fromDate.toString()));
		return warden;
	}

	@Transactional
	public HostelWarden endWarden(Long wardenId, LocalDate toDate) {
		String missing = "No hostel warden with id " + wardenId;
		HostelWarden warden = wardenRepository.findById(wardenId).orElseThrow(() -> new IllegalArgumentException(missing));
		access.require(warden.getHostel(), missing);
		if (toDate.isBefore(warden.getFromDate())) {
			throw new InvalidRequestException("The last day cannot be before the first day (" + warden.getFromDate() + ")");
		}
		warden.end(toDate);
		auditLogService.record("HostelWarden", wardenId, "HOSTEL_WARDEN_ENDED", null, Map.of("toDate", toDate.toString()));
		return wardenRepository.save(warden);
	}

	/** Refuses a room the caller may not see. Called before a change, so that its locks are never taken for someone else's room. */
	@Transactional(readOnly = true)
	public void requireRoomVisible(Long roomId) {
		room(roomId);
	}

	private HostelRoom room(Long roomId) {
		String missing = "No hostel room with id " + roomId;
		HostelRoom room = roomRepository.findById(roomId).orElseThrow(() -> new IllegalArgumentException(missing));
		access.require(room.getHostel(), missing);
		return room;
	}

	private void requireFreeName(Long campusId, String name) {
		if (hostelRepository.existsByCampusIdAndNameIgnoreCase(campusId, name)) {
			throw new IllegalStateException("This campus already has a hostel called " + name);
		}
	}

	private void requireFreeRoomNumber(Long hostelId, String roomNumber) {
		if (roomRepository.existsByHostelIdAndRoomNumberIgnoreCase(hostelId, roomNumber)) {
			throw new IllegalStateException("This hostel already has a room " + roomNumber);
		}
	}

	private static boolean worksAt(StaffProfile staff, Hostel hostel) {
		return staff.getCampus() == null || staff.getCampus().getId().equals(hostel.getCampus().getId());
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	private static Map<String, Object> describe(HostelRoom room) {
		Map<String, Object> values = new LinkedHashMap<>();
		values.put("roomNumber", room.getRoomNumber());
		values.put("floor", room.getFloor());
		values.put("roomType", room.getRoomType());
		return values;
	}

	private static Map<String, Object> describe(Hostel hostel) {
		return Map.of("name", hostel.getName(), "genderPolicy", hostel.getGenderPolicy().name(), "status", hostel.getStatus().name());
	}
}
