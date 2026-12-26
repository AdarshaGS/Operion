import { useMemo, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Radio from "@mui/material/Radio";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { publishPriceList, type PriceListResponse, type PublishPriceListRequest } from "../api/priceList";
import { StaleVersionAlert } from "../billing/StaleVersionAlert";
import { errorMessage, isStale } from "../finance/financeUtils";

const TERMS = [1, 2, 3, 4, 6, 12];
const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,29}$/;

interface PackDraft {
	key: number;
	code: string;
	isNew: boolean;
	name: string;
	description: string;
	core: boolean;
	price: string;
	sortOrder: string;
	modules: string[];
}

interface SlabDraft {
	key: number;
	minStudents: string;
	discountPercent: string;
}

/** Every module the platform can switch on. Each module sits in exactly one pack, so the current list's
 * packs already name them all. */
function moduleCatalogue(list: PriceListResponse): { code: string; label: string }[] {
	return list.packs.flatMap((p) => p.modules);
}

export function PriceListEditor({
	current,
	onCancel,
	onPublished,
	onReload,
}: {
	current: PriceListResponse;
	onCancel: () => void;
	onPublished: (list: PriceListResponse) => void;
	onReload: () => void;
}) {
	const catalogue = useMemo(() => moduleCatalogue(current), [current]);
	const [packs, setPacks] = useState<PackDraft[]>(() =>
		[...current.packs]
			.sort((a, b) => a.sortOrder - b.sortOrder)
			.map((p, i) => ({
				key: i,
				code: p.code,
				isNew: false,
				name: p.name,
				description: p.description ?? "",
				core: p.core,
				price: String(p.pricePerStudentPerYear),
				sortOrder: String(p.sortOrder),
				modules: p.modules.map((m) => m.code),
			})),
	);
	const [slabs, setSlabs] = useState<SlabDraft[]>(() =>
		current.discountSlabs.map((s, i) => ({ key: i, minStudents: String(s.minStudents), discountPercent: String(s.discountPercent) })),
	);
	const [minimum, setMinimum] = useState(String(current.minimumAnnualAmount));
	const [setupFee, setSetupFee] = useState(String(current.setupFee));
	const [terms, setTerms] = useState(String(current.termsPerYear));
	const [quoteTerms, setQuoteTerms] = useState(current.quoteTerms);
	const [changeNote, setChangeNote] = useState("");
	const [nextKey, setNextKey] = useState(1000);
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);
	const [stale, setStale] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const assigned = new Set(packs.flatMap((p) => p.modules));
	const unassigned = catalogue.filter((m) => !assigned.has(m.code));
	const coreCount = packs.filter((p) => p.core).length;
	const codes = packs.map((p) => p.code);

	const problems: string[] = [];
	if (packs.length < 1 || packs.length > 10) problems.push("Use 1 to 10 packs.");
	if (coreCount !== 1) problems.push("Choose exactly one Core pack.");
	if (unassigned.length > 0) problems.push(`Assign every module to a pack. Not assigned: ${unassigned.map((m) => m.label).join(", ")}.`);
	if (packs.some((p) => !CODE_PATTERN.test(p.code))) problems.push("Pack codes use capital letters, digits and underscores (2 to 30 characters).");
	if (new Set(codes).size !== codes.length) problems.push("Pack codes must be different.");
	if (packs.some((p) => p.name.trim() === "" || p.name.length > 100)) problems.push("Every pack needs a name (up to 100 characters).");
	if (packs.some((p) => p.price.trim() === "" || !(Number(p.price) >= 0))) problems.push("Pack prices must be 0 or more.");
	if (packs.some((p) => p.sortOrder.trim() === "" || !Number.isInteger(Number(p.sortOrder)))) problems.push("Sort order must be a whole number.");
	if (minimum.trim() === "" || !(Number(minimum) >= 0)) problems.push("Minimum must be 0 or more.");
	if (setupFee.trim() === "" || !(Number(setupFee) >= 0)) problems.push("Setup fee must be 0 or more.");
	if (slabs.length > 5) problems.push("Use at most 5 discount slabs.");
	if (slabs.some((s) => !(Number.isInteger(Number(s.minStudents)) && Number(s.minStudents) >= 1) || !(Number(s.discountPercent) > 0 && Number(s.discountPercent) <= 90))) {
		problems.push("Each slab needs 1 or more students and a discount above 0 and up to 90%.");
	}
	if (new Set(slabs.map((s) => s.minStudents)).size !== slabs.length) problems.push("Discount slabs must start at different student counts.");
	if (quoteTerms.trim() === "" || quoteTerms.length > 2000) problems.push("Quote terms are required (up to 2,000 characters).");
	const canPublish = problems.length === 0 && !busy;

	function updatePack(key: number, patch: Partial<PackDraft>) {
		setPacks((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
	}

	/** A module belongs to one pack only, so picking it here takes it away from any other pack. */
	function setModules(key: number, selected: string[]) {
		setPacks((prev) =>
			prev.map((p) => (p.key === key ? { ...p, modules: selected } : { ...p, modules: p.modules.filter((m) => !selected.includes(m)) })),
		);
	}

	function addPack() {
		const key = nextKey;
		setNextKey(key + 1);
		setPacks((prev) => [...prev, { key, code: "", isNew: true, name: "", description: "", core: false, price: "0", sortOrder: String(prev.length + 1), modules: [] }]);
	}

	async function publish() {
		setBusy(true);
		setError(null);
		const body: PublishPriceListRequest = {
			basedOnVersion: current.listVersion,
			minimumAnnualAmount: Number(minimum),
			setupFee: Number(setupFee),
			termsPerYear: Number(terms),
			quoteTerms: quoteTerms.trim(),
			changeNote: changeNote.trim() === "" ? null : changeNote.trim(),
			packs: packs.map((p) => ({
				code: p.code,
				name: p.name.trim(),
				description: p.description.trim() === "" ? null : p.description.trim(),
				core: p.core,
				pricePerStudentPerYear: Number(p.price),
				sortOrder: Number(p.sortOrder),
				modules: p.modules,
			})),
			discountSlabs: slabs.map((s) => ({ minStudents: Number(s.minStudents), discountPercent: Number(s.discountPercent) })),
		};
		try {
			const saved = await publishPriceList(body);
			setConfirming(false);
			onPublished(saved);
		} catch (err) {
			setConfirming(false);
			if (isStale(err)) setStale(true);
			else setError(errorMessage(err, "Could not publish the price list."));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Stack spacing={2}>
			{stale && <StaleVersionAlert onReload={onReload} />}
			{error && <Alert severity="error">{error}</Alert>}
			{problems.length > 0 && (
				<Alert severity="info">
					<Stack component="ul" sx={{ m: 0, pl: 2 }}>
						{problems.map((p) => (
							<li key={p}>{p}</li>
						))}
					</Stack>
				</Alert>
			)}

			<Typography variant="subtitle1">Packs (prices are per student per year, excl. GST)</Typography>
			{packs.map((p) => (
				<Paper key={p.key} variant="outlined" sx={{ p: 2 }}>
					<Stack spacing={1.5}>
						<Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1.5 }}>
							<TextField
								size="small"
								label="Code"
								value={p.code}
								disabled={!p.isNew}
								onChange={(e) => updatePack(p.key, { code: e.target.value.toUpperCase() })}
								slotProps={{ htmlInput: { "aria-label": `Code for pack ${p.name || p.code || p.key}` } }}
								sx={{ width: 170 }}
							/>
							<TextField size="small" label="Name" value={p.name} onChange={(e) => updatePack(p.key, { name: e.target.value })} sx={{ width: 220 }} />
							<TextField
								size="small"
								label="Price (excl. GST)"
								type="number"
								value={p.price}
								onChange={(e) => updatePack(p.key, { price: e.target.value })}
								slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
								sx={{ width: 150 }}
							/>
							<TextField
								size="small"
								label="Sort order"
								type="number"
								value={p.sortOrder}
								onChange={(e) => updatePack(p.key, { sortOrder: e.target.value })}
								sx={{ width: 110 }}
							/>
							<FormControlLabel
								control={<Radio checked={p.core} onChange={() => setPacks((prev) => prev.map((x) => ({ ...x, core: x.key === p.key })))} />}
								label="Core pack"
							/>
							{p.isNew && (
								<IconButton aria-label="Remove pack" onClick={() => setPacks((prev) => prev.filter((x) => x.key !== p.key))}>
									<DeleteIcon />
								</IconButton>
							)}
						</Stack>
						<TextField size="small" label="Description" value={p.description} onChange={(e) => updatePack(p.key, { description: e.target.value })} fullWidth />
						<TextField
							select
							size="small"
							label="Modules in this pack"
							value={p.modules}
							onChange={(e) => setModules(p.key, typeof e.target.value === "string" ? e.target.value.split(",") : (e.target.value as string[]))}
							slotProps={{
								select: {
									multiple: true,
									renderValue: (selected) => (selected as string[]).map((c) => catalogue.find((m) => m.code === c)?.label ?? c).join(", "),
								},
							}}
							fullWidth
						>
							{catalogue.map((m) => (
								<MenuItem key={m.code} value={m.code}>
									<Checkbox checked={p.modules.includes(m.code)} size="small" />
									{m.label}
									{!assigned.has(m.code) ? " (not assigned)" : ""}
								</MenuItem>
							))}
						</TextField>
					</Stack>
				</Paper>
			))}
			<div>
				<Button startIcon={<AddIcon />} onClick={addPack} disabled={packs.length >= 10}>
					Add pack
				</Button>
			</div>

			<Typography variant="subtitle1">Minimum, setup fee and terms</Typography>
			<Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", rowGap: 1.5 }}>
				<TextField size="small" label="Minimum per school per year (excl. GST)" type="number" value={minimum} onChange={(e) => setMinimum(e.target.value)} sx={{ width: 280 }} />
				<TextField size="small" label="Setup fee (excl. GST)" type="number" value={setupFee} onChange={(e) => setSetupFee(e.target.value)} sx={{ width: 200 }} />
				<TextField select size="small" label="Terms per year" value={terms} onChange={(e) => setTerms(e.target.value)} sx={{ width: 150 }}>
					{TERMS.map((t) => (
						<MenuItem key={t} value={String(t)}>
							{t}
						</MenuItem>
					))}
				</TextField>
			</Stack>

			<Typography variant="subtitle1">Volume discounts (optional, up to 5)</Typography>
			{slabs.map((s) => (
				<Stack key={s.key} direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
					<TextField
						size="small"
						label="From students"
						type="number"
						value={s.minStudents}
						onChange={(e) => setSlabs((prev) => prev.map((x) => (x.key === s.key ? { ...x, minStudents: e.target.value } : x)))}
						sx={{ width: 150 }}
					/>
					<TextField
						size="small"
						label="Discount %"
						type="number"
						value={s.discountPercent}
						onChange={(e) => setSlabs((prev) => prev.map((x) => (x.key === s.key ? { ...x, discountPercent: e.target.value } : x)))}
						sx={{ width: 130 }}
					/>
					<IconButton aria-label="Remove slab" onClick={() => setSlabs((prev) => prev.filter((x) => x.key !== s.key))}>
						<DeleteIcon />
					</IconButton>
				</Stack>
			))}
			<div>
				<Button
					startIcon={<AddIcon />}
					disabled={slabs.length >= 5}
					onClick={() => {
						setSlabs((prev) => [...prev, { key: nextKey, minStudents: "", discountPercent: "" }]);
						setNextKey(nextKey + 1);
					}}
				>
					Add discount slab
				</Button>
			</div>

			<TextField label="Quote terms" value={quoteTerms} onChange={(e) => setQuoteTerms(e.target.value)} multiline minRows={3} fullWidth />
			<TextField label="What changed (optional)" value={changeNote} onChange={(e) => setChangeNote(e.target.value)} slotProps={{ htmlInput: { maxLength: 300 } }} fullWidth />

			<Stack direction="row" spacing={1}>
				<Button variant="contained" disabled={!canPublish} onClick={() => setConfirming(true)}>
					Publish
				</Button>
				<Button onClick={onCancel}>Cancel</Button>
			</Stack>

			<Dialog open={confirming} onClose={() => setConfirming(false)}>
				<DialogTitle>Publish price list?</DialogTitle>
				<DialogContent>
					<DialogContentText>Creates version {current.listVersion + 1}; existing subscriptions keep their prices.</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirming(false)}>Back</Button>
					<Button variant="contained" disabled={busy} onClick={() => void publish()}>
						Confirm and publish
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
