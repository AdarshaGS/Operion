import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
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
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import CancelIcon from "@mui/icons-material/Cancel";
import ClearIcon from "@mui/icons-material/Clear";
import DownloadIcon from "@mui/icons-material/Download";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import NotificationsActiveIcon from "@mui/icons-material/NotificationsActive";
import PaymentsIcon from "@mui/icons-material/Payments";
import PriorityHighIcon from "@mui/icons-material/PriorityHigh";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import SettingsIcon from "@mui/icons-material/Settings";
import UndoIcon from "@mui/icons-material/Undo";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from "recharts";
import { listAcademicYears } from "../../api/academicYears";
import { ApiError } from "../../api/client";
import { getFeeOverview, type FeeLedgerRow, type FeeOverviewResponse, type LedgerStatus } from "../../api/feeOverview";
import { useCan } from "../../auth/useCan";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { KpiTile, SectionCard } from "../../components/DashboardKit";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { downloadCsvFile, toCsv } from "../../utils/csv";
import { colors } from "../../theme";
import { bulkFeeLink, collectFeeLink, MAX_BULK_STUDENTS, type BulkFeeAction } from "./collectFeeLink";

function currency(amount: number): string {
	return `₹${amount.toLocaleString("en-IN")}`;
}

function shortAmount(value: number): string {
	if (value >= 10000000) return `₹${+(value / 10000000).toFixed(1)}Cr`;
	if (value >= 100000) return `₹${+(value / 100000).toFixed(1)}L`;
	if (value >= 1000) return `₹${+(value / 1000).toFixed(1)}k`;
	return `₹${value}`;
}

function shortMonth(month: string): string {
	return new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" });
}

function formatDate(iso: string | null): string {
	return iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
}

