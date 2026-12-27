package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import com.operion.academic.TeacherAssignmentRepository;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import org.junit.jupiter.api.Test;

/** Staff reach their own performance only while the organisation's global configuration allows it. */
class MyPerformanceServiceTest {

	private static final Long PERSON = 9L;

	private final GlobalConfigurationService configuration = mock(GlobalConfigurationService.class);
	private final CallerPerson caller = mock(CallerPerson.class);
	private final TeacherAssignmentRepository assignments = mock(TeacherAssignmentRepository.class);
	private final StaffProfileRepository profiles = mock(StaffProfileRepository.class);
	private final KpiService kpiService = mock(KpiService.class);
	private final AppraisalService appraisalService = mock(AppraisalService.class);
	private final MyPerformanceService service =
			new MyPerformanceService(configuration, caller, assignments, profiles, kpiService, appraisalService);

	@Test
	void theSettingIsOffByDefault() {
		assertThat(GlobalConfigKey.STAFF_PERFORMANCE_SELF_VIEW.defaultValue()).isEqualTo("false");
	}

	@Test
	void everythingIsRefusedWhileTheSettingIsOff() {
		LocalDate day = LocalDate.of(2026, 12, 1);
		assertThatThrownBy(() -> service.scorecard(day, day)).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(service::cycles).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.appraisal(1L)).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.selfAppraise(1L, 4, "x")).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.addGoal(1L, "x", null)).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.acknowledge(1L)).isInstanceOf(AuthorizationDeniedException.class);
		verifyNoInteractions(kpiService, appraisalService);
	}

	@Test
	void activeStaffGetInWhenTheSettingIsOnAndOthersStillDoNot() {
		when(configuration.isEnabled(GlobalConfigKey.STAFF_PERFORMANCE_SELF_VIEW)).thenReturn(true);
		when(caller.personId()).thenReturn(PERSON);
		when(assignments.findByTeacherPersonId(PERSON)).thenReturn(List.of());
		when(profiles.findByPersonId(PERSON)).thenReturn(Optional.empty());
		assertThatThrownBy(service::cycles).isInstanceOf(AuthorizationDeniedException.class);

		StaffProfile profile = mock(StaffProfile.class);
		when(profile.getStatus()).thenReturn(StaffProfileStatus.ACTIVE);
		when(profiles.findByPersonId(PERSON)).thenReturn(Optional.of(profile));
		when(appraisalService.cycles()).thenReturn(List.of());
		assertThat(service.cycles()).isEmpty();
	}
}
