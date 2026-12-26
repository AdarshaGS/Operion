import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import { ApiError } from "../../api/client";
import { getLeaveCreditHistory, type LeaveCreditHistory } from "../../api/leaveBalances";

const signed = (days: number) => (days > 0 ? `+${days}` : String(days));

/** "2027-01-01" as "January 2027", read as a calendar date so no time zone can shift the month. */
function monthLabel(month: string): string {
	const [year, monthNumber] = month.split("-").map(Number);
	return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

interface Props {
	staffProfileId: number;
	leaveType: { id: number; name: string };
	academicYearId: number;
	onClose: () => void;
}

/** Month by month, where one person's days of a monthly leave type came from. */
export function LeaveCreditHistoryDialog({ staffProfileId, leaveType, academicYearId, onClose }: Props) {
	const [history, setHistory] = useState<LeaveCreditHistory | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let current = true;
		getLeaveCreditHistory(staffProfileId, leaveType.id, academicYearId)
			.then((result) => current && setHistory(result))
			.catch((err) => current && setError(err instanceof ApiError ? err.message : "Failed to load the history"));
		return () => {
			current = false;
		};
	}, [staffProfileId, leaveType.id, academicYearId]);

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="xs">
			<DialogTitle>{leaveType.name} history</DialogTitle>
			<DialogContent>
				<Stack spacing={2}>
					{error && <Alert severity="error">{error}</Alert>}
					{history && history.credits.length === 0 && <Alert severity="info">No monthly days have been added for this year yet.</Alert>}
					{history && (history.credits.length > 0 || history.otherDays !== 0) && (
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>From</TableCell>
									<TableCell align="right">Days</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{history.credits.map((credit) => (
									<TableRow key={credit.month}>
										<TableCell>
											{monthLabel(credit.month)}
											{credit.days === 0 && " (maximum balance reached)"}
										</TableCell>
										<TableCell align="right">{signed(credit.days)}</TableCell>
									</TableRow>
								))}
								{history.otherDays !== 0 && (
									<TableRow>
										<TableCell>Set or changed by HR</TableCell>
										<TableCell align="right">{signed(history.otherDays)}</TableCell>
									</TableRow>
								)}
								<TableRow>
									<TableCell sx={{ fontWeight: 600 }}>Total allocated</TableCell>
									<TableCell align="right" sx={{ fontWeight: 600 }}>
										{history.allocatedDays}
									</TableCell>
								</TableRow>
							</TableBody>
						</Table>
					)}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Close</Button>
			</DialogActions>
		</Dialog>
	);
}
