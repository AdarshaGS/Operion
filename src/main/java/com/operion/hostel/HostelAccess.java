package com.operion.hostel;

import java.util.List;
import java.util.Set;

import com.operion.authorization.CampusScope;
import com.operion.authorization.PermissionChecker;
import com.operion.calendar.WorkingDayService;
import com.operion.common.TenantContext;
import org.springframework.stereotype.Component;

/**
 * Which hostels the caller may see or act on, on top of the permission on each endpoint. HOSTEL_SETUP holders (and
 * Owners) see every hostel on their campuses; anyone else only those they are currently a warden of. A hostel outside
 * that is reported as missing, so its existence is not revealed.
 */
@Component
public class HostelAccess {

	private final CampusScope campusScope;
	private final PermissionChecker permissionChecker;
	private final HostelWardenRepository wardenRepository;
	private final WorkingDayService workingDayService;

	public HostelAccess(CampusScope campusScope, PermissionChecker permissionChecker, HostelWardenRepository wardenRepository,
			WorkingDayService workingDayService) {
		this.campusScope = campusScope;
		this.permissionChecker = permissionChecker;
		this.wardenRepository = wardenRepository;
		this.workingDayService = workingDayService;
	}

	public List<Hostel> visible(List<Hostel> hostels) {
		Long userId = TenantContext.getActorId();
		boolean all = permissionChecker.holdsAny(userId, Set.of("HOSTEL_SETUP"));
		Set<Long> own = all || userId == null ? Set.of() : wardenRepository.findHostelIdsLookedAfterBy(userId, workingDayService.today());
		return hostels.stream()
				.filter(hostel -> campusScope.allows(hostel.getCampus().getId()))
				.filter(hostel -> all || own.contains(hostel.getId()))
				.toList();
	}

	public void require(Hostel hostel, String notFoundMessage) {
		if (visible(List.of(hostel)).isEmpty()) {
			throw new IllegalArgumentException(notFoundMessage);
		}
	}
}
