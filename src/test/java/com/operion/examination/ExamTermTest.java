package com.operion.examination;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.operion.academic.AcademicTerm;
import com.operion.academic.AcademicTermService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;

/** An exam may point at a term, but only a term of its own academic year, and that term then cannot be deleted. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, AcademicTermService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ExamTermTest {

	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private AcademicTermService termService;
	@Autowired private ExamRepository examRepository;

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void anExamTermMustBelongToTheExamsYearAndAUsedTermCannotBeDeleted() {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", "exam-term-school"));
		TenantContext.set(organisation.getId(), null);
		AcademicYear year = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		AcademicYear otherYear = academicYearRepository.save(new AcademicYear("2026-2027", LocalDate.of(2026, 6, 1), LocalDate.of(2027, 4, 30)));
		AcademicTerm term = termService.create(year.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 9, 30));
		AcademicTerm otherTerm = termService.create(otherYear.getId(), "Term 1", 1, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 9, 30));

		ExaminationService service = new ExaminationService(examRepository, null, null, null, null, null, null, null, null, null);

		assertThatThrownBy(() -> service.createExam(year, "Unit Test", ExamType.UNIT_TEST, otherTerm))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("does not belong");

		Exam exam = service.createExam(year, "Unit Test", ExamType.UNIT_TEST, term);
		assertThat(examRepository.findById(exam.getId()).orElseThrow().getTerm().getId()).isEqualTo(term.getId());
		assertThat(service.createExam(year, "No term", ExamType.UNIT_TEST).getTerm()).isNull();

		assertThatThrownBy(() -> termService.delete(year.getId(), term.getId()))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("used by an exam");
	}
}
