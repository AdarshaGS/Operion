package com.operion.student;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.academic.SectionRepository;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.CampusScope;
import org.springframework.stereotype.Component;

/**
 * Applies the caller's campus limits ({@link CampusScope}) to students and sections. Path ids are checked by
 * {@link CampusScopeInterceptor}; controllers use this for ids in a request body and for lists. A record on another
 * campus gets the same 404 as a missing one; an id that does not exist passes through for the caller to report.
 */
@Component
public class StudentCampusAccess {

	private final CampusScope campusScope;
	private final StudentRepository studentRepository;
	private final SectionRepository sectionRepository;

	public StudentCampusAccess(CampusScope campusScope, StudentRepository studentRepository, SectionRepository sectionRepository) {
		this.campusScope = campusScope;
		this.studentRepository = studentRepository;
		this.sectionRepository = sectionRepository;
	}

	public boolean canSee(Long studentId) {
		return campusScope.isUnrestricted() || studentRepository.existsVisible(studentId, campusScope.campusIdsForQuery());
	}

	public void requireStudent(Long studentId) {
		if (studentId != null && !canSee(studentId) && studentRepository.existsById(studentId)) {
			throw new IllegalArgumentException("No student with id " + studentId);
		}
	}

	public void requireSection(Long sectionId) {
		if (sectionId != null && !campusScope.isUnrestricted()) {
			sectionRepository.findCampusIdById(sectionId)
					.ifPresent(campusId -> campusScope.requireCampus(campusId, "No section with id " + sectionId));
		}
	}

	/** Every student the caller may see. */
	public List<Student> visibleStudents() {
		return campusScope.isUnrestricted() ? studentRepository.findAll()
				: studentRepository.findAllVisible(campusScope.campusIdsForQuery());
	}

	public Set<Long> visibleStudentIds() {
		return visibleStudents().stream().map(Student::getId).collect(Collectors.toSet());
	}

	/** For bulk actions whose rows can name any campus: refused as a whole for a campus-limited caller. */
	public void requireAllCampuses(String action) {
		if (!campusScope.isUnrestricted()) {
			throw new AuthorizationDeniedException(action + " covers every campus, but your access is limited to some campuses");
		}
	}
}
