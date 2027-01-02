package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import com.operion.audit.AuditLogService;
import com.operion.authorization.CampusScope;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** Group rules with the repositories mocked: validation is all-or-nothing, designations belong to one group, the default group is permanent. */
class AppraisalGroupServiceTest {

	private final AppraisalGroupRepository groupRepository = mock(AppraisalGroupRepository.class);
	private final AppraisalGroupDesignationRepository linkRepository = mock(AppraisalGroupDesignationRepository.class);
	private final KpiDefinitionRepository definitionRepository = mock(KpiDefinitionRepository.class);
	private final DesignationRepository designationRepository = mock(DesignationRepository.class);
	private final StaffProfileRepository staffProfileRepository = mock(StaffProfileRepository.class);
	private final CampusScope campusScope = mock(CampusScope.class);
	private final AuditLogService auditLogService = mock(AuditLogService.class);
	private final AppraisalGroupService service = new AppraisalGroupService(groupRepository, linkRepository, definitionRepository,
			designationRepository, staffProfileRepository, campusScope, auditLogService);

	private final AppraisalGroup defaultGroup = group(1L, "All staff", true);
	private final AppraisalGroup teachers = group(2L, "Teachers", false);

	private static AppraisalGroup group(Long id, String name, boolean isDefault) {
		AppraisalGroup g = new AppraisalGroup(name, isDefault, BigDecimal.valueOf(80), 1, true, null);
		ReflectionTestUtils.setField(g, "id", id);
		return g;
	}

	private static Designation designation(long id, String name) {
		Designation d = mock(Designation.class);
		when(d.getId()).thenReturn(id);
		when(d.getName()).thenReturn(name);
		return d;
	}

	private static KpiService.MetricUpdate metric(KpiMetric metric, boolean enabled) {
		return new KpiService.MetricUpdate(metric, enabled, 1, BigDecimal.valueOf(90), null);
	}

	private static AppraisalGroupService.GroupInput input(String name, List<Long> designationIds, int minMetrics, KpiService.MetricUpdate... metrics) {
		return new AppraisalGroupService.GroupInput(name, designationIds, BigDecimal.valueOf(80), minMetrics, true, null, List.of(metrics));
	}

	@BeforeEach
	void wire() {
		when(campusScope.allows(any())).thenReturn(true);
		when(groupRepository.findAll()).thenReturn(List.of(defaultGroup, teachers));
		when(groupRepository.findById(1L)).thenReturn(Optional.of(defaultGroup));
		when(groupRepository.findById(2L)).thenReturn(Optional.of(teachers));
		when(groupRepository.save(any())).thenAnswer(i -> {
			AppraisalGroup g = i.getArgument(0);
			if (g.getId() == null) {
				ReflectionTestUtils.setField(g, "id", 3L);
			}
			return g;
		});
		when(linkRepository.findAll()).thenReturn(List.of());
		when(designationRepository.findAllById(any())).thenAnswer(i -> ((Iterable<Long>) i.getArgument(0)).iterator().hasNext()
				? List.of(designation(10, "Teacher"), designation(11, "Clerk")).stream().filter(d -> java.util.stream.StreamSupport
						.stream(((Iterable<Long>) i.getArgument(0)).spliterator(), false).anyMatch(id -> id.equals(d.getId()))).toList()
				: List.of());
	}

	@Test
	void anExistingDefaultGroupIsNotCreatedAgain() {
		when(groupRepository.findDefault()).thenReturn(Optional.of(defaultGroup));

		service.list(null);

		verify(groupRepository, org.mockito.Mockito.never()).createDefaultIfMissing();
	}

