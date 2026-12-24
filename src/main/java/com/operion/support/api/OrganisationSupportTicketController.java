package com.operion.support.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.support.SupportTicketModule;
import com.operion.support.SupportTicketPriority;
import com.operion.support.SupportTicketService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Institution-side support tickets: an org admin raises an issue and tracks its status. The ticket is the same
 * row the platform admin sees at /api/v1/platform/support-tickets. The organisation always comes from
 * TenantContext, never from the request. */
@RestController
@RequestMapping("/api/v1/support-tickets")
@RequirePermission("ORGANISATION_MANAGE")
public class OrganisationSupportTicketController {

	private final SupportTicketService supportTicketService;

	public OrganisationSupportTicketController(SupportTicketService supportTicketService) {
		this.supportTicketService = supportTicketService;
	}

	@PostMapping
	public SupportTicketResponse raise(@RequestBody CreateOrganisationSupportTicketRequest request) {
		SupportTicketPriority priority = null;
		if (request.priority() != null && !request.priority().isBlank()) {
			try {
				priority = SupportTicketPriority.valueOf(request.priority().trim().toUpperCase());
			} catch (IllegalArgumentException ex) {
				throw new InvalidRequestException("Unknown priority " + request.priority());
			}
		}
		return SupportTicketResponse.from(supportTicketService.raiseForOrganisation(TenantContext.getOrganisationId(),
				TenantContext.getActorId(), request.subject(), request.description(), priority, request.module()));
	}

	@GetMapping
	public List<SupportTicketResponse> list() {
		return supportTicketService.listForOrganisation(TenantContext.getOrganisationId()).stream()
				.map(SupportTicketResponse::from).toList();
	}

	@GetMapping("/modules")
	public List<SupportTicketModuleOption> modules() {
		return SupportTicketModule.options();
	}

	@GetMapping("/{id}")
	public SupportTicketResponse get(@PathVariable Long id) {
		return SupportTicketResponse.from(supportTicketService.getForOrganisation(id, TenantContext.getOrganisationId()));
	}

	@PatchMapping("/{id}")
	public SupportTicketResponse update(@PathVariable Long id, @RequestBody UpdateSupportTicketRequest request) {
		return SupportTicketResponse.from(supportTicketService.editForOrganisation(id, TenantContext.getOrganisationId(),
				request.subject(), request.description(), SupportTicketPriorityParser.parse(request.priority()), request.module()));
	}

	@GetMapping("/{id}/comments")
	public List<SupportTicketCommentResponse> comments(@PathVariable Long id) {
		return supportTicketService.listCommentsForOrganisation(id, TenantContext.getOrganisationId()).stream()
				.map(SupportTicketCommentResponse::forOrganisation).toList();
	}

	@PostMapping("/{id}/comments")
	public SupportTicketCommentResponse comment(@PathVariable Long id, @RequestBody CreateSupportTicketCommentRequest request) {
		return SupportTicketCommentResponse.forOrganisation(supportTicketService.commentAsOrganisation(id,
				TenantContext.getOrganisationId(), TenantContext.getActorId(), request.body()));
	}
}
