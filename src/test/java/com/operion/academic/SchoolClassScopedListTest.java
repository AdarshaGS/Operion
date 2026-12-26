package com.operion.academic;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** The class list behind the top-bar campus + academic-year scope: each filter optional, combinable. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class SchoolClassScopedListTest {

	@Autowired
	private SchoolClassRepository schoolClassRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private AcademicYearRepository academicYearRepository;
	@Autowired
	private CampusRepository campusRepository;
	@Autowired
	private GradeLevelRepository gradeLevelRepository;

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void filtersByCampusYearAndBoth() {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test Trust", "iso-scoped-list"));
		TenantContext.set(organisation.getId(), null);
		AcademicYear y1 = academicYearRepository.save(new AcademicYear("2024-2025", LocalDate.of(2024, 6, 1), LocalDate.of(2025, 4, 30)));
		AcademicYear y2 = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus main = campusRepository.save(new Campus("Main", "MAIN"));
		Campus north = campusRepository.save(new Campus("North", "NORTH"));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, "Primary"));
		schoolClassRepository.save(new SchoolClass(y1, main, grade, "5 old main"));
		schoolClassRepository.save(new SchoolClass(y2, main, grade, "5 main"));
		schoolClassRepository.save(new SchoolClass(y2, north, grade, "5 north"));

		assertThat(schoolClassRepository.findScoped(null, null)).hasSize(3);
		assertThat(schoolClassRepository.findScoped(null, main.getId())).extracting(SchoolClass::getDisplayName)
				.containsExactlyInAnyOrder("5 old main", "5 main");
		assertThat(schoolClassRepository.findScoped(y2.getId(), null)).extracting(SchoolClass::getDisplayName)
				.containsExactlyInAnyOrder("5 main", "5 north");
		assertThat(schoolClassRepository.findScoped(y2.getId(), main.getId())).extracting(SchoolClass::getDisplayName)
				.containsExactly("5 main");
	}
}
