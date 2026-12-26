package com.operion.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Institution-side raise/list/get of support tickets. @DataJpaTest with the service built by hand, same approach
 * as PlatformCrmServicesTest. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class OrganisationSupportTicketServiceTest {

	@Autowired
	private SupportTicketRepository supportTicketRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private UserRepository userRepository;
	@Autowired
	private SupportTicketCommentRepository commentRepository;

	private SupportTicketService service;
	private Organisation orgA;
	private Organisation orgB;
	private User userA;

	@BeforeEach
	void setUp() {
		service = new SupportTicketService(supportTicketRepository, organisationRepository, userRepository, commentRepository);
		long n = System.nanoTime();
		orgA = organisationRepository.save(new Organisation("School A", "School A Trust", "a-" + n));
		orgB = organisationRepository.save(new Organisation("School B", "School B Trust", "b-" + n));
		TenantContext.set(orgA.getId(), null);
		userA = userRepository.save(new User("admin-" + n + "@a.example", null, "hash"));
	}

	@AfterEach
	void tearDown() {
		TenantContext.clear();
		commentRepository.deleteAll();
		supportTicketRepository.deleteAll();
	}

	@Test
	void raisedTicketIsOpenForTheOrgWithTheActorsEmail() {
		SupportTicket ticket = service.raiseForOrganisation(orgA.getId(), userA.getId(), "  Fees page broken ", "  Error 500 ",
				SupportTicketPriority.HIGH, "fees");

		SupportTicket stored = supportTicketRepository.findById(ticket.getId()).orElseThrow();
		assertThat(stored.getOrganisation().getId()).isEqualTo(orgA.getId());
		assertThat(stored.getRequesterEmail()).isEqualTo(userA.getEmail());
		assertThat(stored.getStatus()).isEqualTo(SupportTicketStatus.OPEN);
		assertThat(stored.getPriority()).isEqualTo(SupportTicketPriority.HIGH);
		assertThat(stored.getSubject()).isEqualTo("Fees page broken");
		assertThat(stored.getDescription()).isEqualTo("Error 500");
		assertThat(stored.getAssigneeEmail()).isNull();
		assertThat(stored.getModule()).isEqualTo("FEES");
		// visible to the platform admin's all-orgs list
		assertThat(supportTicketRepository.findAllByOrderByCreatedAtDesc()).extracting(SupportTicket::getId).contains(ticket.getId());
	}

	@Test
	void missingPriorityDefaultsToMedium() {
		SupportTicket ticket = service.raiseForOrganisation(orgA.getId(), userA.getId(), "Slow", null, null, null);

		assertThat(supportTicketRepository.findById(ticket.getId()).orElseThrow().getPriority()).isEqualTo(SupportTicketPriority.MEDIUM);
	}

	@Test
	void listReturnsOnlyTheCallersOrganisationsTickets() {
		SupportTicket mine = service.raiseForOrganisation(orgA.getId(), userA.getId(), "Mine", null, SupportTicketPriority.LOW, null);
		SupportTicket theirs = supportTicketRepository
				.save(new SupportTicket(orgB, "Theirs", null, SupportTicketPriority.LOW, "x@b.example", null));

		assertThat(service.listForOrganisation(orgA.getId())).extracting(SupportTicket::getId).containsExactly(mine.getId());
		assertThat(supportTicketRepository.findByOrganisationIdOrderByCreatedAtDesc(orgB.getId())).extracting(SupportTicket::getId)
				.containsExactly(theirs.getId());
	}

	@Test
	void anotherOrganisationsTicketIsNotFound() {
		SupportTicket theirs = supportTicketRepository
				.save(new SupportTicket(orgB, "Theirs", null, SupportTicketPriority.LOW, "x@b.example", null));

		assertThatThrownBy(() -> service.getForOrganisation(theirs.getId(), orgA.getId())).isInstanceOf(IllegalArgumentException.class);
		assertThat(service.getForOrganisation(theirs.getId(), orgB.getId()).getId()).isEqualTo(theirs.getId());
	}

	@Test
	void blankOrOverlongSubjectIsRejectedAndNothingSaved() {
		assertThatThrownBy(() -> service.raiseForOrganisation(orgA.getId(), userA.getId(), "   ", "d", null, null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.raiseForOrganisation(orgA.getId(), userA.getId(), null, "d", null, null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.raiseForOrganisation(orgA.getId(), userA.getId(), "x".repeat(256), "d", null, null))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(supportTicketRepository.findAll()).isEmpty();
	}

	@Test
	void missingModuleDefaultsToGeneral() {
		SupportTicket ticket = service.raiseForOrganisation(orgA.getId(), userA.getId(), "Slow", null, null, "  ");
		assertThat(ticket.getModule()).isEqualTo("GENERAL");
		assertThat(SupportTicketModule.label(ticket.getModule())).isEqualTo("General / other");
	}

	@Test
	void unknownModuleIsRejectedAndNothingSaved() {
		assertThatThrownBy(() -> service.raiseForOrganisation(orgA.getId(), userA.getId(), "Slow", null, null, "nope"))
				.isInstanceOf(InvalidRequestException.class).hasMessage("Unknown module nope");
		assertThat(supportTicketRepository.findAll()).isEmpty();
	}

	@Test
	void moduleOptionsStartWithGeneralAndCoverEveryAppModule() {
		var options = SupportTicketModule.options();
		assertThat(options.get(0).code()).isEqualTo("GENERAL");
		assertThat(options.get(1).code()).isEqualTo("SETTINGS");
		assertThat(options.get(1).label()).isEqualTo("Settings");
		assertThat(SupportTicketModule.parse("settings")).isEqualTo("SETTINGS");
		assertThat(options).extracting(o -> o.code())
				.containsAll(java.util.Arrays.stream(com.operion.modules.AppModule.values()).map(Enum::name).toList());
		assertThat(options).hasSize(com.operion.modules.AppModule.values().length + 2);
	}

	private SupportTicket raise() {
		return service.raiseForOrganisation(orgA.getId(), userA.getId(), "Subj", "Desc", SupportTicketPriority.LOW, null);
	}

	@Test
	void orgCanEditWhileOpenAndItPersists() {
		SupportTicket t = raise();
		service.editForOrganisation(t.getId(), orgA.getId(), " New ", " ", SupportTicketPriority.HIGH, "fees");
		SupportTicket stored = supportTicketRepository.findById(t.getId()).orElseThrow();
		assertThat(stored.getSubject()).isEqualTo("New");
		assertThat(stored.getDescription()).isNull();
		assertThat(stored.getPriority()).isEqualTo(SupportTicketPriority.HIGH);
		assertThat(stored.getModule()).isEqualTo("FEES");
	}

	@Test
	void editAllowedForOrgWhileInProgressRejectedOnceResolvedButAllowedForPlatform() {
		SupportTicket t = raise();
		service.changeStatus(t.getId(), SupportTicketStatus.IN_PROGRESS);
		service.editForOrganisation(t.getId(), orgA.getId(), "Still editable", null, null, null);
		assertThat(supportTicketRepository.findById(t.getId()).orElseThrow().getSubject()).isEqualTo("Still editable");
		service.changeStatus(t.getId(), SupportTicketStatus.RESOLVED);
		assertThatThrownBy(() -> service.editForOrganisation(t.getId(), orgA.getId(), "X", null, null, null))
				.isInstanceOf(InvalidRequestException.class).hasMessage("A ticket can't be edited once it is resolved or closed");
		service.edit(t.getId(), "By platform", null, null, null);
		SupportTicket stored = supportTicketRepository.findById(t.getId()).orElseThrow();
		assertThat(stored.getSubject()).isEqualTo("By platform");
		assertThat(stored.getPriority()).isEqualTo(SupportTicketPriority.LOW);
	}

	@Test
	void editOfAnotherOrgsTicketIsNotFound() {
		SupportTicket t = raise();
		assertThatThrownBy(() -> service.editForOrganisation(t.getId(), orgB.getId(), "X", null, null, null))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void commentsAreStoredWithAuthorTypeAndListedInOrder() {
		SupportTicket t = raise();
		service.commentAsOrganisation(t.getId(), orgA.getId(), userA.getId(), " first ");
		service.commentAsPlatform(t.getId(), "staff@operion.example", "second");
		var list = service.listCommentsForOrganisation(t.getId(), orgA.getId());
		assertThat(list).extracting(SupportTicketComment::getBody).containsExactly("first", "second");
		assertThat(list.get(0).getAuthorType()).isEqualTo(SupportTicketCommentAuthor.SCHOOL);
		assertThat(list.get(0).getAuthorEmail()).isEqualTo(userA.getEmail());
		assertThat(list.get(1).getAuthorType()).isEqualTo(SupportTicketCommentAuthor.PLATFORM);
		assertThat(service.listComments(t.getId())).hasSize(2);
	}

	@Test
	void blankCommentAndClosedTicketCommentRejected() {
		SupportTicket t = raise();
		assertThatThrownBy(() -> service.commentAsPlatform(t.getId(), "s@x.example", "  "))
				.isInstanceOf(InvalidRequestException.class).hasMessage("A comment can't be empty");
		service.changeStatus(t.getId(), SupportTicketStatus.CLOSED);
		assertThatThrownBy(() -> service.commentAsOrganisation(t.getId(), orgA.getId(), userA.getId(), "hi"))
				.isInstanceOf(InvalidRequestException.class).hasMessage("This ticket is closed");
	}

	@Test
	void otherOrgCannotListComments() {
		SupportTicket t = raise();
		assertThatThrownBy(() -> service.listCommentsForOrganisation(t.getId(), orgB.getId()))
				.isInstanceOf(IllegalArgumentException.class);
	}
}
