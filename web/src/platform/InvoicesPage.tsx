import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import { listOrganisations, type OrganisationResponse } from "./api/organisations";
import { PlatformApiError } from "./api/platformClient";
import { listAllInvoices, type InvoiceDocumentType, type InvoiceStatus, type PlatformInvoiceResponse } from "./api/platformInvoices";
import { PlatformPageTitle } from "./layout/PlatformPageTitle";

const STATUS_COLOR: Record<string, "default" | "warning" | "success" | "error"> = {
	DRAFT: "default",
	ISSUED: "warning",
	PAID: "success",
	CANCELLED: "error",
};

const STATUSES: InvoiceStatus[] = ["DRAFT", "ISSUED", "PAID", "CANCELLED"];

function currency(amount: number | null): string {
	return amount === null || amount === undefined ? "—" : `₹${amount.toLocaleString("en-IN")}`;
}

/** Cross-org browse view over GET /api/v1/platform/invoices - same "endpoint existed for
 * the dashboard, nothing let you browse it" gap as SubscriptionsPage. */
export function InvoicesPage() {
	const navigate = useNavigate();
	const [invoices, setInvoices] = useState<PlatformInvoiceResponse[] | null>(null);
	const [organisations, setOrganisations] = useState<OrganisationResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [type, setType] = useState<"" | InvoiceDocumentType>("");
	const [status, setStatus] = useState<"" | InvoiceStatus>("");

	useEffect(() => {
		listOrganisations()
			.then(setOrganisations)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load invoices"));
	}, []);

	useEffect(() => {
		listAllInvoices({ type: type || undefined, status: status || undefined })
			.then(setInvoices)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load invoices"));
	}, [type, status]);

	const orgName = (id: number) => organisations.find((org) => org.id === id)?.name ?? `#${id}`;

	return (
		<Stack spacing={2}>
			<PlatformPageTitle title="Invoices" />

			<Stack direction="row" spacing={2}>
				<TextField select size="small" label="Type" value={type} onChange={(e) => setType(e.target.value as "" | InvoiceDocumentType)} sx={{ minWidth: 160 }}>
					<MenuItem value="">All</MenuItem>
					<MenuItem value="INVOICE">Invoice</MenuItem>
					<MenuItem value="CREDIT_NOTE">Credit note</MenuItem>
				</TextField>
				<TextField select size="small" label="Status" value={status} onChange={(e) => setStatus(e.target.value as "" | InvoiceStatus)} sx={{ minWidth: 160 }}>
					<MenuItem value="">All</MenuItem>
					{STATUSES.map((st) => (
						<MenuItem key={st} value={st}>
							{st}
						</MenuItem>
					))}
				</TextField>
			</Stack>

			{error && <Alert severity="error">{error}</Alert>}

			{invoices && invoices.length === 0 && <Alert severity="info">No invoices found.</Alert>}

			{invoices && invoices.length > 0 && (
				<TableContainer component={Paper}>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Number</TableCell>
								<TableCell>Type</TableCell>
								<TableCell>Status</TableCell>
								<TableCell>School</TableCell>
								<TableCell>Date</TableCell>
								<TableCell>Total</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{invoices
								.slice()
								.sort((a, b) => (b.invoiceDate ?? b.periodStart).localeCompare(a.invoiceDate ?? a.periodStart) || b.id - a.id)
								.map((invoice) => (
									<TableRow
										key={invoice.id}
										hover
										sx={{ cursor: "pointer" }}
										onClick={() => navigate(`/platform/invoices/${invoice.id}`)}
									>
										<TableCell>{invoice.invoiceNumber ?? "Draft"}</TableCell>
										<TableCell>
											<Chip label={invoice.documentType === "CREDIT_NOTE" ? "Credit note" : "Invoice"} size="small" variant="outlined" />
										</TableCell>
										<TableCell>
											<Chip label={invoice.status} size="small" color={STATUS_COLOR[invoice.status] ?? "default"} />
										</TableCell>
										<TableCell>{orgName(invoice.organisationId)}</TableCell>
										<TableCell>{invoice.invoiceDate ?? invoice.periodStart}</TableCell>
										<TableCell>{currency(invoice.amount)}</TableCell>
									</TableRow>
								))}
						</TableBody>
					</Table>
				</TableContainer>
			)}
		</Stack>
	);
}
