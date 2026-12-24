package com.operion.support.api;

import java.time.Instant;

import com.operion.support.SupportTicketComment;
import com.operion.support.SupportTicketCommentAuthor;

public record SupportTicketCommentResponse(Long id, Long ticketId, String authorType, String authorEmail, String body,
		Instant createdAt) {

	public static SupportTicketCommentResponse from(SupportTicketComment c) {
		return new SupportTicketCommentResponse(c.getId(), c.getTicket().getId(), c.getAuthorType().name(), c.getAuthorEmail(),
				c.getBody(), c.getCreatedAt());
	}

	/** Organisation view: platform staff emails are never exposed to schools. */
	public static SupportTicketCommentResponse forOrganisation(SupportTicketComment c) {
		String email = c.getAuthorType() == SupportTicketCommentAuthor.PLATFORM ? null : c.getAuthorEmail();
		return new SupportTicketCommentResponse(c.getId(), c.getTicket().getId(), c.getAuthorType().name(), email, c.getBody(),
				c.getCreatedAt());
	}
}
