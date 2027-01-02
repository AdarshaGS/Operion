import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Autocomplete, { createFilterOptions } from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { Can } from "../../auth/Can";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import { type BookCopyResponse, type BookResponse, listAvailableBooks, listBookCopies } from "../../api/books";
import { useAuth } from "../../auth/AuthContext";
import {
	checkBorrower,
	issueBook,
	listActiveBorrows,
	listUnavailableBorrowerIds,
	markBookLost,
	returnBook,
	type BorrowRecordResponse,
} from "../../api/borrowRecords";
import { ApiError } from "../../api/client";
import { listFinesForRecord, payFine, raiseFine, waiveFine, type FineResponse } from "../../api/fines";
import { type PersonResponse, listPersons } from "../../api/persons";
import { CompactFilterBar } from "../../components/CompactFilterBar";
import { DialogErrorAlert } from "../../components/DialogErrorAlert";
import { useCampusFiltered, useSelectedCampusId } from "../../layout/selectedCampus";

const FINE_REASONS = ["OVERDUE", "LOST", "DAMAGED"];

function personName(person: PersonResponse): string {
	return [person.firstName, person.lastName].filter(Boolean).join(" ");
}

/** Tells apart people with the same name; empty for viewers who may not see contact details. */
function personContact(person: PersonResponse): string {
	return [person.phone, person.email].filter(Boolean).join(" · ");
}

/** Typing finds a borrower by name, phone or email. */
const filterBorrowers = createFilterOptions<PersonResponse>({ stringify: (person) => `${personName(person)} ${personContact(person)}` });

function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

