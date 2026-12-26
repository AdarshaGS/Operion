package com.operion.examination;

import java.util.Collection;

import com.operion.academic.Section;
import com.operion.student.StudentEnrollment;
import org.springframework.stereotype.Component;

/** The one check behind "no marks or report-card writes once a section's year results are finalised". */
@Component
public class ResultLockGuard {

	private final SectionResultLockRepository lockRepository;

	public ResultLockGuard(SectionResultLockRepository lockRepository) {
		this.lockRepository = lockRepository;
	}

	public void requireNotFinalised(StudentEnrollment enrollment) {
		requireNotFinalised(enrollment.getSection(), enrollment.getAcademicYear() == null ? null : enrollment.getAcademicYear().getId());
	}

	public void requireNotFinalised(Collection<StudentEnrollment> enrollments) {
		enrollments.forEach(this::requireNotFinalised);
	}

	public void requireNotFinalised(Section section, Long academicYearId) {
		if (section == null || academicYearId == null) {
			return;
		}
		if (lockRepository.existsBySectionIdAndAcademicYearIdAndStatus(section.getId(), academicYearId, SectionResultLockStatus.FINALISED)) {
			throw new ResultsFinalisedException(label(section));
		}
	}

	static String label(Section section) {
		String className = section.getSchoolClass().getDisplayName() != null ? section.getSchoolClass().getDisplayName()
				: section.getSchoolClass().getGradeLevel().getName();
		return className + " " + section.getName();
	}
}
