import { useCallback, useEffect, useState } from "react";
import EditIcon from "@mui/icons-material/Edit";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import { getCurrentPriceList, listPriceLists, type PriceListResponse } from "../api/priceList";
import { dateLabel, errorMessage } from "../finance/financeUtils";
import { PlatformPageTitle } from "../layout/PlatformPageTitle";
import { CostCheckPanel } from "./CostCheckPanel";
import { PriceCalculatorPanel } from "./PriceCalculatorPanel";
import { PriceListEditor } from "./PriceListEditor";
import { PriceListView } from "./PriceListView";

type TabKey = "calc" | "list" | "cost" | "history";

export function PricingPage() {
	const [tab, setTab] = useState<TabKey>("calc");
	const [current, setCurrent] = useState<PriceListResponse | null>(null);
	const [history, setHistory] = useState<PriceListResponse[]>([]);
	const [editing, setEditing] = useState(false);
	const [selected, setSelected] = useState<PriceListResponse | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			const [c, h] = await Promise.all([getCurrentPriceList(), listPriceLists()]);
			setCurrent(c);
			setHistory(h);
			setError(null);
		} catch (err) {
			setError(errorMessage(err, "Could not load the price list."));
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	return (
		<Stack spacing={2}>
			<PlatformPageTitle
				title="Pricing"
				subtitle="What schools pay: packs priced per student per year, a minimum per school and a setup fee. All prices are excl. GST."
				actions={
					tab === "list" && current && !editing ? (
						<Button variant="contained" startIcon={<EditIcon />} onClick={() => setEditing(true)}>
							Edit
						</Button>
					) : undefined
				}
			/>
			{error && <Alert severity="error">{error}</Alert>}
			<Tabs value={tab} onChange={(_, v: TabKey) => setTab(v)}>
				<Tab value="calc" label="Calculator" />
				<Tab value="list" label="Price list" />
				<Tab value="cost" label="Cost check" />
				<Tab value="history" label="History" />
			</Tabs>

			{tab === "calc" && <PriceCalculatorPanel list={current} />}

			{tab === "list" &&
				current &&
				(editing ? (
					<PriceListEditor
						current={current}
						onCancel={() => setEditing(false)}
						onReload={() => {
							setEditing(false);
							void load();
						}}
						onPublished={(saved) => {
							setEditing(false);
							setCurrent(saved);
							void load();
						}}
					/>
				) : (
					<PriceListView list={current} />
				))}

			{tab === "cost" && current && <CostCheckPanel list={current} />}

			{tab === "history" &&
				(selected ? (
					<Stack spacing={2}>
						<div>
							<Button onClick={() => setSelected(null)}>Back to all versions</Button>
						</div>
						<PriceListView list={selected} />
					</Stack>
				) : (
					<TableContainer component={Paper} variant="outlined">
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Version</TableCell>
									<TableCell>Published</TableCell>
									<TableCell>By</TableCell>
									<TableCell>What changed</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{history.map((h) => (
									<TableRow key={h.listVersion} hover sx={{ cursor: "pointer" }} onClick={() => setSelected(h)}>
										<TableCell>v{h.listVersion}</TableCell>
										<TableCell>{dateLabel(h.publishedAt.slice(0, 10))}</TableCell>
										<TableCell>{h.publishedByEmail ?? "—"}</TableCell>
										<TableCell>{h.changeNote ?? "—"}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				))}
		</Stack>
	);
}
