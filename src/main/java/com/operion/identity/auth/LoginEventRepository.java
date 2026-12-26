package com.operion.identity.auth;

import org.springframework.data.jpa.repository.JpaRepository;

/** Not tenant-scoped by Hibernate: every query must filter on organisationId explicitly. */
public interface LoginEventRepository extends JpaRepository<LoginEvent, Long> {

	java.util.List<LoginEvent> findByOrganisationIdOrderByCreatedAtDesc(Long organisationId);

	java.util.List<LoginEvent> findByOrganisationIdAndUserIdOrderByCreatedAtDesc(Long organisationId, Long userId);

	/** One organisation's history, newest first; every filter optional. {@code email} is matched exactly, lower-cased (as stored). */
	@org.springframework.data.jpa.repository.Query("select e from LoginEvent e where e.organisationId = :organisationId "
			+ "and (:userId is null or e.userId = :userId) and (:outcome is null or e.outcome = :outcome) "
			+ "and (:email is null or e.email = :email) and (:from is null or e.createdAt >= :from) "
			+ "and (:to is null or e.createdAt <= :to) order by e.createdAt desc, e.id desc")
	org.springframework.data.domain.Page<LoginEvent> search(
			@org.springframework.data.repository.query.Param("organisationId") Long organisationId,
			@org.springframework.data.repository.query.Param("userId") Long userId,
			@org.springframework.data.repository.query.Param("outcome") LoginOutcome outcome,
			@org.springframework.data.repository.query.Param("email") String email,
			@org.springframework.data.repository.query.Param("from") java.time.Instant from,
			@org.springframework.data.repository.query.Param("to") java.time.Instant to,
			org.springframework.data.domain.Pageable pageable);

	/** Retention page for one organisation. */
	@org.springframework.data.jpa.repository.Query("select e.id from LoginEvent e where e.organisationId = :organisationId and e.createdAt < :cutoff")
	java.util.List<Long> findPurgeableIds(@org.springframework.data.repository.query.Param("organisationId") Long organisationId,
			@org.springframework.data.repository.query.Param("cutoff") java.time.Instant cutoff, org.springframework.data.domain.Pageable page);

	/** Flood guard: has this (organisation, lower-cased email) already got an event of this outcome since {@code since}? */
	@org.springframework.data.jpa.repository.Query("select count(e) > 0 from LoginEvent e where e.organisationId = :organisationId "
			+ "and e.outcome = :outcome and e.email = :email and e.createdAt >= :since")
	boolean existsRecent(@org.springframework.data.repository.query.Param("organisationId") Long organisationId,
			@org.springframework.data.repository.query.Param("outcome") LoginOutcome outcome,
			@org.springframework.data.repository.query.Param("email") String email,
			@org.springframework.data.repository.query.Param("since") java.time.Instant since);
}