	@Test
	void creatingAGroupSavesItsDesignationsAndMetricsTogether() {
		var view = service.create(input("Admin", List.of(10L), 1, metric(KpiMetric.STAFF_PRESENCE, true)));

		// The default group is created first, so a new group can never take its name.
		verify(groupRepository).createDefaultIfMissing();
		assertThat(view.id()).isEqualTo(3L);
		assertThat(view.isDefault()).isFalse();
		assertThat(view.designations()).extracting(AppraisalGroupService.DesignationRef::name).containsExactly("Teacher");
		assertThat(view.metrics()).hasSize(KpiMetric.values().length);
		verify(linkRepository).saveAll(anyList());
		verify(definitionRepository).saveAll(anyList());
		verify(auditLogService).record(eq("AppraisalGroup"), eq(3L), eq("CREATE"), eq(null), any());
	}

	@Test
	void aDesignationAlreadyInAnotherGroupIsRefusedByNameAndNothingIsSaved() {
		var link = mock(AppraisalGroupDesignation.class);
		when(link.getGroupId()).thenReturn(2L);
		when(link.getDesignationId()).thenReturn(10L);
		when(linkRepository.findAll()).thenReturn(List.of(link));

		assertThatThrownBy(() -> service.create(input("Admin", List.of(10L), 1)))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("Teacher").hasMessageContaining("Teachers");
		verify(groupRepository, never()).save(any());
		verify(definitionRepository, never()).saveAll(anyList());
	}

	@Test
	void aGroupMayKeepItsOwnDesignationsOnUpdate() {
		var link = mock(AppraisalGroupDesignation.class);
		when(link.getGroupId()).thenReturn(2L);
		when(link.getDesignationId()).thenReturn(10L);
		when(linkRepository.findAll()).thenReturn(List.of(link));
		when(linkRepository.findByGroupId(2L)).thenReturn(List.of(link));

		var view = service.update(2L, input("Teachers", List.of(10L), 1));

		assertThat(view.designations()).hasSize(1);
		// Unchanged links are neither deleted nor inserted again, so the unique key is never tripped.
		verify(linkRepository).deleteAll(List.of());
		verify(linkRepository).saveAll(List.of());
	}

