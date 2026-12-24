package com.operion.support;

import java.util.List;

import com.operion.common.InvalidRequestException;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.springframework.stereotype.Service;
import com.operion.common.persistence.PlatformTransactional;

@Service
public class SupportTicketService {

	private final SupportTicketRepository supportTicketRepository;
	private final OrganisationRepository organisationRepository;
	private final UserRepository userRepository;
	private final SupportTicketCommentRepository commentRepository;

	public SupportTicketService(SupportTicketRepository supportTicketRepository, OrganisationRepository organisationRepository,
			UserRepository userRepository, SupportTicketCommentRepository commentRepository) {
		this.commentRepository = commentRepository;
		this.userRepository = userRepository;
		this.supportTicketRepository = supportTicketRepository;
		this.organisationRepository = organisationRepository;
	}

	@PlatformTransactional
	public SupportTicket create(Long organisationId, String subject, String description, SupportTicketPriority priority,
			String requesterEmail, String module) {
		Organisation organisation = organisationRepository.findById(organisationId)
				.orElseThrow(() -> new IllegalArgumentException("No organisation with id " + organisationId));
		return supportTicketRepository.save(new SupportTicket(organisation, subject, description, priority, requesterEmail,
				SupportTicketModule.parse(module)));
	}

	public List<SupportTicket> all() {
		return supportTicketRepository.findAllByOrderByCreatedAtDesc();
	}

	public SupportTicket get(Long id) {
		return supportTicketRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No support ticket with id " + id));
	}

	@PlatformTransactional
	public SupportTicket changeStatus(Long id, SupportTicketStatus target) {
		SupportTicket ticket = get(id);
		ticket.changeStatus(target);
		return supportTicketRepository.save(ticket);
	}

	@PlatformTransactional
	public SupportTicket assign(Long id, String assigneeEmail) {
		SupportTicket ticket = get(id);
		ticket.assign(assigneeEmail);
		return supportTicketRepository.save(ticket);
	}

	/** Org-side entry point: the ticket lands in the same platform table the platform admin's list reads. The
	 * requester email is taken from the acting user, never from the caller's input. */
	@PlatformTransactional
	public SupportTicket raiseForOrganisation(Long organisationId, Long actorUserId, String subject, String description,
			SupportTicketPriority priority, String module) {
		String trimmedSubject = subject == null ? "" : subject.trim();
		if (trimmedSubject.isEmpty()) {
			throw new InvalidRequestException("A ticket needs a subject");
		}
		if (trimmedSubject.length() > 255) {
			throw new InvalidRequestException("The subject can be at most 255 characters");
		}
		User actor = userRepository.findById(actorUserId)
				.orElseThrow(() -> new IllegalArgumentException("No user with id " + actorUserId));
		String trimmedDescription = description == null || description.isBlank() ? null : description.trim();
		return create(organisationId, trimmedSubject, trimmedDescription, priority == null ? SupportTicketPriority.MEDIUM : priority,
				actor.getEmail(), module);
	}

	@PlatformTransactional(readOnly = true)
	public List<SupportTicket> listForOrganisation(Long organisationId) {
		return supportTicketRepository.findByOrganisationIdOrderByCreatedAtDesc(organisationId);
	}

	@PlatformTransactional(readOnly = true)
	public SupportTicket getForOrganisation(Long id, Long organisationId) {
		return supportTicketRepository.findByIdAndOrganisationId(id, organisationId)
				.orElseThrow(() -> new IllegalArgumentException("No support ticket with id " + id));
	}

	@PlatformTransactional
	public SupportTicket editForOrganisation(Long id, Long organisationId, String subject, String description,
			SupportTicketPriority priority, String module) {
		SupportTicket ticket = getForOrganisation(id, organisationId);
		if (ticket.getStatus() == SupportTicketStatus.RESOLVED || ticket.getStatus() == SupportTicketStatus.CLOSED) {
			throw new InvalidRequestException("A ticket can't be edited once it is resolved or closed");
		}
		return applyEdit(ticket, subject, description, priority, module);
	}

	@PlatformTransactional
	public SupportTicket edit(Long id, String subject, String description, SupportTicketPriority priority, String module) {
		return applyEdit(get(id), subject, description, priority, module);
	}

	private SupportTicket applyEdit(SupportTicket ticket, String subject, String description, SupportTicketPriority priority,
			String module) {
		String trimmedSubject = subject == null ? "" : subject.trim();
		if (trimmedSubject.isEmpty()) {
			throw new InvalidRequestException("A ticket needs a subject");
		}
		if (trimmedSubject.length() > 255) {
			throw new InvalidRequestException("The subject can be at most 255 characters");
		}
		String trimmedDescription = description == null || description.isBlank() ? null : description.trim();
		ticket.update(trimmedSubject, trimmedDescription, priority == null ? ticket.getPriority() : priority,
				SupportTicketModule.parse(module));
		return supportTicketRepository.save(ticket);
	}

	@PlatformTransactional(readOnly = true)
	public List<SupportTicketComment> listComments(Long ticketId) {
		get(ticketId);
		return commentRepository.findByTicketIdOrderByCreatedAtAscIdAsc(ticketId);
	}

	@PlatformTransactional(readOnly = true)
	public List<SupportTicketComment> listCommentsForOrganisation(Long ticketId, Long organisationId) {
		getForOrganisation(ticketId, organisationId);
		return commentRepository.findByTicketIdOrderByCreatedAtAscIdAsc(ticketId);
	}

	@PlatformTransactional
	public SupportTicketComment commentAsOrganisation(Long ticketId, Long organisationId, Long actorUserId, String body) {
		SupportTicket ticket = getForOrganisation(ticketId, organisationId);
		User actor = userRepository.findById(actorUserId)
				.orElseThrow(() -> new IllegalArgumentException("No user with id " + actorUserId));
		return addComment(ticket, SupportTicketCommentAuthor.SCHOOL, actor.getEmail(), body);
	}

	@PlatformTransactional
	public SupportTicketComment commentAsPlatform(Long ticketId, String platformAdminEmail, String body) {
		return addComment(get(ticketId), SupportTicketCommentAuthor.PLATFORM, platformAdminEmail, body);
	}

	private SupportTicketComment addComment(SupportTicket ticket, SupportTicketCommentAuthor author, String email, String body) {
		String trimmed = body == null ? "" : body.trim();
		if (trimmed.isEmpty()) {
			throw new InvalidRequestException("A comment can't be empty");
		}
		if (trimmed.length() > 5000) {
			throw new InvalidRequestException("A comment can be at most 5000 characters");
		}
		if (ticket.getStatus() == SupportTicketStatus.CLOSED) {
			throw new InvalidRequestException("This ticket is closed");
		}
		return commentRepository.save(new SupportTicketComment(ticket, author, email, trimmed));
	}
}
