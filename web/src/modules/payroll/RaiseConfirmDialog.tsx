import type { ReactNode } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { keyframes } from "@mui/material/styles";
import { money } from "./format";

const REDUCED_MOTION = "@media (prefers-reduced-motion: reduce)";

const cardRise = keyframes`
	from { transform: translateY(24px) scale(0.96); }
	to   { transform: none; }
`;

const lineRise = keyframes`
	from { opacity: 0; transform: translateY(8px); }
	to   { opacity: 1; transform: none; }
`;

/** The lines follow the card in one after the other. */
const LINES_SX = {
	pt: 1,
	"& > *": { animation: `${lineRise} 260ms ease-out both`, [REDUCED_MOTION]: { animation: "none" } },
	...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`& > *:nth-of-type(${n})`, { animationDelay: `${80 + n * 60}ms` }])),
};

export function RaiseLine({ label, children }: { label: string; children: ReactNode }) {
	return (
		<Stack direction="row" spacing={1} sx={{ justifyContent: "space-between" }}>
			<Typography variant="body2" color="text.secondary">{label}</Typography>
			<Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums", textAlign: "right" }}>{children}</Typography>
		</Stack>
	);
}

export interface RaiseConfirmDialogProps {
	people: number;
	/** The old and new basic, for a raise of one person. */
	change?: { oldBasic: number; newBasic: number };
	/** Already formatted, e.g. "01 Apr 2027". */
	effectiveFrom: string;
	totalIncrease: number;
	payArrears: boolean;
	saving: boolean;
	/** Shown whole, line breaks kept. Nothing was saved when this is set. */
	error: string | null;
	onCancel: () => void;
	onConfirm: () => void;
}

/** The one step before a raise is sent: who, from when, how much a month and whether arrears are paid. */
export function RaiseConfirmDialog({ people, change, effectiveFrom, totalIncrease, payArrears, saving, error, onCancel, onConfirm }: RaiseConfirmDialogProps) {
	return (
		<Dialog open onClose={saving ? undefined : onCancel} fullWidth maxWidth="xs"
			slotProps={{ paper: { sx: { animation: `${cardRise} 280ms cubic-bezier(0.2, 0.9, 0.3, 1.1)`, [REDUCED_MOTION]: { animation: "none" } } } }}>
			<DialogTitle>Confirm salary raise</DialogTitle>
			<DialogContent>
				<Stack spacing={1} sx={LINES_SX}>
					{error && <Alert severity="error" sx={{ whiteSpace: "pre-line" }}>{error}</Alert>}
					{change ? (
						<RaiseLine label="Basic salary">{money(change.oldBasic)} → {money(change.newBasic)}</RaiseLine>
					) : (
						<RaiseLine label="People">{people}</RaiseLine>
					)}
					<RaiseLine label="Effective from">{effectiveFrom}</RaiseLine>
					<RaiseLine label="Total monthly basic increase">{money(totalIncrease)}</RaiseLine>
					<RaiseLine label="Arrears">{payArrears ? "Will be paid" : "Not paid"}</RaiseLine>
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onCancel} disabled={saving}>Cancel</Button>
				<Button variant="contained" onClick={onConfirm} disabled={saving || people === 0}>{saving ? "Applying…" : "Confirm raise"}</Button>
			</DialogActions>
		</Dialog>
	);
}
