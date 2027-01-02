package com.operion.library.api;

import java.time.LocalDate;

import com.operion.library.BorrowRecord;

public record BorrowRecordResponse(Long id, Long bookCopyId, Long borrowerPersonId, LocalDate borrowedDate,
		LocalDate dueDate, LocalDate returnedDate, String status, String borrowerName, String bookTitle,
		String accessionNumber, Long campusId) {

	public static BorrowRecordResponse from(BorrowRecord borrowRecord) {
		return new BorrowRecordResponse(borrowRecord.getId(), borrowRecord.getBookCopy().getId(),
				borrowRecord.getBorrower().getId(), borrowRecord.getBorrowedDate(), borrowRecord.getDueDate(),
				borrowRecord.getReturnedDate(), borrowRecord.getStatus().name(),
				borrowRecord.getBorrower().getFirstName() + " " + borrowRecord.getBorrower().getLastName(),
				borrowRecord.getBookCopy().getBook().getTitle(), borrowRecord.getBookCopy().getAccessionNumber(),
				borrowRecord.getBookCopy().getCampus().getId());
	}
}