export function BorrowPanel() {
	const { session } = useAuth();
	const selectedCampusId = useSelectedCampusId();
	const [persons, setPersons] = useState<PersonResponse[]>([]);
	const [allBorrows, setAllBorrows] = useState<BorrowRecordResponse[]>([]);
	/** Books out from the selected campus. */
	const activeBorrows = useCampusFiltered(allBorrows);
	/** Books that can be issued at the selected campus; null until they have loaded. */
	const [books, setBooks] = useState<BookResponse[] | null>(null);
	const [search, setSearch] = useState("");
	const [error, setError] = useState<string | null>(null);

	const [issueDialogOpen, setIssueDialogOpen] = useState(false);
	const [issueBorrowerId, setIssueBorrowerId] = useState("");
	const [bookId, setBookId] = useState("");
	/** Available copies of the chosen book at the selected campus; null until they have loaded. */
	const [availableCopies, setAvailableCopies] = useState<BookCopyResponse[] | null>(null);
	const [copiesError, setCopiesError] = useState<string | null>(null);
	const latestBookId = useRef("");
	const [bookCopyId, setBookCopyId] = useState("");
	const [dueDate, setDueDate] = useState("");
	/** Why the chosen borrower cannot take another book; null when they can. */
	const [borrowerBlock, setBorrowerBlock] = useState<string | null>(null);
	/** People to leave out of the borrower list; null until known. */
	const [unavailableBorrowers, setUnavailableBorrowers] = useState<Set<number> | null>(null);
	const latestBorrowerId = useRef("");
	/** Failure of the Issue or Return submit, shown inside the dialog that is open. */
	const [dialogError, setDialogError] = useState<string | null>(null);

	const [returnRecord, setReturnRecord] = useState<BorrowRecordResponse | null>(null);
	const [returnDamaged, setReturnDamaged] = useState(false);
	const [returnFineAmount, setReturnFineAmount] = useState("");

	const [lastRecord, setLastRecord] = useState<BorrowRecordResponse | null>(null);
	const [fines, setFines] = useState<FineResponse[]>([]);
	const [fineAmount, setFineAmount] = useState("");
	const [fineReason, setFineReason] = useState("OVERDUE");

	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		listPersons().then(setPersons).catch(() => {});
		refreshBorrows();
	}, []);

	function refreshBorrows() {
		listActiveBorrows()
			.then(setAllBorrows)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load borrows"));
	}

	const visibleBorrows = useMemo(() => {
		const term = search.trim().toLowerCase();
		if (!term) return activeBorrows;
		return activeBorrows.filter(
			(record) => record.borrowerName.toLowerCase().includes(term) || record.bookTitle.toLowerCase().includes(term),
		);
	}, [activeBorrows, search]);

	const borrowers = useMemo(() => persons.filter((person) => !unavailableBorrowers?.has(person.id)), [persons, unavailableBorrowers]);

	async function openIssueDialog() {
		setError(null);
		setDialogError(null);
		void handleBorrowerChange("");
		void handleBookChange("");
		setDueDate("");
		setBooks(null);
		setUnavailableBorrowers(null);
		setIssueDialogOpen(true);
		// If this fails everyone is listed, and picking someone who cannot borrow still says why.
		listUnavailableBorrowerIds(selectedCampusId)
			.then((ids) => setUnavailableBorrowers(new Set(ids)))
			.catch(() => setUnavailableBorrowers(new Set()));
		// Loaded on every opening: issuing, returning or losing a copy changes which books are free.
		try {
			setBooks(await listAvailableBooks(selectedCampusId));
		} catch (err) {
			setCopiesError(err instanceof ApiError ? err.message : "Failed to load the available books");
		}
	}

	async function handleBorrowerChange(newBorrowerId: string) {
		latestBorrowerId.current = newBorrowerId;
		setIssueBorrowerId(newBorrowerId);
		setBorrowerBlock(null);
		setDialogError(null);
		if (!newBorrowerId) return;
		try {
			const blockedReason = await checkBorrower(Number(newBorrowerId));
			if (latestBorrowerId.current === newBorrowerId) setBorrowerBlock(blockedReason);
		} catch {
			// Only an early warning: Issue applies the same rules and reports the reason.
		}
	}

	async function handleBookChange(newBookId: string) {
		latestBookId.current = newBookId;
		setBookId(newBookId);
		setBookCopyId("");
		setAvailableCopies(null);
		setCopiesError(null);
		setDialogError(null);
		if (!newBookId) return;
		try {
			const copies = await listBookCopies(Number(newBookId));
			// Another book was picked while this one loaded: its copies must not be assigned.
			if (latestBookId.current !== newBookId) return;
			const available = copies.filter((c) => c.status === "AVAILABLE" && (selectedCampusId === null || c.campusId === selectedCampusId));
			setAvailableCopies(available);
			setBookCopyId(available.length > 0 ? String(available[0].id) : "");
		} catch (err) {
			if (latestBookId.current !== newBookId) return;
			setCopiesError(err instanceof ApiError ? err.message : "Failed to check for available copies");
		}
	}

	async function handleIssue(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setDialogError(null);
		try {
			await issueBook({
				bookCopyId: Number(bookCopyId),
				borrowerPersonId: Number(issueBorrowerId),
				borrowedDate: todayIso(),
				dueDate: dueDate || null,
			});
			setIssueDialogOpen(false);
			refreshBorrows();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to issue book");
		} finally {
			setSubmitting(false);
		}
	}

	function openReturnDialog(record: BorrowRecordResponse) {
		setError(null);
		setDialogError(null);
		setReturnRecord(record);
		setReturnDamaged(false);
		setReturnFineAmount("");
	}

	async function handleReturn(event: FormEvent) {
		event.preventDefault();
		if (!returnRecord) return;
		setSubmitting(true);
		setDialogError(null);
		try {
			const record = await returnBook(returnRecord.id, todayIso(), returnDamaged);
			if (returnDamaged && returnFineAmount) {
				await raiseFine({ borrowRecordId: record.id, amount: Number(returnFineAmount), reason: "DAMAGED" });
			}
			setReturnRecord(null);
			setLastRecord(record);
			setFines(await listFinesForRecord(record.id));
			refreshBorrows();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to return book");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleMarkLost(id: number) {
		try {
			const record = await markBookLost(id);
			setLastRecord(record);
			setFines(await listFinesForRecord(id));
			refreshBorrows();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to mark book lost");
		}
	}

	async function handleRaiseFine() {
		if (!lastRecord) return;
		try {
			await raiseFine({ borrowRecordId: lastRecord.id, amount: Number(fineAmount), reason: fineReason });
			setFineAmount("");
			setFines(await listFinesForRecord(lastRecord.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to raise fine");
		}
	}

	async function handlePayFine(id: number) {
		if (!lastRecord) return;
		try {
			await payFine(id, todayIso());
			setFines(await listFinesForRecord(lastRecord.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to pay fine");
		}
	}

	async function handleWaiveFine(id: number) {
		if (!lastRecord || !session) return;
		try {
			await waiveFine(id, session.userId, "Waived by admin");
			setFines(await listFinesForRecord(lastRecord.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to waive fine");
		}
	}

	const today = todayIso();
	const issueDisabledReason = !issueBorrowerId
		? "Select a borrower first"
		: borrowerBlock
			? borrowerBlock
			: !bookId
				? "Select a book first"
				: !bookCopyId
					? "No available copy selected"
					: null;

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center", minHeight: 40 }}>
					<Typography variant="h6" sx={{ mr: "auto" }}>
						Borrow / return
					</Typography>
					<CompactFilterBar
						iconOnly
						searchValue={search}
						onSearchChange={setSearch}
						searchLabel="Search borrows"
						searchPlaceholder="Borrower or book"
						activeFilters={[]}
					/>
					<Can anyOf={["LIBRARY_BORROW_MANAGE"]}>
						<Button size="small" startIcon={<AddIcon />} onClick={openIssueDialog}>
							Issue book
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}

				{activeBorrows.length === 0 && <Alert severity="info">No active borrows{selectedCampusId === null ? "" : " at this campus"}.</Alert>}

				{activeBorrows.length > 0 && visibleBorrows.length === 0 && (
					<Alert severity="info">No active borrows match "{search}".</Alert>
				)}

				{visibleBorrows.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Borrower</TableCell>
									<TableCell>Book</TableCell>
									<TableCell>Copy</TableCell>
									<TableCell>Borrowed</TableCell>
									<TableCell>Due</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{visibleBorrows.map((record) => (
									<TableRow key={record.id}>
										<TableCell>{record.borrowerName}</TableCell>
										<TableCell>{record.bookTitle}</TableCell>
										<TableCell>{record.accessionNumber}</TableCell>
										<TableCell>{record.borrowedDate}</TableCell>
										<TableCell>
											{record.dueDate}
											{record.dueDate < today && <Chip label="Overdue" size="small" color="error" sx={{ ml: 1 }} />}
										</TableCell>
										<TableCell>
											<Can anyOf={["LIBRARY_BORROW_MANAGE"]}>
												<Button size="small" onClick={() => openReturnDialog(record)}>
													Return
												</Button>
												<Button size="small" color="error" onClick={() => handleMarkLost(record.id)}>
													Mark lost
												</Button>
											</Can>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}

				{lastRecord && (selectedCampusId === null || lastRecord.campusId === selectedCampusId) && (
					<>
						<Divider />
						<Typography variant="subtitle1">
							{lastRecord.bookTitle} ({lastRecord.accessionNumber}) — {lastRecord.borrowerName} <Chip label={lastRecord.status} size="small" />
						</Typography>

						{fines.length > 0 && (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Amount</TableCell>
											<TableCell>Reason</TableCell>
											<TableCell>Status</TableCell>
											<TableCell />
										</TableRow>
									</TableHead>
									<TableBody>
										{fines.map((fine) => (
											<TableRow key={fine.id}>
												<TableCell>{fine.amount}</TableCell>
												<TableCell>{fine.reason}</TableCell>
												<TableCell>
													<Chip label={fine.status} size="small" />
												</TableCell>
												<TableCell>
													{fine.status === "PENDING" && (
														<Can anyOf={["LIBRARY_FINE_MANAGE"]}>
															<Button size="small" onClick={() => handlePayFine(fine.id)}>
																Pay
															</Button>
															<Button size="small" onClick={() => handleWaiveFine(fine.id)} disabled={!session}>
																Waive
															</Button>
														</Can>
													)}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						)}

						<Can anyOf={["LIBRARY_FINE_MANAGE"]}>
							<Box sx={{ display: "flex", gap: 2, alignItems: "flex-end", maxWidth: 500 }}>
								<TextField label="Fine amount" type="number" size="small" value={fineAmount} onChange={(e) => setFineAmount(e.target.value)} />
								<TextField select label="Reason" size="small" value={fineReason} onChange={(e) => setFineReason(e.target.value)} sx={{ minWidth: 140 }}>
									{FINE_REASONS.map((reason) => (
										<MenuItem key={reason} value={reason}>
											{reason}
										</MenuItem>
									))}
								</TextField>
								<Button size="small" variant="contained" onClick={handleRaiseFine} disabled={!fineAmount}>
									Raise fine
								</Button>
							</Box>
						</Can>
					</>
				)}
			</Stack>

			<Dialog open={issueDialogOpen} onClose={() => setIssueDialogOpen(false)} component="form" onSubmit={handleIssue} fullWidth maxWidth="xs">
				<DialogTitle>Issue book</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
						<Autocomplete
							options={borrowers}
							value={borrowers.find((person) => String(person.id) === issueBorrowerId) ?? null}
							onChange={(_event, person) => handleBorrowerChange(person ? String(person.id) : "")}
							getOptionLabel={personName}
							getOptionKey={(person) => person.id}
							isOptionEqualToValue={(a, b) => a.id === b.id}
							filterOptions={filterBorrowers}
							autoHighlight
							disabled={unavailableBorrowers === null}
							noOptionsText="No one who can borrow matches"
							renderOption={({ key, ...props }, person) => (
								<li key={key} {...props}>
									<Box>
										{personName(person)}
										{personContact(person) && (
											<Typography variant="caption" color="text.secondary" component="div">
												{personContact(person)}
											</Typography>
										)}
									</Box>
								</li>
							)}
							renderInput={(params) => <TextField {...params} label="Borrower" placeholder="Search by name" required />}
							fullWidth
						/>
						{borrowerBlock && <Alert severity="error">{borrowerBlock}</Alert>}
						<TextField select label="Book" value={bookId} onChange={(e) => handleBookChange(e.target.value)} required disabled={!books?.length} fullWidth>
							{(books ?? []).map((book) => (
								<MenuItem key={book.id} value={book.id}>
									{book.title}
								</MenuItem>
							))}
						</TextField>
						{books?.length === 0 && <Alert severity="info">No books are available to issue{selectedCampusId === null ? "" : " at this campus"}.</Alert>}
						{availableCopies !== null && availableCopies.length > 0 && (
							<TextField select label="Copy" value={bookCopyId} onChange={(e) => setBookCopyId(e.target.value)} required fullWidth>
								{availableCopies.map((copy) => (
									<MenuItem key={copy.id} value={String(copy.id)}>
										{copy.accessionNumber}
										{copy.shelfLocation ? ` — ${copy.shelfLocation}` : ""}
									</MenuItem>
								))}
							</TextField>
						)}
						{availableCopies?.length === 0 && (
							<Alert severity="warning">
								No copy of this book is available{selectedCampusId === null ? "" : " at this campus"}. Select a different book.
							</Alert>
						)}
						{copiesError && <Alert severity="error">{copiesError}</Alert>}
						<TextField
							label="Due date (optional - defaults from borrowing policy)"
							type="date"
							value={dueDate}
							onChange={(e) => setDueDate(e.target.value)}
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setIssueDialogOpen(false)}>Cancel</Button>
					<Tooltip title={issueDisabledReason ?? ""} disableHoverListener={!issueDisabledReason}>
						<span>
							<Button type="submit" variant="contained" disabled={submitting || !!issueDisabledReason}>
								Issue
							</Button>
						</span>
					</Tooltip>
				</DialogActions>
			</Dialog>

			<Dialog open={!!returnRecord} onClose={() => setReturnRecord(null)} component="form" onSubmit={handleReturn} fullWidth maxWidth="xs">
				<DialogTitle>Return book</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
						<Typography variant="body2" color="text.secondary">
							{returnRecord?.bookTitle} ({returnRecord?.accessionNumber}) — {returnRecord?.borrowerName}
						</Typography>
						<FormControlLabel
							control={<Checkbox checked={returnDamaged} onChange={(e) => setReturnDamaged(e.target.checked)} />}
							label="Copy came back damaged"
						/>
						{returnDamaged && (
							<TextField
								label="Damage fine amount (optional)"
								type="number"
								value={returnFineAmount}
								onChange={(e) => setReturnFineAmount(e.target.value)}
								fullWidth
							/>
						)}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setReturnRecord(null)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						Return
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