	@Test
	void duplicateAndUnknownDesignationsAreRefused() {
		assertThatThrownBy(() -> service.create(input("Admin", List.of(10L, 10L), 1))).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.create(input("Admin", List.of(404L), 1))).isInstanceOf(IllegalArgumentException.class);
		verify(groupRepository, never()).save(any());
	}

	@Test
	void theNameIsRequiredShortAndUniqueIgnoringCase() {
		assertThatThrownBy(() -> service.create(input("  ", List.of(), 1))).isInstanceOf(InvalidRequestException.class).hasMessageContaining("name");
		assertThatThrownBy(() -> service.create(input("x".repeat(101), List.of(), 1))).isInstanceOf(InvalidRequestException.class).hasMessageContaining("100");
		assertThatThrownBy(() -> service.create(input("teachers", List.of(), 1))).isInstanceOf(InvalidRequestException.class).hasMessageContaining("already exists");
		// Renaming a group to its own name in another case is fine.
		assertThat(service.update(2L, input("TEACHERS", List.of(), 1)).name()).isEqualTo("TEACHERS");
	}

	@Test
	void minimumScoreAndRaisePercentAreRangeAndPrecisionChecked() {
		for (String bad : new String[] { "-1", "100.5", "80.25" }) {
			var request = new AppraisalGroupService.GroupInput("Admin", List.of(), new BigDecimal(bad), 1, true, null, List.of());
			assertThatThrownBy(() -> service.create(request)).isInstanceOf(InvalidRequestException.class).hasMessageContaining("minimum score");
		}
		for (String bad : new String[] { "0", "-5", "100.01", "5.123" }) {
			var request = new AppraisalGroupService.GroupInput("Admin", List.of(), BigDecimal.valueOf(80), 1, true, new BigDecimal(bad), List.of());
			assertThatThrownBy(() -> service.create(request)).isInstanceOf(InvalidRequestException.class).hasMessageContaining("raise");
		}
		assertThat(service.create(new AppraisalGroupService.GroupInput("Admin", List.of(), new BigDecimal("0"), 1, true, new BigDecimal("7.5"), List.of()))
				.raisePercent()).isEqualByComparingTo("7.5");
	}

	@Test
	void minimumMetricsCannotExceedTheMetricsTrackedButIsFreeWhenNoneAreTracked() {
		assertThatThrownBy(() -> service.create(input("Admin", List.of(), 3,
				metric(KpiMetric.STAFF_PRESENCE, true), metric(KpiMetric.STAFF_PUNCTUALITY, true), metric(KpiMetric.HOMEWORK_ISSUED, false))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("more than the 2 metrics");
		assertThatThrownBy(() -> service.create(input("Admin", List.of(), 0))).isInstanceOf(InvalidRequestException.class);
		verify(groupRepository, never()).save(any());

		assertThat(service.create(input("Admin", List.of(), 5)).minMetrics()).isEqualTo(5);
		assertThat(service.create(input("Other", List.of(), 2, metric(KpiMetric.STAFF_PRESENCE, true), metric(KpiMetric.STAFF_PUNCTUALITY, true))).minMetrics())
				.isEqualTo(2);
	}

	@Test
	void theMinimumIsCheckedAgainstStoredMetricsTooWhenTheSaveListsOnlySome() {
		KpiDefinition stored = new KpiDefinition(2L, KpiMetric.STAFF_PUNCTUALITY);
		stored.configure(true, 1, BigDecimal.valueOf(90), null);
		when(definitionRepository.findByGroupId(2L)).thenReturn(List.of(stored));

		assertThatThrownBy(() -> service.update(2L, input("Teachers", List.of(), 3, metric(KpiMetric.STAFF_PRESENCE, true))))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(service.update(2L, input("Teachers", List.of(), 2, metric(KpiMetric.STAFF_PRESENCE, true))).minMetrics()).isEqualTo(2);
	}

	@Test
	void aBadMetricNamesItAndSavesNothing() {
		assertThatThrownBy(() -> service.create(input("Admin", List.of(), 1,
				new KpiService.MetricUpdate(KpiMetric.STAFF_PRESENCE, true, 500, BigDecimal.valueOf(90), null))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining(KpiMetric.STAFF_PRESENCE.label());
		verify(groupRepository, never()).save(any());
		verify(definitionRepository, never()).saveAll(anyList());
	}

	@Test
	void theDefaultGroupCanBeRenamedAndConfiguredButTakesNoDesignations() {
		assertThatThrownBy(() -> service.update(1L, input("Everyone", List.of(10L), 1))).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("default group");

		var view = service.update(1L, input("Everyone", List.of(), 1, metric(KpiMetric.STAFF_PRESENCE, true)));

		assertThat(view.name()).isEqualTo("Everyone");
		assertThat(view.isDefault()).isTrue();
	}

	@Test
	void theDefaultGroupCannotBeDeleted() {
		assertThatThrownBy(() -> service.delete(1L)).isInstanceOf(InvalidRequestException.class).hasMessageContaining("default group");
		verify(groupRepository, never()).delete(any());
	}

	@Test
	void deletingAGroupRemovesItsDesignationsAndMetricsAndItsPeopleFallBackToTheDefaultGroup() {
		var link = mock(AppraisalGroupDesignation.class);
		when(link.getGroupId()).thenReturn(2L);
		when(link.getDesignationId()).thenReturn(10L);
		KpiDefinition metric = new KpiDefinition(2L, KpiMetric.STAFF_PRESENCE);
		when(linkRepository.findByGroupId(2L)).thenReturn(List.of(link));
		when(definitionRepository.findByGroupId(2L)).thenReturn(List.of(metric));

		service.delete(2L);

		verify(definitionRepository).deleteAll(List.of(metric));
		verify(linkRepository).deleteAll(List.of(link));
		verify(groupRepository).delete(teachers);
		verify(auditLogService).record(eq("AppraisalGroup"), eq(2L), eq("DELETE"), any(), eq(null));

		// After the delete the directory has only the default group, which now covers that designation's people.
		when(groupRepository.findAll()).thenReturn(List.of(defaultGroup));
		when(linkRepository.findAll()).thenReturn(List.of());
		var directory = service.directory();
		assertThat(directory.forDesignation(10L).rules().name()).isEqualTo("All staff");
	}

	@Test
	void aGroupOfAnotherOrganisationIsNotFoundForUpdateOrDelete() {
		// The tenant filter hides it, so the lookup is empty - the same answer as for an id that never existed.
		when(groupRepository.findById(77L)).thenReturn(Optional.empty());

		assertThatThrownBy(() -> service.update(77L, input("Admin", List.of(), 1))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.delete(77L)).isInstanceOf(IllegalArgumentException.class);
		verify(groupRepository, never()).delete(any());
	}

	@Test
	void anOrganisationWithoutADefaultRowIsTreatedAsHavingAnInMemoryDefault() {
		when(groupRepository.findAll()).thenReturn(List.of());

		var directory = service.directory();

		GroupRules rules = directory.forDesignation(null).rules();
		assertThat(rules.id()).isNull();
		assertThat(rules.minScore()).isEqualByComparingTo("80");
		assertThat(rules.minMetrics()).isEqualTo(1);
		assertThat(rules.requireManagerRating()).isTrue();
		assertThat(directory.forDesignation(10L).enabledMetrics()).isEmpty();
		assertThat(directory.groups()).hasSize(1);
	}

	@Test
	void directoryMapsDesignationsToTheirGroupAndEveryoneElseToTheDefault() {
		var link = mock(AppraisalGroupDesignation.class);
		when(link.getGroupId()).thenReturn(2L);
		when(link.getDesignationId()).thenReturn(10L);
		when(linkRepository.findAll()).thenReturn(List.of(link));

		var directory = service.directory();

		assertThat(directory.forDesignation(10L).rules().name()).isEqualTo("Teachers");
		assertThat(directory.forDesignation(11L).rules().name()).isEqualTo("All staff");
		assertThat(directory.forDesignation(null).rules().name()).isEqualTo("All staff");
		assertThat(directory.forGroup(404L).rules().name()).isEqualTo("All staff");
		assertThat(directory.groups()).extracting(g -> g.rules().name()).containsExactly("Teachers", "All staff");
	}

	@Test
	void listingCreatesTheDefaultIfMissingPutsItLastAndCountsOnlyVisibleActiveStaff() {
		var link = mock(AppraisalGroupDesignation.class);
		when(link.getGroupId()).thenReturn(2L);
		when(link.getDesignationId()).thenReturn(10L);
		when(linkRepository.findAll()).thenReturn(List.of(link));
		StaffProfile teacher = profile(10L, null);
		StaffProfile otherTeacher = profile(10L, 5L);
		StaffProfile clerk = profile(11L, null);
		when(campusScope.allows(5L)).thenReturn(false);
		when(staffProfileRepository.findByStatusIn(List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE)))
				.thenReturn(List.of(teacher, otherTeacher, clerk));

		var views = service.list(null);

		verify(groupRepository).createDefaultIfMissing();
		assertThat(views).extracting(AppraisalGroupService.GroupView::name).containsExactly("Teachers", "All staff");
		assertThat(views.get(0).staffCount()).isEqualTo(1);
		assertThat(views.get(0).designations()).extracting(AppraisalGroupService.DesignationRef::name).containsExactly("Teacher");
		assertThat(views.get(1).staffCount()).isEqualTo(1);
		assertThat(views.get(1).metrics()).hasSize(KpiMetric.values().length);
	}

	private StaffProfile profile(Long designationId, Long campusId) {
		StaffProfile p = mock(StaffProfile.class);
		Designation d = designation(designationId, designationId == 10L ? "Teacher" : "Clerk");
		when(p.getDesignation()).thenReturn(d);
		if (campusId != null) {
			com.operion.organisation.Campus campus = mock(com.operion.organisation.Campus.class);
			when(campus.getId()).thenReturn(campusId);
			when(p.getCampus()).thenReturn(campus);
		}
		return p;
	}
}
