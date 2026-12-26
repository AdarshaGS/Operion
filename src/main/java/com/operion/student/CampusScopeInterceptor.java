package com.operion.student;

import java.util.Map;

import com.operion.academic.SchoolClassRepository;
import com.operion.authorization.CampusScope;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.util.NumberUtils;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

/**
 * Campus access limits on single-record routes: runs after PermissionInterceptor, and for a campus-restricted caller
 * turns a {@code studentId} / {@code sectionId} / {@code classId} path variable that names a record on another
 * campus into the same 404 a missing id gets, so existence is not revealed. Ids that do not exist or do not parse
 * pass through to the controller. Lives in the student package (not authorization) because the core packages may
 * not depend on the verticals.
 * <p>
 * If this throws, Spring skips this interceptor's afterCompletion but still calls it for the earlier interceptors
 * that returned true - JwtAuthenticationInterceptor's afterCompletion clears TenantContext, exactly as when
 * PermissionInterceptor throws.
 */
@Component
public class CampusScopeInterceptor implements HandlerInterceptor {

	private final CampusScope campusScope;
	private final StudentCampusAccess campusAccess;
	private final SchoolClassRepository schoolClassRepository;

	public CampusScopeInterceptor(CampusScope campusScope, StudentCampusAccess campusAccess,
			SchoolClassRepository schoolClassRepository) {
		this.campusScope = campusScope;
		this.campusAccess = campusAccess;
		this.schoolClassRepository = schoolClassRepository;
	}

	@Override
	@SuppressWarnings("unchecked")
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		if (HttpMethod.OPTIONS.matches(request.getMethod())) {
			return true;
		}
		Map<String, String> variables = (Map<String, String>) request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE);
		if (variables == null || variables.isEmpty()) {
			return true;
		}
		Long studentId = parse(variables.get("studentId"));
		Long sectionId = parse(variables.get("sectionId"));
		Long classId = parse(variables.get("classId"));
		if (studentId == null && sectionId == null && classId == null) {
			return true;
		}
		if (campusScope.isUnrestricted()) {
			return true;
		}
		campusAccess.requireStudent(studentId);
		campusAccess.requireSection(sectionId);
		if (classId != null) {
			schoolClassRepository.findCampusIdById(classId)
					.ifPresent(campusId -> campusScope.requireCampus(campusId, "No class with id " + classId));
		}
		return true;
	}

	/** Reads the id exactly as Spring binds a {@code Long} path variable (it also takes "0x10", "#10" and spaces), so
	 * no spelling of an id reaches the controller unchecked. */
	private static Long parse(String value) {
		if (value == null || value.isEmpty()) {
			return null;
		}
		try {
			return NumberUtils.parseNumber(value, Long.class);
		} catch (IllegalArgumentException e) {
			return null;
		}
	}
}
