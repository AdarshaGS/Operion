package com.operion.library;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.UserRepository;
import com.operion.organisation.Campus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Owns the book catalog, copy registry, borrow lifecycle, and fines. Enforces one
 * ACTIVE (BORROWED) BorrowRecord per BookCopy - a physical copy can't be lent to two
 * people at once - and keeps BookCopy.status in sync with issue/return/lost actions.
 * Borrower type (student vs. staff, for #169's per-type policy) is read off whether the
 * borrower Person has a StaffProfile - no role-name hardcoding, same "existence of a
 * role-specific profile" signal StudentRepository/StaffProfileRepository already expose
 * elsewhere.
 */
@Service
public class LibraryService {

	private final BookRepository bookRepository;
	private final BookCopyRepository bookCopyRepository;
	private final BorrowRecordRepository borrowRecordRepository;
	private final FineRepository fineRepository;
	private final LibrarySettingsRepository librarySettingsRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final UserRepository userRepository;

	public LibraryService(BookRepository bookRepository, BookCopyRepository bookCopyRepository,
			BorrowRecordRepository borrowRecordRepository, FineRepository fineRepository,
			LibrarySettingsRepository librarySettingsRepository, StaffProfileRepository staffProfileRepository,
			UserRepository userRepository) {
		this.bookRepository = bookRepository;
		this.bookCopyRepository = bookCopyRepository;
		this.borrowRecordRepository = borrowRecordRepository;
		this.fineRepository = fineRepository;
		this.librarySettingsRepository = librarySettingsRepository;
		this.staffProfileRepository = staffProfileRepository;
		this.userRepository = userRepository;
	}

	public Book createBook(String isbn, String title, String author, String publisher, String category, String edition) {
		requireTitle(title);
		String cleanIsbn = blankToNull(isbn);
		requireIsbnFree(cleanIsbn, null);
		return bookRepository.save(new Book(cleanIsbn, title.trim(), author, publisher, category, edition));
	}

	public Book updateBook(Book book, String isbn, String title, String author, String publisher, String category, String edition) {
		requireTitle(title);
		String cleanIsbn = blankToNull(isbn);
		requireIsbnFree(cleanIsbn, book.getId());
		book.update(cleanIsbn, title.trim(), author, publisher, category, edition);
		return bookRepository.save(book);
	}

	@Transactional
	public Book withdrawBook(Book book) {
		if (bookCopyRepository.existsByBookIdAndStatus(book.getId(), BookCopyStatus.BORROWED)) {
			throw new IllegalStateException("A copy of this book is on loan; take it back before withdrawing the book");
		}
		book.withdraw();
		// A lost copy keeps LOST - its borrow record and fine refer to that outcome.
		for (BookCopy copy : bookCopyRepository.findByBookId(book.getId())) {
			if (copy.getStatus() != BookCopyStatus.LOST) {
				copy.changeStatus(BookCopyStatus.WITHDRAWN);
				bookCopyRepository.save(copy);
			}
		}
		return bookRepository.save(book);
	}

	public BookCopy addCopy(Book book, Campus campus, String accessionNumber, LocalDate acquiredDate, String shelfLocation) {
		if (accessionNumber == null || accessionNumber.isBlank()) {
			throw new InvalidRequestException("An accession number is required");
		}
		return bookCopyRepository.save(new BookCopy(book, campus, accessionNumber.trim(), acquiredDate, shelfLocation));
	}

	public BookCopy updateCopyShelfLocation(BookCopy bookCopy, String shelfLocation) {
		bookCopy.updateShelfLocation(shelfLocation);
		return bookCopyRepository.save(bookCopy);
	}

	@Transactional
	public BorrowRecord issue(BookCopy bookCopy, Person borrower, LocalDate borrowedDate, LocalDate dueDate) {
		if (borrowedDate == null) {
			throw new InvalidRequestException("A borrowed date is required");
		}
		if (dueDate != null && dueDate.isBefore(borrowedDate)) {
			throw new InvalidRequestException("The due date cannot be before the borrowed date");
		}
		if (bookCopy.getBook().getStatus() == BookStatus.WITHDRAWN) {
			throw new IllegalStateException("This book has been withdrawn from the catalogue and its copies cannot be issued");
		}
		if (bookCopy.getStatus() != BookCopyStatus.AVAILABLE) {
			throw new IllegalStateException("Copy " + bookCopy.getAccessionNumber() + " of \"" + bookCopy.getBook().getTitle()
					+ "\" is not available, it is " + bookCopy.getStatus().name().toLowerCase(Locale.ROOT));
		}

		boolean staff = staffProfileRepository.findByPersonId(borrower.getId()).isPresent();
		LibrarySettings settings = currentSettings();

		borrowingBlock(borrower, staff, settings).ifPresent(reason -> {
			throw new IllegalStateException(reason);
		});

		LocalDate effectiveDueDate = dueDate != null ? dueDate : borrowedDate.plusDays(settings.borrowingPeriodDaysFor(staff));

		bookCopy.changeStatus(BookCopyStatus.BORROWED);
		bookCopyRepository.save(bookCopy);
		return borrowRecordRepository.save(new BorrowRecord(bookCopy, borrower, borrowedDate, effectiveDueDate));
	}

	/** Why this person cannot take another book right now, in words for the librarian; empty when they can. */
	public Optional<String> borrowingBlock(Person borrower) {
		return borrowingBlock(borrower, staffProfileRepository.findByPersonId(borrower.getId()).isPresent(), currentSettings());
	}

	/** Everyone to leave out of the borrower picker: those {@link #borrowingBlock(Person)} would refuse and, when a campus is
	 * given, those who belong only to other campuses. */
	public Set<Long> unavailableBorrowerIds(Long campusId) {
		LibrarySettings settings = currentSettings();
		Set<Long> staffIds = new HashSet<>(staffProfileRepository.findAllPersonIds());
		Set<Long> unavailable = new HashSet<>();
		for (Object[] row : borrowRecordRepository.countActiveLoansPerBorrower()) {
			Long personId = (Long) row[0];
			if ((Long) row[1] >= settings.maxLoansFor(staffIds.contains(personId))) {
				unavailable.add(personId);
			}
		}
		if (settings.isBlockIssueOnOverdue()) {
			unavailable.addAll(borrowRecordRepository.findBorrowerIdsWithOverdueBooks(LocalDate.now()));
		}
		if (campusId != null) {
			unavailable.addAll(borrowRecordRepository.findPersonIdsOnlyAtOtherCampuses(campusId));
		}
		return unavailable;
	}

	private Optional<String> borrowingBlock(Person borrower, boolean staff, LibrarySettings settings) {
		if (settings.isBlockIssueOnOverdue()
				&& borrowRecordRepository.existsByBorrowerIdAndStatusAndDueDateBefore(borrower.getId(), BorrowStatus.BORROWED, LocalDate.now())) {
			return Optional.of(fullName(borrower) + " has an overdue book and cannot be issued another");
		}
		long activeLoans = borrowRecordRepository.countByBorrowerIdAndStatus(borrower.getId(), BorrowStatus.BORROWED);
		int maxLoans = settings.maxLoansFor(staff);
		if (activeLoans >= maxLoans) {
			return Optional.of(fullName(borrower) + " already has " + activeLoans + (activeLoans == 1 ? " book" : " books")
					+ " out, the maximum is " + maxLoans);
		}
		return Optional.empty();
	}

	@Transactional
	public BorrowRecord returnCopy(BorrowRecord borrowRecord, LocalDate returnedDate, boolean damaged) {
		if (returnedDate != null && returnedDate.isBefore(borrowRecord.getBorrowedDate()) && borrowRecord.getStatus() == BorrowStatus.BORROWED) {
			throw new InvalidRequestException("The return date cannot be before the borrowed date");
		}
		borrowRecord.markReturned(returnedDate);
		borrowRecordRepository.save(borrowRecord);
		BigDecimal overdueFine = overdueFine(borrowRecord, returnedDate != null ? returnedDate : LocalDate.now());
		if (overdueFine.signum() > 0) {
			fineRepository.save(new Fine(borrowRecord, overdueFine, FineReason.OVERDUE));
		}

		BookCopy bookCopy = borrowRecord.getBookCopy();
		bookCopy.changeStatus(damaged ? BookCopyStatus.DAMAGED : BookCopyStatus.AVAILABLE);
		bookCopyRepository.save(bookCopy);
		return borrowRecord;
	}

	/** What keeping this book until {@code asOf} costs under the organisation's per-day rate - zero when no rate is set or it is not late. */
	public BigDecimal overdueFine(BorrowRecord borrowRecord, LocalDate asOf) {
		if (borrowRecord.getDueDate() == null || !asOf.isAfter(borrowRecord.getDueDate())) {
			return BigDecimal.ZERO;
		}
		long daysLate = ChronoUnit.DAYS.between(borrowRecord.getDueDate(), asOf);
		return currentSettings().getFineRatePerDay().multiply(BigDecimal.valueOf(daysLate));
	}

	@Transactional
	public BorrowRecord markLost(BorrowRecord borrowRecord) {
		borrowRecord.markLost();
		borrowRecordRepository.save(borrowRecord);

		BookCopy bookCopy = borrowRecord.getBookCopy();
		bookCopy.changeStatus(BookCopyStatus.LOST);
		bookCopyRepository.save(bookCopy);
		return borrowRecord;
	}

	/** Same closure shape as markLost(), for a copy discovered damaged independently of
	 * the return dialog (#168) - closes the loan as returned-today and leaves the copy
	 * DAMAGED rather than AVAILABLE. */
	@Transactional
	public BorrowRecord markDamaged(BorrowRecord borrowRecord) {
		return returnCopy(borrowRecord, LocalDate.now(), true);
	}

	public Fine raiseFine(BorrowRecord borrowRecord, BigDecimal amount, FineReason reason) {
		if (amount == null || amount.signum() <= 0) {
			throw new InvalidRequestException("A fine amount greater than zero is required");
		}
		return fineRepository.save(new Fine(borrowRecord, amount, reason));
	}

	public Fine payFine(Fine fine, LocalDate paidDate) {
		fine.pay(paidDate);
		return fineRepository.save(fine);
	}

	public Fine waiveFine(Fine fine, Long waivedBy, String waivedReason) {
		if (waivedReason == null || waivedReason.isBlank()) {
			throw new InvalidRequestException("A reason for waiving the fine is required");
		}
		if (waivedBy == null || !userRepository.existsById(waivedBy)) {
			throw new InvalidRequestException("The person waiving the fine is not a user of this organisation");
		}
		fine.waive(waivedBy, waivedReason);
		return fineRepository.save(fine);
	}

	private static String fullName(Person person) {
		return person.getLastName() == null ? person.getFirstName() : person.getFirstName() + " " + person.getLastName();
	}

	private static void requireTitle(String title) {
		if (title == null || title.isBlank()) {
			throw new InvalidRequestException("A title is required");
		}
	}

	private void requireIsbnFree(String isbn, Long ownBookId) {
		if (isbn != null && bookRepository.findByIsbn(isbn).filter(existing -> !existing.getId().equals(ownBookId)).isPresent()) {
			throw new IllegalStateException("A book with ISBN " + isbn + " is already in the catalogue");
		}
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	private LibrarySettings currentSettings() {
		return librarySettingsRepository.findByOrganisationId(TenantContext.getOrganisationId()).orElseGet(LibrarySettings::new);
	}
}
