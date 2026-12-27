package com.operion.library;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BookRepository extends JpaRepository<Book, Long> {

	List<Book> findByStatus(BookStatus status);

	/** Active titles with a copy at the campus. A title without copies belongs to no campus yet, so it is only in the all-campuses list. */
	@Query("""
			select b from Book b
			where b.status = com.operion.library.BookStatus.ACTIVE
			and exists (select c.id from BookCopy c where c.book = b and c.campus.id = :campusId)
			order by b.id
			""")
	List<Book> findActiveForCampus(@Param("campusId") Long campusId);

	/** Books that can be issued now: at least one AVAILABLE copy at the campus, or at any campus when {@code campusId} is null. */
	@Query("""
			select b from Book b
			where b.status = com.operion.library.BookStatus.ACTIVE
			and exists (select c.id from BookCopy c
				where c.book = b
				and c.status = com.operion.library.BookCopyStatus.AVAILABLE
				and (:campusId is null or c.campus.id = :campusId))
			order by b.title
			""")
	List<Book> findIssuable(@Param("campusId") Long campusId);

	long countByStatus(BookStatus status);

	Optional<Book> findByIsbn(String isbn);
}
