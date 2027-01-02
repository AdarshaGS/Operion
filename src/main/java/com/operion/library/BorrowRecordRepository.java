package com.operion.library;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BorrowRecordRepository extends JpaRepository<BorrowRecord, Long> {

	Optional<BorrowRecord> findByBookCopyIdAndStatus(Long bookCopyId, BorrowStatus status);

	List<BorrowRecord> findByBorrowerIdAndStatus(Long borrowerId, BorrowStatus status);

	List<BorrowRecord> findByBorrowerIdOrderByBorrowedDateDesc(Long borrowerId);

	List<BorrowRecord> findByStatusOrderByDueDateAsc(BorrowStatus status);

	/** Books still out past their due date, longest overdue first. A campus keeps only loans of that campus's copies; null means every campus. */
	@Query("""
			select r from BorrowRecord r
			where r.status = com.operion.library.BorrowStatus.BORROWED and r.dueDate < :today
			and (:campusId is null or r.bookCopy.campus.id = :campusId)
			order by r.dueDate asc""")
	List<BorrowRecord> findOverdue(@Param("today") LocalDate today, @Param("campusId") Long campusId);

	long countByStatus(BorrowStatus status);

	long countByStatusAndDueDateBefore(BorrowStatus status, LocalDate dueDate);

	long countByBorrowerIdAndStatus(Long borrowerId, BorrowStatus status);

	/** One row per person with a book out: [person id, number of books]. */
	@Query("select r.borrower.id, count(r) from BorrowRecord r where r.status = com.operion.library.BorrowStatus.BORROWED group by r.borrower.id")
	List<Object[]> countActiveLoansPerBorrower();

	@Query("""
			select distinct r.borrower.id from BorrowRecord r
			where r.status = com.operion.library.BorrowStatus.BORROWED and r.dueDate < :today""")
	List<Long> findBorrowerIdsWithOverdueBooks(@Param("today") LocalDate today);

	/** People who work or study only at other campuses. Org-wide staff, and people who are neither staff nor students, are not included. */
	@Query("""
			select p.id from Person p
			where (exists (select s.id from StaffProfile s where s.person = p and s.campus.id <> :campusId)
				or exists (select e.id from StudentEnrollment e
					where e.student.person = p and e.current = true and e.section.schoolClass.campus.id <> :campusId))
			and not exists (select s2.id from StaffProfile s2 left join s2.campus c where s2.person = p and (c.id is null or c.id = :campusId))
			and not exists (select e2.id from StudentEnrollment e2
				where e2.student.person = p and e2.current = true and e2.section.schoolClass.campus.id = :campusId)""")
	List<Long> findPersonIdsOnlyAtOtherCampuses(@Param("campusId") Long campusId);

	boolean existsByBorrowerIdAndStatusAndDueDateBefore(Long borrowerId, BorrowStatus status, LocalDate dueDate);
}
