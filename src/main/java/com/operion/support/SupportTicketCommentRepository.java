package com.operion.support;

import com.operion.common.persistence.PlatformPlane;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface SupportTicketCommentRepository extends JpaRepository<SupportTicketComment, Long> {

	List<SupportTicketComment> findByTicketIdOrderByCreatedAtAscIdAsc(Long ticketId);
}