function initials(name: string): string {
	return name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

const STATUS_STYLE: Record<LedgerStatus, { label: string; color: string; bg: string }> = {
	PAID: { label: "Paid", color: colors.ok, bg: colors.tintGreen },
	PARTIAL: { label: "Partial", color: colors.warn, bg: colors.tintOrange },
	UNPAID: { label: "Unpaid", color: colors.bad, bg: colors.tintPink },
	OVERDUE: { label: "Overdue", color: colors.bad, bg: colors.tintPink },
};

/** The ledger opens on whoever still owes something, whatever their exact status; paid students are a filter away. */
const UNPAID: LedgerStatus = "UNPAID";
const ALL_STATUSES = "ALL";

const TYPE_COLORS = [colors.info, colors.ok, colors.warn, colors.accent, colors.bad];


function EmptyChart({ message }: { message: string }) {
	return (
		<Box sx={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
			<Typography variant="body2" sx={{ color: colors.inkFaint }}>
				{message}
			</Typography>
		</Box>
	);
}

/** Fees & Collections (#203) - the org-wide fee overview: headline totals, a filterable
 * student ledger, and collection charts. Collecting/assigning/correcting fees for one student
 * opens CollectFeePage; setup (categories/structures) lives in FeesSetupPage. */
export function FeeCollectionPage() {
	const navigate = useNavigate();
	const canSetUp = useCan("FEE_STRUCTURE_MANAGE", "FEE_CATEGORY_MANAGE");
	const canCollect = useCan("FEE_COLLECT");
	const canRefund = useCan("FEE_REFUND_APPROVE");
	const canCancelPayment = useCan("FEE_PAYMENT_CANCEL");
	const canChase = useCan("FEE_REMINDER_SEND", "FEE_INVOICE_MANAGE");
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [bulkMenuAnchor, setBulkMenuAnchor] = useState<HTMLElement | null>(null);
	const [overview, setOverview] = useState<FeeOverviewResponse | null>(null);
	const [error, setError] = useState<string | null>(null);

	// The ledger view lives in the URL too, so coming back from a student lands on the same search, filters and page.
	const [params, setParams] = useSearchParams();
	const [search, setSearch] = useState(params.get("q") ?? "");
	const [classLabel, setClassLabel] = useState(params.get("class") ?? "");
	const [status, setStatus] = useState(params.get("status") ?? UNPAID);
	const [dueFrom, setDueFrom] = useState(params.get("from") ?? "");
	const [dueTo, setDueTo] = useState(params.get("to") ?? "");
	const [page, setPage] = useState(Math.max(0, Math.trunc(Number(params.get("page")) || 1) - 1));
	const [rowsPerPage, setRowsPerPage] = useState(10);
	const [selected, setSelected] = useState<Set<number>>(new Set());

	const campusId = useSelectedCampusId();
	const lastCampusId = useRef(campusId);
	useEffect(() => {
		// Another campus has other classes and students: keeping the old ticks would collect from people no longer listed.
		// Compared by value so that a class filter read from the URL survives mounting.
		if (lastCampusId.current !== campusId) {
			lastCampusId.current = campusId;
			setOverview(null);
			setSelected(new Set());
			setClassLabel("");
			setPage(0);
		}
		let stale = false;
		listAcademicYears()
			.then((years) => years.find((y) => y.current)?.id ?? years[0]?.id)
			.catch(() => undefined)
			.then((yearId) => getFeeOverview(yearId, campusId))
			.then((result) => {
				if (stale) return;
				setOverview(result);
				setError(null);
			})
			.catch((err) => {
				if (!stale) setError(err instanceof ApiError ? err.message : "Failed to load fee overview");
			});
		return () => {
			stale = true;
		};
	}, [campusId]);

	function openCollect(row: FeeLedgerRow) {
		navigate(...collectFeeLink(row, { studentLabel: `${row.studentName} · ${row.classLabel}`, backTo: ledgerPath }));
	}

	function runAction(action: () => void) {
		setMenuAnchor(null);
		setBulkMenuAnchor(null);
		action();
	}

	const classOptions = useMemo(() => [...new Set((overview?.ledger ?? []).map((row) => row.classLabel))].sort(), [overview]);

	const filtered = useMemo(() => {
		const needle = search.trim().toLowerCase();
		return (overview?.ledger ?? []).filter((row) => {
			if (needle && !row.studentName.toLowerCase().includes(needle) && !row.admissionNumber.toLowerCase().includes(needle)) return false;
			if (classLabel && row.classLabel !== classLabel) return false;
			if (status === UNPAID ? row.outstanding <= 0 : status !== ALL_STATUSES && row.status !== status) return false;
			if ((dueFrom || dueTo) && !row.nextDueDate) return false;
			if (dueFrom && row.nextDueDate! < dueFrom) return false;
			if (dueTo && row.nextDueDate! > dueTo) return false;
			return true;
		});
	}, [overview, search, classLabel, status, dueFrom, dueTo]);

	// Compared by value, not "skip the first run": the page read from the URL must survive mounting.
	const filterKey = JSON.stringify([search, classLabel, status, dueFrom, dueTo]);
	const lastFilterKey = useRef(filterKey);
	useEffect(() => {
		if (lastFilterKey.current === filterKey) return;
		lastFilterKey.current = filterKey;
		setPage(0);
	}, [filterKey]);

	const viewQuery = new URLSearchParams(
		Object.entries({ q: search, class: classLabel, status: status === UNPAID ? "" : status, from: dueFrom, to: dueTo, page: page > 0 ? String(page + 1) : "" }).filter(([, value]) => value),
	).toString();
	const ledgerPath = viewQuery ? `/fees?${viewQuery}` : "/fees";
	useEffect(() => {
		setParams(viewQuery, { replace: true });
		// setParams changes identity whenever the URL does; only a changed view should rewrite the URL.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [viewQuery]);

	// A page from the URL can be past the end (or the ledger not loaded yet).
	const shownPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / rowsPerPage) - 1));

	const pageRows = filtered.slice(shownPage * rowsPerPage, shownPage * rowsPerPage + rowsPerPage);
	const activeFilters: ActiveFilter[] = [
		...(classLabel ? [{ key: "class", label: `Class: ${classLabel}`, onDelete: () => setClassLabel("") }] : []),
		// The default view (unpaid students) is not counted as a filter; clearing any other status returns to it.
		...(status !== UNPAID
			? [{ key: "status", label: status === ALL_STATUSES ? "All statuses" : `Status: ${STATUS_STYLE[status as LedgerStatus]?.label ?? status}`, onDelete: () => setStatus(UNPAID) }]
			: []),
		...(dueFrom ? [{ key: "dueFrom", label: `Due from: ${dueFrom}`, onDelete: () => setDueFrom("") }] : []),
		...(dueTo ? [{ key: "dueTo", label: `Due to: ${dueTo}`, onDelete: () => setDueTo("") }] : []),
	];
	const typeTotal = (overview?.byType ?? []).reduce((sum, item) => sum + item.amount, 0);

	function clearFilters() {
		setSearch("");
		setClassLabel("");
		setStatus(UNPAID);
		setDueFrom("");
		setDueTo("");
	}

	function toggle(id: number) {
		setSelected((current) => {
			const next = new Set(current);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	}

	function exportCsv() {
		const columns = ["Student", "Admission no.", "Class", "Total fees", "Paid", "Outstanding", "Next due date", "Status"];
		// Selected rows when any are ticked, otherwise everything the current filters show.
		const source = selected.size > 0 ? filtered.filter((row) => selected.has(row.studentEnrollmentId)) : filtered;
		const rows = source.map((row) => ({
			Student: row.studentName,
			"Admission no.": row.admissionNumber,
			Class: row.classLabel,
			"Total fees": row.totalFees,
			Paid: row.paid,
			Outstanding: row.outstanding,
			"Next due date": row.nextDueDate ?? "",
			Status: STATUS_STYLE[row.status].label,
		}));
		downloadCsvFile("fee-ledger.csv", toCsv(columns, rows));
	}

	// Ticks survive searching and paging, so the summary counts everyone ticked, not just the rows in view.
	const selectedRows = (overview?.ledger ?? []).filter((row) => selected.has(row.studentEnrollmentId));
	const owingRows = selectedRows.filter((row) => row.outstanding > 0);
	const paidRows = selectedRows.filter((row) => row.paid > 0);
	const selectedDue = owingRows.reduce((sum, row) => sum + Math.round(row.outstanding * 100), 0) / 100;

	/** One bulk action, offered for the ticked students it can apply to (`rows`). */
	function bulkItem(action: BulkFeeAction, label: string, icon: ReactNode, rows: FeeLedgerRow[], noneText: string) {
		const tooMany = rows.length > MAX_BULK_STUDENTS;
		return (
			<MenuItem
				disabled={rows.length === 0 || tooMany}
				onClick={() =>
					runAction(() => navigate(...bulkFeeLink(action, rows[0].academicYearId, rows.map((row) => row.studentEnrollmentId), { backTo: ledgerPath })))
				}
			>
				<ListItemIcon>{icon}</ListItemIcon>
				<ListItemText primary={label} secondary={rows.length === 0 ? noneText : tooMany ? `Up to ${MAX_BULK_STUDENTS} students at a time` : undefined} />
			</MenuItem>
		);
	}

	const allOnPageSelected = pageRows.length > 0 && pageRows.every((row) => selected.has(row.studentEnrollmentId));

	return (
		<Stack spacing={3}>
			{error && <Alert severity="error">{error}</Alert>}

			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Box sx={{ flexGrow: 1, minWidth: 0, display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))" } }}>
					<KpiTile icon={<PaymentsIcon />} tint="violet" label="Total fees" value={overview ? currency(overview.totalFees) : "—"} />
					<KpiTile icon={<AccountBalanceWalletIcon />} tint="green" label="Collected" value={overview ? currency(overview.collected) : "—"} />
					<KpiTile icon={<ReceiptLongIcon />} tint="orange" label="Outstanding" value={overview ? currency(overview.outstanding) : "—"} />
					<KpiTile icon={<PriorityHighIcon />} tint="pink" label="Overdue" value={overview ? currency(overview.overdue) : "—"} />
				</Box>
				<IconButton aria-label="Fee actions" aria-haspopup="menu" aria-expanded={menuAnchor !== null} onClick={(e) => setMenuAnchor(e.currentTarget)}>
					<MoreVertIcon />
				</IconButton>
				<Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
					{canSetUp && (
						<MenuItem onClick={() => runAction(() => navigate("/fees/setup", { state: { backTo: ledgerPath } }))}>
							<ListItemIcon><SettingsIcon fontSize="small" /></ListItemIcon>
							Fee structures
						</MenuItem>
					)}
					{canChase && (
						<MenuItem onClick={() => runAction(() => navigate("/fees/demand", { state: { backTo: ledgerPath } }))}>
							<ListItemIcon><NotificationsActiveIcon fontSize="small" /></ListItemIcon>
							Overdue &amp; Reminders
						</MenuItem>
					)}
					<MenuItem onClick={() => runAction(exportCsv)} disabled={!overview || filtered.length === 0}>
						<ListItemIcon><DownloadIcon fontSize="small" /></ListItemIcon>
						Export
					</MenuItem>
				</Menu>
			</Box>

			<Paper sx={{ p: 2.5 }}>
				<Stack spacing={2}>
					<CompactFilterBar
						iconOnly
						startSlot={
							<Box sx={{ mr: "auto" }}>
								<Typography variant="h6">Student fee ledger</Typography>
								{selectedRows.length > 0 && (
									<Typography variant="body2" sx={{ color: colors.inkSoft }}>
										{selectedRows.length} selected · {owingRows.length === 0 ? "nothing to pay" : `${currency(selectedDue)} outstanding`}
									</Typography>
								)}
							</Box>
						}
						endSlot={
							// Only for several students; one student's fees open by clicking the row.
							selectedRows.length > 1 && (
								<IconButton
									aria-label="Actions for selected students"
									aria-haspopup="menu"
									aria-expanded={bulkMenuAnchor !== null}
									onClick={(e) => setBulkMenuAnchor(e.currentTarget)}
								>
									<MoreVertIcon />
								</IconButton>
							)
						}
						searchValue={search}
						onSearchChange={setSearch}
						searchLabel="Search students"
						searchPlaceholder="Name or admission number"
						activeFilters={activeFilters}
						onClearAll={clearFilters}
					>
						<TextField select size="small" label="Class" value={classLabel} onChange={(e) => setClassLabel(e.target.value)}>
							<MenuItem value="">All classes</MenuItem>
							{classOptions.map((label) => (
								<MenuItem key={label} value={label}>
									{label}
								</MenuItem>
							))}
						</TextField>
						<TextField select size="small" label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
							<MenuItem value={ALL_STATUSES}>All statuses</MenuItem>
							{(Object.keys(STATUS_STYLE) as LedgerStatus[]).map((key) => (
								<MenuItem key={key} value={key}>
									{STATUS_STYLE[key].label}
								</MenuItem>
							))}
						</TextField>
						<TextField size="small" type="date" label="Due from" value={dueFrom} onChange={(e) => setDueFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
						<TextField size="small" type="date" label="Due to" value={dueTo} onChange={(e) => setDueTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
					</CompactFilterBar>

					<Menu anchorEl={bulkMenuAnchor} open={bulkMenuAnchor !== null} onClose={() => setBulkMenuAnchor(null)}>
						{canCollect && bulkItem("collect", "Bulk fee collection", <PaymentsIcon fontSize="small" />, owingRows, "Nothing to pay")}
						{canRefund && bulkItem("refund", "Bulk refund", <UndoIcon fontSize="small" />, paidRows, "Nothing paid yet")}
						{canCancelPayment && bulkItem("cancel", "Bulk cancellation", <CancelIcon fontSize="small" />, paidRows, "Nothing paid yet")}
						<MenuItem onClick={() => runAction(() => setSelected(new Set()))}>
							<ListItemIcon><ClearIcon fontSize="small" /></ListItemIcon>
							Clear selection
						</MenuItem>
					</Menu>

					<TableContainer>
						<Table aria-label="Student fee ledger" sx={{ "& td, & th": { whiteSpace: "nowrap" } }}>
							<TableHead>
								<TableRow>
									<TableCell padding="checkbox">
										<Checkbox
											size="small"
											checked={allOnPageSelected}
											indeterminate={!allOnPageSelected && pageRows.some((row) => selected.has(row.studentEnrollmentId))}
											slotProps={{ input: { "aria-label": "Select all students on this page" } }}
											onChange={() =>
												setSelected((current) => {
													const next = new Set(current);
													pageRows.forEach((row) => (allOnPageSelected ? next.delete(row.studentEnrollmentId) : next.add(row.studentEnrollmentId)));
													return next;
												})
											}
										/>
									</TableCell>
									<TableCell>Student</TableCell>
									<TableCell>Adm. No.</TableCell>
									<TableCell>Class</TableCell>
									<TableCell align="right">Total fees</TableCell>
									<TableCell align="right">Paid</TableCell>
									<TableCell align="right">Outstanding</TableCell>
									<TableCell>Next due date</TableCell>
									<TableCell>Status</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{pageRows.map((row) => {
									const style = STATUS_STYLE[row.status];
									return (
										<TableRow key={row.studentEnrollmentId} hover onClick={() => openCollect(row)} sx={{ cursor: "pointer" }}>
											{/* A near miss on the checkbox must not open the student. */}
											<TableCell padding="checkbox" onClick={(e) => e.stopPropagation()} sx={{ cursor: "default" }}>
												<Checkbox
													size="small"
													checked={selected.has(row.studentEnrollmentId)}
													onChange={() => toggle(row.studentEnrollmentId)}
													slotProps={{ input: { "aria-label": `Select ${row.studentName}` } }}
												/>
											</TableCell>
											<TableCell>
												<Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
													<Avatar sx={{ width: 32, height: 32, fontSize: 13, fontWeight: 700, color: colors.accent, bgcolor: colors.accentSoft }}>{initials(row.studentName)}</Avatar>
													{/* The keyboard's way in; its click reaches the row, which opens the student. */}
													<ButtonBase sx={{ typography: "body2", fontWeight: 600, borderRadius: 0.5, "&.Mui-focusVisible": { outline: `2px solid ${colors.accent}`, outlineOffset: 2 } }}>
														{row.studentName}
													</ButtonBase>
												</Stack>
											</TableCell>
											<TableCell>{row.admissionNumber}</TableCell>
											<TableCell>{row.classLabel}</TableCell>
											<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{currency(row.totalFees)}</TableCell>
											<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{currency(row.paid)}</TableCell>
											<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700, color: row.outstanding > 0 ? colors.bad : colors.ink }}>
												{currency(row.outstanding)}
											</TableCell>
											<TableCell>{formatDate(row.nextDueDate)}</TableCell>
											<TableCell>
												<Chip size="small" label={style.label} sx={{ fontWeight: 600, color: style.color, backgroundColor: style.bg }} />
											</TableCell>
										</TableRow>
									);
								})}
								{overview && pageRows.length === 0 && (
									<TableRow>
										<TableCell colSpan={9} align="center" sx={{ py: 5, color: colors.inkSoft }}>
											{overview.ledger.length === 0 ? "No invoices generated yet — assign fees to a student to see them here." : status === UNPAID ? "No unpaid students match." : "No students match these filters."}
											{/* Otherwise searching for a student who has paid looks like they don't exist. */}
											{overview.ledger.length > 0 && status === UNPAID && (
												<Button size="small" onClick={() => setStatus(ALL_STATUSES)} sx={{ ml: 1 }}>
													Include paid students
												</Button>
											)}
										</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					</TableContainer>
					<TablePagination
						component="div"
						count={filtered.length}
						page={shownPage}
						onPageChange={(_, next) => setPage(next)}
						rowsPerPage={rowsPerPage}
						onRowsPerPageChange={(e) => {
							setRowsPerPage(Number(e.target.value));
							setPage(0);
						}}
						rowsPerPageOptions={[10, 25, 50]}
						labelDisplayedRows={({ from, to, count }) => (count === 0 ? "No students" : `Showing ${from}-${to} of ${count} students`)}
					/>
				</Stack>
			</Paper>

			<Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "1.2fr 1fr 1fr" } }}>
				<SectionCard title="Fee collection trend" icon={<PaymentsIcon fontSize="small" />} tint="violet">
					<Box sx={{ height: 240 }}>
						{overview && overview.trend.some((point) => point.collected > 0 || point.outstanding > 0) ? (
							<ResponsiveContainer width="100%" height="100%">
								<BarChart data={overview.trend} barGap={2}>
									<CartesianGrid strokeDasharray="3 3" vertical={false} stroke={colors.rule} />
									<XAxis dataKey="month" tickFormatter={shortMonth} tickLine={false} axisLine={false} />
									<YAxis tickFormatter={shortAmount} tickLine={false} axisLine={false} width={56} />
									<RechartsTooltip labelFormatter={(label) => shortMonth(String(label))} formatter={(value) => currency(Number(value))} />
									<Legend iconType="circle" />
									<Bar dataKey="collected" name="Collected" fill={colors.ok} radius={[4, 4, 0, 0]} />
									<Bar dataKey="outstanding" name="Outstanding" fill={colors.ruleStrong} radius={[4, 4, 0, 0]} />
								</BarChart>
							</ResponsiveContainer>
						) : (
							<EmptyChart message={overview ? "No invoices falling due in the last 6 months." : "Loading…"} />
						)}
					</Box>
				</SectionCard>

				<SectionCard title="Collection by class" icon={<AccountBalanceWalletIcon fontSize="small" />} tint="green">
					{overview && overview.byClass.length > 0 ? (
						<Stack spacing={1.75} sx={{ maxHeight: 240, overflowY: "auto", pr: 0.5 }}>
							{overview.byClass.map((item, index) => (
								<Box key={item.schoolClassId}>
									<Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
										<Typography variant="body2">{item.classLabel}</Typography>
										<Typography variant="body2" sx={{ fontWeight: 700 }}>
											{item.percent}%
										</Typography>
									</Box>
									<LinearProgress
										variant="determinate"
										value={item.percent}
										sx={{ height: 8, borderRadius: 4, backgroundColor: colors.paperSunken, "& .MuiLinearProgress-bar": { borderRadius: 4, backgroundColor: TYPE_COLORS[index % TYPE_COLORS.length] } }}
									/>
								</Box>
							))}
						</Stack>
					) : (
						<Box sx={{ height: 240 }}>
							<EmptyChart message={overview ? "No invoices yet." : "Loading…"} />
						</Box>
					)}
				</SectionCard>

				<SectionCard title="Fee type breakdown" icon={<ReceiptLongIcon fontSize="small" />} tint="orange">
					{overview && overview.byType.length > 0 ? (
						<Stack direction="row" spacing={2} sx={{ alignItems: "center", height: 240 }}>
							<Box sx={{ position: "relative", width: 170, height: 170, flexShrink: 0 }}>
								<ResponsiveContainer width="100%" height="100%">
									<PieChart>
										<Pie data={overview.byType} dataKey="amount" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2} stroke="none">
											{overview.byType.map((item, index) => (
												<Cell key={item.name} fill={TYPE_COLORS[index % TYPE_COLORS.length]} />
											))}
										</Pie>
										<RechartsTooltip formatter={(value) => currency(Number(value))} />
									</PieChart>
								</ResponsiveContainer>
								<Box sx={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
									<Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.1 }}>
										{shortAmount(typeTotal)}
									</Typography>
									<Typography variant="caption" sx={{ color: colors.inkSoft }}>
										Total fees
									</Typography>
								</Box>
							</Box>
							<Stack spacing={1} sx={{ minWidth: 0, flexGrow: 1 }}>
								{overview.byType.map((item, index) => (
									<Box key={item.name} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
										<Box sx={{ width: 10, height: 10, borderRadius: "50%", flexShrink: 0, backgroundColor: TYPE_COLORS[index % TYPE_COLORS.length] }} />
										<Typography variant="body2" noWrap sx={{ flexGrow: 1 }}>
											{item.name}
										</Typography>
										<Typography variant="body2" sx={{ fontWeight: 700 }}>
											{typeTotal > 0 ? Math.round((item.amount / typeTotal) * 100) : 0}%
										</Typography>
									</Box>
								))}
							</Stack>
						</Stack>
					) : (
						<Box sx={{ height: 240 }}>
							<EmptyChart message={overview ? "No invoices yet." : "Loading…"} />
						</Box>
					)}
				</SectionCard>
			</Box>

		</Stack>
	);
}
