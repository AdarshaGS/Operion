package com.operion.academic;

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

import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.ClosedAcademicYearException;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;

@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, AcademicTermService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AcademicTermServiceTest {

	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private AcademicTermService termService;

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private AcademicYear year(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", slug));
		TenantContext.set(organisation.getId(), null);
		return academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
	}

	@Test
	void termsInsideTheYearAreListedInSequenceOrder() {
		AcademicYear year = year("term-ok");
		termService.create(year.getId(), "Term 2", 2, LocalDate.of(2025, 10, 1), LocalDate.of(2026, 4, 30));
		termService.create(year.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 9, 30));
		assertThat(termService.list(year.getId())).extracting(AcademicTerm::getName).containsExactly("Term 1", "Term 2");
	}

	@Test
	void overlappingTermIsRejectedButEditingATermInPlaceIsNot() {
		AcademicYear year = year("term-overlap");
		AcademicTerm one = termService.create(year.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 9, 30));
		assertThatThrownBy(() -> termService.create(year.getId(), "Term 2", 2, LocalDate.of(2025, 9, 30), LocalDate.of(2026, 1, 31)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("overlap");
		assertThat(termService.update(year.getId(), one.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 10, 15)).getEndDate())
				.isEqualTo(LocalDate.of(2025, 10, 15));
	}

	@Test
	void termOutsideTheYearOrWithBackwardsDatesIsRejected() {
		AcademicYear year = year("term-outside");
		assertThatThrownBy(() -> termService.create(year.getId(), "Early", 1, LocalDate.of(2025, 5, 1), LocalDate.of(2025, 8, 1)))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("within the academic year");
		assertThatThrownBy(() -> termService.create(year.getId(), "Backwards", 1, LocalDate.of(2025, 9, 1), LocalDate.of(2025, 8, 1)))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void duplicateSequenceOrNameIsRejected() {
		AcademicYear year = year("term-dup");
		termService.create(year.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 9, 30));
		assertThatThrownBy(() -> termService.create(year.getId(), "Other", 1, LocalDate.of(2025, 10, 1), LocalDate.of(2025, 12, 31)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("sequence");
		assertThatThrownBy(() -> termService.create(year.getId(), "term 1", 2, LocalDate.of(2025, 10, 1), LocalDate.of(2025, 12, 31)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("called");
	}

	@Test
	void editsAndDeletesAreRefusedOnceTheYearIsClosed() {
		AcademicYear year = year("term-closed");
		AcademicTerm term = termService.create(year.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 9, 30));
		AcademicYear closed = academicYearRepository.findById(year.getId()).orElseThrow();
		closed.close();
		academicYearRepository.save(closed);

		assertThatThrownBy(() -> termService.update(year.getId(), term.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 9, 1)))
				.isInstanceOf(ClosedAcademicYearException.class);
		assertThatThrownBy(() -> termService.delete(year.getId(), term.getId())).isInstanceOf(ClosedAcademicYearException.class);
		assertThatThrownBy(() -> termService.create(year.getId(), "Term 2", 2, LocalDate.of(2025, 10, 1), LocalDate.of(2025, 12, 1)))
				.isInstanceOf(ClosedAcademicYearException.class);
	}

	@Test
	void anUnusedTermCanBeDeleted() {
		AcademicYear year = year("term-delete");
		AcademicTerm term = termService.create(year.getId(), "Term 1", 1, LocalDate.of(2025, 6, 1), LocalDate.of(2025, 9, 30));
		termService.delete(year.getId(), term.getId());
		assertThat(termService.list(year.getId())).isEmpty();
	}
}
