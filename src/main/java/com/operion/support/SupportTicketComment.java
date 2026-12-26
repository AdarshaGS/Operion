package com.operion.support;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One message on a support ticket's thread. Insert-only: comments are never edited or deleted. */
@Getter
@Entity
@Table(name = "support_ticket_comments")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class SupportTicketComment extends BaseEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "ticket_id")
	private SupportTicket ticket;

	@Enumerated(EnumType.STRING)
	@Column(name = "author_type", nullable = false, length = 20)
	private SupportTicketCommentAuthor authorType;

	@Column(name = "author_email", nullable = false)
	private String authorEmail;

	@Column(nullable = false, columnDefinition = "TEXT")
	private String body;

	public SupportTicketComment(SupportTicket ticket, SupportTicketCommentAuthor authorType, String authorEmail, String body) {
		this.ticket = ticket;
		this.authorType = authorType;
		this.authorEmail = authorEmail;
		this.body = body;
	}
}
