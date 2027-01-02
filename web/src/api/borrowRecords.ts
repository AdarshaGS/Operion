import { api } from "./client";

export interface IssueBookRequest {
	bookCopyId: number;
	borrowerPersonId: number;
	borrowedDate: string;
	dueDate?: string | null;
}

export interface BorrowRecordResponse {
	id: number;
	bookCopyId: number;
	borrowerPersonId: number;
	borrowedDate: string;
	dueDate: string;
	returnedDate: string | null;
	status: string;
	borrowerName: string;
	bookTitle: string;
	accessionNumber: string;
	/** Campus the borrowed copy belongs to. */
	campusId: number;
}

export interface OverdueBorrowResponse {
	id: number;
	borrowerPersonId: number;
	borrowerName: string;
	borrowerPhone: string | null;
	borrowerEmail: string | null;
	bookTitle: string;
	accessionNumber: string;
	dueDate: string;
	daysOverdue: number;
	fineDue: number;
}

export function issueBook(request: IssueBookRequest): Promise<BorrowRecordResponse> {
	return api.post<BorrowRecordResponse>("/api/v1/library/borrow-records", request);
}

/** Why this person cannot take another book now (over the limit, or an overdue book), or null when they can. */
export async function checkBorrower(personId: number): Promise<string | null> {
	return (await api.get<{ blockedReason: string | null }>(`/api/v1/library/borrow-records/borrower-check/${personId}`)).blockedReason;
}

/** People who cannot take another book now, or (with a campus) who belong only to other campuses. */
export function listUnavailableBorrowerIds(campusId: number | null): Promise<number[]> {
	return api.get<number[]>(`/api/v1/library/borrow-records/unavailable-borrowers${campusId === null ? "" : `?campusId=${campusId}`}`);
}

export function listActiveBorrows(): Promise<BorrowRecordResponse[]> {
	return api.get<BorrowRecordResponse[]>("/api/v1/library/borrow-records");
}

export function listActiveBorrowsByBorrower(borrowerPersonId: number): Promise<BorrowRecordResponse[]> {
	return api.get<BorrowRecordResponse[]>(`/api/v1/library/borrow-records?borrowerPersonId=${borrowerPersonId}`);
}

export function listBorrowHistory(borrowerPersonId: number): Promise<BorrowRecordResponse[]> {
	return api.get<BorrowRecordResponse[]>(`/api/v1/library/borrow-records/by-borrower/${borrowerPersonId}`);
}

/** Loans past their due date; a campus limits them to copies held there, null means every campus. */
export function listOverdueBorrows(campusId: number | null): Promise<OverdueBorrowResponse[]> {
	return api.get<OverdueBorrowResponse[]>(`/api/v1/library/borrow-records/overdue${campusId === null ? "" : `?campusId=${campusId}`}`);
}

export function returnBook(id: number, returnedDate: string, damaged = false): Promise<BorrowRecordResponse> {
	return api.post<BorrowRecordResponse>(`/api/v1/library/borrow-records/${id}/return`, { returnedDate, damaged });
}

export function markBookLost(id: number): Promise<BorrowRecordResponse> {
	return api.post<BorrowRecordResponse>(`/api/v1/library/borrow-records/${id}/mark-lost`);
}

export function markBookDamaged(id: number): Promise<BorrowRecordResponse> {
	return api.post<BorrowRecordResponse>(`/api/v1/library/borrow-records/${id}/mark-damaged`);
}

export function sendOverdueReminder(id: number): Promise<number> {
	return api.post<number>(`/api/v1/library/borrow-records/${id}/send-reminder`);
}
