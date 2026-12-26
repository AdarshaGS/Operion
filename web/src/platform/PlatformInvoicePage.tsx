import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useLocation, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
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
import DeleteOutlineIcon from "@mui/icons-material/Delete";
import {
	correctInvoice,
	deleteInvoiceDraft,
	downloadInvoicePdf,
	getInvoice,
	issueInvoice,
	listInvoices,
	markInvoicePaid,
	saveInvoiceDraft,
	type PartySnapshot,
	type PlatformInvoiceResponse,
} from "./api/platformInvoices";
import { PlatformApiError } from "./api/platformClient";
import { useSuccessStamp } from "../components/SuccessStampProvider";
import { PlatformPageTitle } from "./layout/PlatformPageTitle";

const STATUS_COLOR: Record<string, "default" | "warning" | "success" | "error"> = {
	DRAFT: "default",
	ISSUED: "warning",
	PAID: "success",
	CANCELLED: "error",
};

function money(amount: number | null | undefined): string {
	if (amount === null || amount === undefined) return "—";
	return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface LineDraft {
	description: string;
	sac: string;
	quantity: string;
	unitPrice: string;
	discount: string;
	gstRate: string;
}

const EMPTY_LINE: LineDraft = { description: "", sac: "", quantity: "1", unitPrice: "0", discount: "0", gstRate: "18" };

function toLineDrafts(invoice: PlatformInvoiceResponse): LineDraft[] {
	return (invoice.lines ?? []).map((l) => ({
		description: l.description,
		sac: l.sac ?? "",
		quantity: String(l.quantity),
		unitPrice: String(l.unitPrice),
		discount: String(l.discount ?? 0),
		gstRate: String(l.gstRate),
	}));
}

function partyLines(party: PartySnapshot | null): string[] {
	if (!party) return [];
	const name = (party.tradeName as string | null) || (party.legalName as string | null) || (party.name as string | null);
	const cityLine = [party.city, party.stateName, party.pincode].filter(Boolean).join(", ");
	return [name, party.addressLine1, party.addressLine2, cityLine, party.gstin ? `GSTIN: ${party.gstin}` : null, party.pan ? `PAN: ${party.pan}` : null]
		.filter((v): v is string => Boolean(v));
}

function PartyBlock({ title, party }: { title: string; party: PartySnapshot | null }) {
	return (
		<Box sx={{ flex: 1 }}>
			<Typography variant="overline" color="text.secondary">
				{title}
			</Typography>
			{partyLines(party).map((line, i) => (
				<Typography key={line} variant={i === 0 ? "subtitle2" : "body2"}>
					{line}
				</Typography>
			))}
		</Box>
	);
}

/** Single platform invoice / credit note. Drafts are editable (totals always come from the server
 * after a save - no tax math here); everything else is a read-only tax-invoice view. */
export function PlatformInvoicePage() {
	const { invoiceId } = useParams();
	const navigate = useNavigate();
	const successStamp = useSuccessStamp();
	const location = useLocation();
	const arrivalNotice = (location.state as { notice?: string } | null)?.notice ?? null;
	const id = Number(invoiceId);

	const [invoice, setInvoice] = useState<PlatformInvoiceResponse | null>(null);
	const [related, setRelated] = useState<PlatformInvoiceResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [issueError, setIssueError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [dirty, setDirty] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	const [periodStart, setPeriodStart] = useState("");
	const [periodEnd, setPeriodEnd] = useState("");
	const [dueDate, setDueDate] = useState("");
	const [poNumber, setPoNumber] = useState("");
	const [notes, setNotes] = useState("");
	const [lines, setLines] = useState<LineDraft[]>([]);

	const [confirm, setConfirm] = useState<"issue" | "delete" | null>(null);
	const [correctOpen, setCorrectOpen] = useState(false);
	const [reason, setReason] = useState("");

	const apply = useCallback((inv: PlatformInvoiceResponse) => {
		setInvoice(inv);
		setPeriodStart(inv.periodStart ?? "");
		setPeriodEnd(inv.periodEnd ?? "");
		setDueDate(inv.dueDate ?? "");
		setPoNumber(inv.poNumber ?? "");
		setNotes(inv.notes ?? "");
		setLines(toLineDrafts(inv));
		setDirty(false);
	}, []);

	useEffect(() => {
		setInvoice(null);
		setError(null);
		setIssueError(null);
		setNotice(arrivalNotice);
		getInvoice(id)
			.then((inv) => {
				apply(inv);
				if (inv.status !== "DRAFT") {
					// Forward links (original -> credit note / replacement draft) are not on the document itself.
					listInvoices(inv.organisationId)
						.then(setRelated)
						.catch(() => setRelated([]));
				} else {
					setRelated([]);
				}
			})
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load invoice"));
	}, [id, apply, arrivalNotice]);

	function edit<T>(setter: (v: T) => void) {
		return (value: T) => {
			setter(value);
			setDirty(true);
		};
	}

	function updateLine(index: number, patch: Partial<LineDraft>) {
		setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
		setDirty(true);
	}

	async function run(action: () => Promise<void>, fallback: string) {
		setBusy(true);
		setError(null);
		try {
			await action();
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : fallback);
		} finally {
			setBusy(false);
		}
	}

	function handleSave() {
		if (!invoice) return Promise.resolve();
		setNotice(null);
		return run(async () => {
			const saved = await saveInvoiceDraft(invoice.id, {
				periodStart,
				periodEnd,
				dueDate: dueDate || null,
				poNumber: poNumber || null,
				notes: notes || null,
				lines: lines.map((l) => ({
					description: l.description,
					sac: l.sac.trim(),
					quantity: Number(l.quantity),
					unitPrice: Number(l.unitPrice),
					discount: Number(l.discount || 0),
					gstRate: Number(l.gstRate),
				})),
				version: invoice.version,
			});
			apply(saved);
			setNotice("Draft saved. Totals shown are calculated by the server.");
		}, "Failed to save draft");
	}

	function handleIssue() {
		if (!invoice) return;
		setConfirm(null);
		setIssueError(null);
		setBusy(true);
		issueInvoice(invoice.id)
			.then((issued) => {
				apply(issued);
				setNotice(`Invoice ${issued.invoiceNumber ?? ""} issued.`);
				listInvoices(issued.organisationId).then(setRelated).catch(() => setRelated([]));
			})
			.catch((err) => setIssueError(err instanceof PlatformApiError ? err.message : "Failed to issue invoice"))
			.finally(() => setBusy(false));
	}

	function handleDelete() {
		if (!invoice) return;
		setConfirm(null);
		const orgId = invoice.organisationId;
		void run(async () => {
			await deleteInvoiceDraft(invoice.id);
			navigate(`/platform/organisations/${orgId}`);
		}, "Failed to delete draft");
	}

	function handleMarkPaid() {
		if (!invoice) return;
		void run(async () => {
			apply(await markInvoicePaid(invoice.id));
			successStamp.show("Invoice marked paid");
		}, "Failed to mark invoice paid");
	}

	function handleDownload() {
		if (!invoice) return;
		void run(() => downloadInvoicePdf(invoice), "Failed to download PDF");
	}

	function handleCorrect() {
		if (!invoice) return;
		void run(async () => {
			const result = await correctInvoice(invoice.id, reason.trim());
			setCorrectOpen(false);
			setReason("");
			navigate(`/platform/invoices/${result.newDraft.id}`, {
				state: { notice: `Credit note ${result.creditNote.invoiceNumber ?? ""} issued. Edit this replacement draft and issue it.` },
			});
		}, "Failed to correct invoice");
	}

	if (error && !invoice) return <Alert severity="error">{error}</Alert>;
	if (!invoice) return <Typography color="text.secondary">Loading invoice…</Typography>;

	const isDraft = invoice.status === "DRAFT";
	const isCreditNote = invoice.documentType === "CREDIT_NOTE";
	const docLabel = isCreditNote ? "Credit note" : "Tax invoice";
	const title = isDraft ? `Draft ${isCreditNote ? "credit note" : "invoice"}` : `${docLabel} ${invoice.invoiceNumber ?? ""}`.trim();
	const creditNoteOf = related.find((r) => r.originalInvoiceId === invoice.id);
	const replacement = related.find((r) => r.correctedFromId === invoice.id);
	const canCorrect = !isDraft && !isCreditNote && !invoice.legacy && (invoice.status === "ISSUED" || invoice.status === "PAID");
	const paid = invoice.status === "PAID";
	const needsProfile = issueError !== null && /profile|GSTIN|SAC|state/i.test(issueError);

	return (
		<Stack spacing={2}>
			<PlatformPageTitle title={title} backTo="/platform/invoices" backLabel="Back to invoices" />

			<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
				<Chip label={invoice.status} size="small" color={STATUS_COLOR[invoice.status] ?? "default"} />
				<Chip label={isCreditNote ? "Credit note" : "Invoice"} size="small" variant="outlined" />
				<Link component={RouterLink} to={`/platform/organisations/${invoice.organisationId}`} variant="body2">
					School #{invoice.organisationId}
				</Link>
				{invoice.originalInvoiceId && (
					<Link component={RouterLink} to={`/platform/invoices/${invoice.originalInvoiceId}`} variant="body2">
						{isCreditNote ? "Reverses" : "Corrects"} {invoice.originalInvoiceNumber ?? `#${invoice.originalInvoiceId}`}
					</Link>
				)}
				{invoice.correctedFromId && (
					<Link component={RouterLink} to={`/platform/invoices/${invoice.correctedFromId}`} variant="body2">
						Replaces invoice #{invoice.correctedFromId}
					</Link>
				)}
				{creditNoteOf && (
					<Link component={RouterLink} to={`/platform/invoices/${creditNoteOf.id}`} variant="body2">
						Credit note {creditNoteOf.invoiceNumber ?? `#${creditNoteOf.id}`}
					</Link>
				)}
				{replacement && (
					<Link component={RouterLink} to={`/platform/invoices/${replacement.id}`} variant="body2">
						Replacement {replacement.invoiceNumber ?? "draft"}
					</Link>
				)}
			</Stack>

			{error && <Alert severity="error">{error}</Alert>}
			{notice && <Alert severity="success">{notice}</Alert>}
			{issueError && (
				<Alert severity="error">
					{issueError}
					{needsProfile && (
						<Stack direction="row" spacing={2} sx={{ mt: 0.5 }}>
							<Link component={RouterLink} to="/platform/settings">
								Platform settings
							</Link>
							<Link component={RouterLink} to={`/platform/organisations/${invoice.organisationId}`}>
								School page
							</Link>
						</Stack>
					)}
				</Alert>
			)}
			{invoice.legacy && (
				<Alert severity="info">Legacy invoice (before GST invoicing) — no PDF or correction.</Alert>
			)}
			{invoice.status === "CANCELLED" && invoice.cancelReason && (
				<Alert severity="warning">Cancelled: {invoice.cancelReason}</Alert>
			)}

			{isDraft ? (
				<Paper sx={{ p: 2 }}>
					<Stack spacing={2}>
						<Stack direction={{ xs: "column", md: "row" }} spacing={2}>
							<TextField label="Period start" type="date" value={periodStart} onChange={(e) => edit(setPeriodStart)(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
							<TextField label="Period end" type="date" value={periodEnd} onChange={(e) => edit(setPeriodEnd)(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
							<TextField label="Due date" type="date" value={dueDate} onChange={(e) => edit(setDueDate)(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
							<TextField label="PO number" value={poNumber} onChange={(e) => edit(setPoNumber)(e.target.value)} fullWidth />
						</Stack>
						<TextField label="Notes" value={notes} onChange={(e) => edit(setNotes)(e.target.value)} multiline minRows={2} fullWidth />

						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Description</TableCell>
										<TableCell>SAC</TableCell>
										<TableCell>Qty</TableCell>
										<TableCell>Unit price</TableCell>
										<TableCell>Discount</TableCell>
										<TableCell>GST %</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{lines.map((line, i) => (
										<TableRow key={i}>
											<TableCell sx={{ minWidth: 220 }}>
												<TextField size="small" value={line.description} onChange={(e) => updateLine(i, { description: e.target.value })} slotProps={{ htmlInput: { "aria-label": `Description ${i + 1}` } }} fullWidth />
											</TableCell>
											<TableCell sx={{ width: 110 }}>
												<TextField size="small" value={line.sac} onChange={(e) => updateLine(i, { sac: e.target.value })} slotProps={{ htmlInput: { "aria-label": `SAC ${i + 1}` } }} />
											</TableCell>
											<TableCell sx={{ width: 90 }}>
												<TextField size="small" type="number" value={line.quantity} onChange={(e) => updateLine(i, { quantity: e.target.value })} slotProps={{ htmlInput: { "aria-label": `Quantity ${i + 1}`, min: 0, step: "any" } }} />
											</TableCell>
											<TableCell sx={{ width: 120 }}>
												<TextField size="small" type="number" value={line.unitPrice} onChange={(e) => updateLine(i, { unitPrice: e.target.value })} slotProps={{ htmlInput: { "aria-label": `Unit price ${i + 1}`, min: 0, step: "0.01" } }} />
											</TableCell>
											<TableCell sx={{ width: 110 }}>
												<TextField size="small" type="number" value={line.discount} onChange={(e) => updateLine(i, { discount: e.target.value })} slotProps={{ htmlInput: { "aria-label": `Discount ${i + 1}`, min: 0, step: "0.01" } }} />
											</TableCell>
											<TableCell sx={{ width: 90 }}>
												<TextField size="small" type="number" value={line.gstRate} onChange={(e) => updateLine(i, { gstRate: e.target.value })} slotProps={{ htmlInput: { "aria-label": `GST rate ${i + 1}`, min: 0, max: 28, step: "any" } }} />
											</TableCell>
											<TableCell>
												<IconButton aria-label={`Remove line ${i + 1}`} size="small" onClick={() => { setLines((prev) => prev.filter((_, idx) => idx !== i)); setDirty(true); }}>
													<DeleteOutlineIcon fontSize="small" />
												</IconButton>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
						<Box>
							<Button size="small" startIcon={<AddIcon />} onClick={() => { setLines((prev) => [...prev, { ...EMPTY_LINE }]); setDirty(true); }}>
								Add line
							</Button>
						</Box>
						{lines.length === 0 && <Alert severity="info">Add at least one line before saving.</Alert>}
					</Stack>
				</Paper>
			) : (
				<Paper sx={{ p: 2 }}>
					<Stack spacing={2}>
						{!invoice.legacy && (
							<Stack direction={{ xs: "column", md: "row" }} spacing={3}>
								<PartyBlock title="Supplier" party={invoice.supplier} />
								<PartyBlock title="Bill to" party={invoice.recipient} />
								<Box sx={{ flex: 1 }}>
									<Typography variant="overline" color="text.secondary">Details</Typography>
									<Typography variant="body2">Number: {invoice.invoiceNumber}</Typography>
									<Typography variant="body2">Date: {invoice.invoiceDate ?? "—"}</Typography>
									<Typography variant="body2">Due: {invoice.dueDate ?? "—"}</Typography>
									<Typography variant="body2">Place of supply: {invoice.placeOfSupplyName ?? invoice.placeOfSupply ?? "—"}</Typography>
									<Typography variant="body2">Supply type: {invoice.supplyType ?? "—"}</Typography>
									{invoice.poNumber && <Typography variant="body2">PO: {invoice.poNumber}</Typography>}
								</Box>
							</Stack>
						)}
						<Typography variant="body2">
							Period: {invoice.periodStart} – {invoice.periodEnd}
							{invoice.legacy && ` · Due ${invoice.dueDate}`}
						</Typography>
						{invoice.legacy && <Typography variant="body2">Amount: {money(invoice.amount)}</Typography>}
						{!invoice.legacy && (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>#</TableCell>
											<TableCell>Description</TableCell>
											<TableCell>SAC</TableCell>
											<TableCell align="right">Qty</TableCell>
											<TableCell align="right">Rate</TableCell>
											<TableCell align="right">Discount</TableCell>
											<TableCell align="right">Taxable</TableCell>
											<TableCell align="right">GST %</TableCell>
											<TableCell align="right">Total</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{(invoice.lines ?? []).map((l) => (
											<TableRow key={l.lineNo}>
												<TableCell>{l.lineNo}</TableCell>
												<TableCell>{l.description}</TableCell>
												<TableCell>{l.sac ?? "—"}</TableCell>
												<TableCell align="right">{l.quantity}</TableCell>
												<TableCell align="right">{money(l.unitPrice)}</TableCell>
												<TableCell align="right">{money(l.discount ?? 0)}</TableCell>
												<TableCell align="right">{money(l.taxableValue)}</TableCell>
												<TableCell align="right">{l.gstRate}</TableCell>
												<TableCell align="right">{money(l.lineTotal)}</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						)}
						{invoice.notes && <Typography variant="body2">Notes: {invoice.notes}</Typography>}
					</Stack>
				</Paper>
			)}

			{!invoice.legacy && (
				<Paper sx={{ p: 2 }} aria-label="Totals">
					<Stack spacing={0.5} sx={{ alignItems: "flex-end" }}>
						<Typography variant="body2">Taxable value: {money(invoice.taxableTotal)}</Typography>
						<Typography variant="body2">CGST: {money(invoice.cgstTotal)}</Typography>
						<Typography variant="body2">SGST: {money(invoice.sgstTotal)}</Typography>
						<Typography variant="body2">IGST: {money(invoice.igstTotal)}</Typography>
						<Typography variant="body2">Round off: {money(invoice.roundOff)}</Typography>
						<Typography variant="h6">Grand total: {money(invoice.amount)}</Typography>
						{invoice.amountInWords && <Typography variant="body2" color="text.secondary">{invoice.amountInWords}</Typography>}
					</Stack>
				</Paper>
			)}

			<Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
				{isDraft && (
					<>
						<Button variant="contained" onClick={() => void handleSave()} disabled={busy || lines.length === 0 || !dirty}>
							Save
						</Button>
						<Tooltip title={dirty ? "Save your changes before issuing" : ""}>
							<span>
								<Button variant="contained" color="success" onClick={() => setConfirm("issue")} disabled={busy || dirty || lines.length === 0}>
									Issue
								</Button>
							</span>
						</Tooltip>
						<Button color="error" onClick={() => setConfirm("delete")} disabled={busy}>
							Delete draft
						</Button>
					</>
				)}
				{!isDraft && !invoice.legacy && (
					<Button variant="outlined" onClick={handleDownload} disabled={busy}>
						Download PDF
					</Button>
				)}
				{invoice.status === "ISSUED" && (
					<Button variant="outlined" onClick={handleMarkPaid} disabled={busy}>
						Mark paid
					</Button>
				)}
				{canCorrect && (
					<Tooltip title={paid ? "Paid invoices can't be corrected yet — refunds arrive with the payments ledger." : ""}>
						<span>
							<Button variant="outlined" color="warning" onClick={() => setCorrectOpen(true)} disabled={busy || paid}>
								Correct invoice
							</Button>
						</span>
					</Tooltip>
				)}
			</Stack>

			<Dialog open={confirm === "issue"} onClose={() => setConfirm(null)}>
				<DialogTitle>Issue invoice?</DialogTitle>
				<DialogContent>
					<DialogContentText>Issuing assigns the invoice number and locks it. Changes after this need a correction (credit note).</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirm(null)}>Cancel</Button>
					<Button variant="contained" onClick={handleIssue}>
						Confirm issue
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={confirm === "delete"} onClose={() => setConfirm(null)}>
				<DialogTitle>Delete draft?</DialogTitle>
				<DialogContent>
					<DialogContentText>This draft will be permanently removed.</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirm(null)}>Cancel</Button>
					<Button color="error" variant="contained" onClick={handleDelete}>
						Delete
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={correctOpen} onClose={() => setCorrectOpen(false)} fullWidth maxWidth="sm">
				<DialogTitle>Correct invoice</DialogTitle>
				<DialogContent>
					<DialogContentText sx={{ mb: 2 }}>
						This issues a credit note that reverses {invoice.invoiceNumber} and creates a new pre-filled draft you can edit and issue.
					</DialogContentText>
					<TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} multiline minRows={2} fullWidth required />
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setCorrectOpen(false)}>Cancel</Button>
					<Button variant="contained" onClick={handleCorrect} disabled={busy || reason.trim().length === 0}>
						Issue credit note
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
