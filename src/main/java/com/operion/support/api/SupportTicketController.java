package com.operion.support.api;

import java.util.List;

import com.operion.platform.PlatformAdminRepository;
import com.operion.common.TenantContext;
import com.operion.support.SupportTicketModule;
import com.operion.support.SupportTicketPriority;
import com.operion.support.SupportTicketService;
import com.operion.support.SupportTicketStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Support / Issues (#277) - mounted under /api/v1/platform/**, gated purely by
 * PlatformAuthenticationInterceptor's URL prefix, same convention as every other
 * platform controller (see PlatformOrganisationController's javadoc). */
@RestController
@RequestMapping("/api/v1/platform/support-tickets")
public class SupportTicketController {

	private final SupportTicketService supportTicketService;

	private final PlatformAdminRepository platformAdminRepository;

	public SupportTicketController(SupportTicketService supportTicketService, PlatformAdminRepository platformAdminRepository) {
		this.platformAdminRepository = platformAdminRepository;
		this.supportTicketService = supportTicketService;
	}

	@GetMapping
	public List<SupportTicketResponse> all() {
		return supportTicketService.all().stream().map(SupportTicketResponse::from).toList();
	}

	@GetMapping("/modules")
	public List<SupportTicketModuleOption> modules() {
		return SupportTicketModule.options();
	}

	@GetMapping("/{id}")
	public SupportTicketResponse get(@PathVariable Long id) {
		return SupportTicketResponse.from(supportTicketService.get(id));
	}

	@PostMapping
	public SupportTicketResponse create(@RequestBody CreateSupportTicketRequest request) {
		return SupportTicketResponse.from(supportTicketService.create(request.organisationId(), request.subject(),
				request.description(), java.util.Objects.requireNonNullElse(SupportTicketPriorityParser.parse(request.priority()), SupportTicketPriority.MEDIUM), request.requesterEmail(), request.module()));
	}

	@PatchMapping("/{id}/status")
	public SupportTicketResponse changeStatus(@PathVariable Long id, @RequestBody ChangeSupportTicketStatusRequest request) {
		return SupportTicketResponse.from(supportTicketService.changeStatus(id, SupportTicketStatus.valueOf(request.status())));
	}

	@PatchMapping("/{id}/assignee")
	public SupportTicketResponse assign(@PathVariable Long id, @RequestBody AssignSupportTicketRequest request) {
		return SupportTicketResponse.from(supportTicketService.assign(id, request.assigneeEmail()));
	}

	@PatchMapping("/{id}")
	public SupportTicketResponse update(@PathVariable Long id, @RequestBody UpdateSupportTicketRequest request) {
		return SupportTicketResponse.from(supportTicketService.edit(id, request.subject(), request.description(),
				SupportTicketPriorityParser.parse(request.priority()), request.module()));
	}

	@GetMapping("/{id}/comments")
	public List<SupportTicketCommentResponse> comments(@PathVariable Long id) {
		return supportTicketService.listComments(id).stream().map(SupportTicketCommentResponse::from).toList();
	}

	/** The author email comes from the authenticated platform admin (TenantContext actor), never the request body. */
	@PostMapping("/{id}/comments")
	public SupportTicketCommentResponse comment(@PathVariable Long id, @RequestBody CreateSupportTicketCommentRequest request) {
		Long adminId = TenantContext.getActorId();
		String email = platformAdminRepository.findById(adminId)
				.orElseThrow(() -> new IllegalArgumentException("No platform admin with id " + adminId)).getEmail();
		return SupportTicketCommentResponse.from(supportTicketService.commentAsPlatform(id, email, request.body()));
	}
}
