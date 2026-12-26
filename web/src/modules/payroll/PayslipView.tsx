import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { settlementText, type PayslipLineResponse, type PayslipResponse } from "../../api/payroll";
import { ApiError, downloadFile } from "../../api/client";
import { PAYMENT_MODE_LABELS, money, monthLabel, runStatusColor } from "./format";
import { TdsWorkingPanel } from "./TdsWorkingPanel";

interface PayslipViewProps {
	payslip: PayslipResponse;
	/** Renders a trailing cell per line - the admin draft view uses it for "remove adjustment". */
	lineAction?: (line: PayslipLineResponse) => React.ReactNode;
	/** API path of the server-rendered PDF; when set a "Download PDF" button is shown (hidden when printing). */
	pdfPath?: string;
	/** Extra controls next to the payment status (the admin page puts "Record payment" / "Undo" here). */
	paymentActions?: React.ReactNode;
	/** Extra controls next to the unpaid days (the admin page puts "Adjust unpaid days" here). */
	unpaidActions?: React.ReactNode;
	/** API path of the TDS working; when set (and TDS applied) a "How was this calculated?" breakdown is offered. */
	tdsWorkingPath?: string;
}

/** Print-styled payslip shared by the admin and self-service pages (browser print, or the server PDF via pdfPath). */
export function PayslipView({ payslip, lineAction, pdfPath, paymentActions, unpaidActions, tdsWorkingPath }: PayslipViewProps) {
	const [downloadError, setDownloadError] = useState<string | null>(null);
	const earnings = payslip.lines.filter((line) => line.type === "EARNING");
	const deductions = payslip.lines.filter((line) => line.type === "DEDUCTION");

	function handleDownload() {
		setDownloadError(null);
		downloadFile(pdfPath!, `payslip-${payslip.employeeCode}-${payslip.payYear}-${String(payslip.payMonth).padStart(2, "0")}.pdf`).catch((err) =>
			setDownloadError(err instanceof ApiError ? err.message : "Failed to download the payslip"),
		);
	}

	function section(title: string, lines: PayslipLineResponse[], total: number) {
		return (
			<Box sx={{ flex: 1, minWidth: 260 }}>
				<Typography variant="subtitle2" sx={{ mb: 1 }}>
					{title}
				</Typography>
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>Item</TableCell>
							<TableCell align="right">Amount</TableCell>
							{lineAction && <TableCell />}
						</TableRow>
					</TableHead>
					<TableBody>
						{lines.map((line) => (
							<TableRow key={line.id}>
								<TableCell>
									{line.label}
									{line.source === "ADJUSTMENT" && <Chip label="adjustment" size="small" sx={{ ml: 1 }} />}
									{line.source === "ARREARS" && line.note && (
										<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
											{line.note}
										</Typography>
									)}
								</TableCell>
								<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
									{money(line.amount)}
								</TableCell>
								{lineAction && <TableCell align="right">{lineAction(line)}</TableCell>}
							</TableRow>
						))}
						<TableRow>
							<TableCell sx={{ fontWeight: 600 }}>Total</TableCell>
							<TableCell align="right" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
								{money(total)}
							</TableCell>
							{lineAction && <TableCell />}
						</TableRow>
					</TableBody>
				</Table>
			</Box>
		);
	}

	return (
		<Paper sx={{ p: 3 }} className="payslip-print">
			<Stack spacing={2}>
				<Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 1 }}>
					<Box>
						<Typography variant="h6">Payslip - {monthLabel(payslip.payYear, payslip.payMonth)}</Typography>
						<Typography variant="body2" color="text.secondary">
							{payslip.staffName} · {payslip.employeeCode}
							{payslip.designationName ? ` · ${payslip.designationName}` : ""}
							{payslip.departmentName ? ` · ${payslip.departmentName}` : ""}
						</Typography>
						{payslip.calendarDays != null && payslip.payableDays != null && payslip.payableDays < payslip.calendarDays && (
							<Typography variant="body2" color="text.secondary">
								Payable days {payslip.payableDays} / {payslip.calendarDays}
							</Typography>
						)}
						{(payslip.unpaidDays ?? 0) > 0 && (
							<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
								<Typography variant="body2" color="text.secondary">
									Unpaid days {payslip.unpaidDays}
								</Typography>
								{payslip.unpaidDaysSource && <Chip label={payslip.unpaidDaysSource} size="small" />}
								{unpaidActions && <span className="no-print">{unpaidActions}</span>}
							</Stack>
						)}
						{(payslip.unpaidDays ?? 0) <= 0 && unpaidActions && <span className="no-print">{unpaidActions}</span>}
						{payslip.unpaidDaysSource === "MANUAL" && payslip.unpaidDaysNote && (
							<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
								Adjustment note: {payslip.unpaidDaysNote}
							</Typography>
						)}
					</Box>
					<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
						<Chip label={payslip.runStatus} size="small" color={runStatusColor(payslip.runStatus)} />
						{pdfPath && (
							<Button className="no-print" size="small" onClick={handleDownload}>
								Download PDF
							</Button>
						)}
					</Stack>
				</Stack>
				{downloadError && (
					<Alert severity="error" className="no-print">
						{downloadError}
					</Alert>
				)}
				<Divider />
				<Stack direction={{ xs: "column", md: "row" }} spacing={3}>
					{section("Earnings", earnings, payslip.grossEarnings)}
					{section("Deductions", deductions, payslip.totalDeductions)}
				</Stack>
				<Divider />
				<Stack direction="row" sx={{ justifyContent: "space-between" }}>
					<Typography variant="h6">Net pay</Typography>
					<Typography variant="h6" sx={{ fontVariantNumeric: "tabular-nums" }}>
						{money(payslip.netPay)}
					</Typography>
				</Stack>
				{payslip.tdsProjectedAnnualTax !== null && (
					<TdsWorkingPanel projectedAnnualTax={payslip.tdsProjectedAnnualTax} ytdBefore={payslip.tdsYtdBefore} workingPath={tdsWorkingPath} />
				)}
				{(payslip.employerPf !== null || payslip.employerEsi !== null) && (
					<Typography variant="body2" color="text.secondary">
						Employer contributions (not deducted from this pay):
						{payslip.employerPf !== null ? ` PF ${money(payslip.employerPf)}` : ""}
						{payslip.employerPf !== null && payslip.employerEsi !== null ? "," : ""}
						{payslip.employerEsi !== null ? ` ESI ${money(payslip.employerEsi)}` : ""}
					</Typography>
				)}
				{payslip.runStatus === "FINALIZED" && (
					<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
						<Chip label={payslip.paymentStatus === "PAID" ? "Paid" : "Unpaid"} size="small" color={payslip.paymentStatus === "PAID" ? "success" : "default"} />
						{payslip.paymentStatus === "PAID" && (
							<Typography variant="body2" color="text.secondary">
								Paid on {payslip.paidOn}
								{payslip.paymentMode ? ` by ${PAYMENT_MODE_LABELS[payslip.paymentMode]}` : ""}
								{payslip.paymentReference ? ` (ref ${payslip.paymentReference})` : ""}
							</Typography>
						)}
						{settlementText(payslip, money) && (
							<Typography variant="body2" color="text.secondary">
								{settlementText(payslip, money)}
							</Typography>
						)}
						{paymentActions && <span className="no-print">{paymentActions}</span>}
					</Stack>
				)}
			</Stack>
		</Paper>
	);
}
