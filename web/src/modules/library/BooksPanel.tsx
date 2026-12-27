import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { Can } from "../../auth/Can";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import { createBook, listBooks, updateBook, type BookResponse } from "../../api/books";
import { ApiError } from "../../api/client";
import { CompactFilterBar } from "../../components/CompactFilterBar";
import { useSelectedCampusId } from "../../layout/selectedCampus";

/** Suggestions only - Book.category is a free-text column (no backend catalog), so schools
 * can still type anything here. */
const CATEGORY_SUGGESTIONS = ["Textbook", "Reference", "Fiction", "Non-fiction", "Magazine", "Other"];

const PAGE_SIZE = 25;

const NO_BOOKS: BookResponse[] = [];

const EMPTY_FORM = { isbn: "", title: "", author: "", publisher: "", category: "", edition: "" };

export function BooksPanel() {
	const navigate = useNavigate();
	const selectedCampusId = useSelectedCampusId();
	/** The last list loaded and the campus it is for, so one campus's books are never shown under another. */
	const [loaded, setLoaded] = useState<{ campusId: number | null; books: BookResponse[] } | null>(null);
	const [reloadCount, setReloadCount] = useState(0);
	const isLoaded = loaded !== null && loaded.campusId === selectedCampusId;
	const books = isLoaded ? loaded.books : NO_BOOKS;
	const [error, setError] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const [categoryFilter, setCategoryFilter] = useState("");
	const [page, setPage] = useState(0);

	const [dialogOpen, setDialogOpen] = useState(false);
	const [editingId, setEditingId] = useState<number | null>(null);
	const [form, setForm] = useState(EMPTY_FORM);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		let current = true;
		listBooks(selectedCampusId)
			.then((items) => {
				if (!current) return;
				setLoaded({ campusId: selectedCampusId, books: items });
				setError(null);
			})
			.catch((err) => {
				if (current) setError(err instanceof ApiError ? err.message : "Failed to load books");
			});
		return () => {
			current = false;
		};
	}, [selectedCampusId, reloadCount]);

	useEffect(() => {
		setPage(0);
		setCategoryFilter("");
	}, [selectedCampusId]);

	const categories = useMemo(() => Array.from(new Set(books.map((b) => b.category).filter((c): c is string => !!c))), [books]);

	const visibleBooks = useMemo(() => {
		const term = search.trim().toLowerCase();
		return books.filter((book) => {
			if (categoryFilter && book.category !== categoryFilter) return false;
			if (!term) return true;
			return (
				book.title.toLowerCase().includes(term) ||
				(book.author ?? "").toLowerCase().includes(term) ||
				(book.category ?? "").toLowerCase().includes(term)
			);
		});
	}, [books, search, categoryFilter]);

	// A refresh can shorten the list, so never stay on a page that no longer exists.
	const shownPage = Math.min(page, Math.max(0, Math.ceil(visibleBooks.length / PAGE_SIZE) - 1));
	const pageBooks = visibleBooks.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE);

	function changeSearch(value: string) {
		setSearch(value);
		setPage(0);
	}

	function changeCategory(value: string) {
		setCategoryFilter(value);
		setPage(0);
	}

	function openAddDialog() {
		setEditingId(null);
		setForm(EMPTY_FORM);
		setDialogOpen(true);
	}

	function openEditDialog(book: BookResponse, event: MouseEvent) {
		event.stopPropagation();
		setEditingId(book.id);
		setForm({
			isbn: book.isbn ?? "",
			title: book.title,
			author: book.author ?? "",
			publisher: book.publisher ?? "",
			category: book.category ?? "",
			edition: book.edition ?? "",
		});
		setDialogOpen(true);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			const payload = {
				isbn: form.isbn || null,
				title: form.title,
				author: form.author || null,
				publisher: form.publisher || null,
				category: form.category || null,
				edition: form.edition || null,
			};
			if (editingId != null) {
				await updateBook(editingId, payload);
			} else {
				const created = await createBook(payload);
				if (selectedCampusId !== null) {
					// A new title has no copy, so it is in no campus's list yet: open it to add one.
					navigate(`/library/books/${created.id}`);
					return;
				}
			}
			setDialogOpen(false);
			setReloadCount((count) => count + 1);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save book");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center", minHeight: 40 }}>
					<Typography variant="h6" sx={{ mr: "auto" }}>
						Books
					</Typography>
					{books.length > 0 && (
						<CompactFilterBar
							iconOnly
							inlineFilters
							searchValue={search}
							onSearchChange={changeSearch}
							searchLabel="Search books"
							searchPlaceholder="Title, author or category"
							activeFilters={
								categoryFilter ? [{ key: "category", label: `Category: ${categoryFilter}`, onDelete: () => changeCategory("") }] : []
							}
						>
							<TextField
								select
								label="Category"
								size="small"
								value={categoryFilter}
								onChange={(e) => changeCategory(e.target.value)}
								sx={{ width: 200 }}
							>
								<MenuItem value="">All</MenuItem>
								{categories.map((category) => (
									<MenuItem key={category} value={category}>
										{category}
									</MenuItem>
								))}
							</TextField>
						</CompactFilterBar>
					)}
					<Can anyOf={["LIBRARY_CATALOG_MANAGE"]}>
						<Button size="small" startIcon={<AddIcon />} onClick={openAddDialog}>
							Add book
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}

				{isLoaded && books.length === 0 && (
					<Alert
						severity="info"
						action={
							<Can anyOf={["LIBRARY_CATALOG_MANAGE"]}>
								<Button size="small" onClick={openAddDialog}>
									Add first book
								</Button>
							</Can>
						}
					>
						{selectedCampusId === null ? "No books yet." : "No books at this campus yet."}
					</Alert>
				)}

				{books.length > 0 && visibleBooks.length === 0 && <Alert severity="info">No books match your filters.</Alert>}

				{visibleBooks.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Title</TableCell>
									<TableCell>Author</TableCell>
									<TableCell>Category</TableCell>
									<TableCell>Status</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{pageBooks.map((book) => (
									<TableRow key={book.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/library/books/${book.id}`)}>
										<TableCell>{book.title}</TableCell>
										<TableCell>{book.author ?? "—"}</TableCell>
										<TableCell>{book.category ?? "—"}</TableCell>
										<TableCell>
											<Chip label={book.status} size="small" />
										</TableCell>
										<TableCell>
											<Can anyOf={["LIBRARY_CATALOG_MANAGE"]}>
												<IconButton size="small" onClick={(e) => openEditDialog(book, e)} aria-label="Edit book">
													<EditIcon fontSize="small" />
												</IconButton>
											</Can>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
						<TablePagination
							component="div"
							count={visibleBooks.length}
							page={shownPage}
							onPageChange={(_, next) => setPage(next)}
							rowsPerPage={PAGE_SIZE}
							rowsPerPageOptions={[PAGE_SIZE]}
						/>
					</TableContainer>
				)}
			</Stack>

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
				<DialogTitle>{editingId != null ? "Edit book" : "Add book"}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField
							label="Title"
							value={form.title}
							onChange={(e) => setForm({ ...form, title: e.target.value })}
							required
							autoFocus
							fullWidth
						/>
						<TextField label="Author" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} fullWidth />
						<TextField label="Publisher" value={form.publisher} onChange={(e) => setForm({ ...form, publisher: e.target.value })} fullWidth />
						<TextField label="Edition" value={form.edition} onChange={(e) => setForm({ ...form, edition: e.target.value })} fullWidth />
						<TextField label="ISBN" value={form.isbn} onChange={(e) => setForm({ ...form, isbn: e.target.value })} fullWidth />
						<Autocomplete
							freeSolo
							options={CATEGORY_SUGGESTIONS}
							inputValue={form.category}
							onInputChange={(_event, value) => setForm({ ...form, category: value })}
							renderInput={(params) => <TextField {...params} label="Category" fullWidth />}
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						{editingId != null ? "Save" : "Add"}
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
