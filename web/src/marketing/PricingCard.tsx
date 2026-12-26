import { useEffect, useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { MAX_STUDENTS, MIN_STUDENTS, quote, type Quote } from "../pricing/priceQuote";
import { colors, fontDisplay } from "../theme";
import { ALWAYS_INCLUDED } from "./marketingContent";
import { getPublicPriceList, type MarketingPriceList } from "./priceListApi";

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

type State = { status: "loading" } | { status: "ready"; list: MarketingPriceList } | { status: "unavailable" };

function Fallback() {
	return (
		<Box>
			<Typography variant="h6" sx={{ mb: 0.5 }}>
				Contact us for pricing
			</Typography>
			<Typography sx={{ color: colors.inkSoft, fontSize: "0.92rem", mb: 2 }}>Pricing on request. Tell us about your school and we will send a quote.</Typography>
			<Button component={RouterLink} to="/contact" variant="outlined">
				Get a quote
			</Button>
		</Box>
	);
}

export function PricingCard() {
	const [state, setState] = useState<State>({ status: "loading" });
	const [studentsText, setStudentsText] = useState("800");
	const [selected, setSelected] = useState<string[]>([]);

	useEffect(() => {
		let cancelled = false;
		getPublicPriceList()
			.then((list) => {
				if (!cancelled) setState(list ? { status: "ready", list } : { status: "unavailable" });
			})
			.catch(() => {
				if (!cancelled) setState({ status: "unavailable" });
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const list = state.status === "ready" ? state.list : null;
	const students = /^\d+$/.test(studentsText.trim()) ? Number(studentsText.trim()) : NaN;
	const studentsValid = Number.isInteger(students) && students >= MIN_STUDENTS && students <= MAX_STUDENTS;

	const coreCode = list?.packs.find((p) => p.core)?.code;
	const packCodes = useMemo(() => (coreCode ? [coreCode, ...selected] : selected), [coreCode, selected]);

	const result: Quote | null = useMemo(() => {
		if (!list || !studentsValid) return null;
		try {
			return quote(list, packCodes, students);
		} catch {
			return null;
		}
	}, [list, packCodes, students, studentsValid]);

	function toggle(code: string) {
		setSelected((cur) => (cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code]));
	}

	const packs = list ? [...list.packs].sort((a, b) => a.sortOrder - b.sortOrder) : [];
	const quoteHref = `/contact?students=${studentsValid ? students : ""}&packs=${packCodes.join(",")}`;

	return (
		<Box
			sx={{
				bgcolor: colors.paperRaised,
				border: `1px solid ${colors.rule}`,
				borderRadius: 2,
				p: { xs: 3, md: 4 },
				boxShadow: "0 1px 2px rgba(22,35,58,0.09)",
			}}
		>
			{state.status === "loading" && <Typography sx={{ color: colors.inkSoft }}>Loading pricing…</Typography>}
			{state.status === "unavailable" && <Fallback />}
			{list && (
				<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.3fr 1fr" }, gap: 4 }}>
					<Box>
						<Typography variant="h6" sx={{ mb: 0.5 }}>
							Pay per student, only for the packs you use
						</Typography>
						<Typography sx={{ color: colors.inkSoft, fontSize: "0.92rem", mb: 2 }}>
							Per student, per year. Everything runs in the browser, with no app to install and no notifications to manage.
						</Typography>
						<TextField
							label="Number of students"
							value={studentsText}
							onChange={(e) => setStudentsText(e.target.value)}
							error={!studentsValid}
							helperText={studentsValid ? " " : `Enter a whole number from ${MIN_STUDENTS} to ${MAX_STUDENTS.toLocaleString("en-IN")}.`}
							slotProps={{ htmlInput: { inputMode: "numeric" } }}
							size="small"
							sx={{ mb: 1, maxWidth: 260 }}
						/>
						<Stack spacing={1.25}>
							{packs.map((pack) => (
								<Box key={pack.code} sx={{ borderTop: `1px solid ${colors.rule}`, pt: 1 }}>
									<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
										<FormControlLabel
											control={
												<Checkbox
													checked={pack.core || selected.includes(pack.code)}
													disabled={pack.core}
													onChange={() => toggle(pack.code)}
												/>
											}
											label={pack.core ? `${pack.name} (always included)` : pack.name}
										/>
										<Typography variant="body2" sx={{ color: colors.inkSoft, whiteSpace: "nowrap" }}>
											{inr(pack.pricePerStudentPerYear)}/student/year
										</Typography>
									</Box>
									{pack.modules.length > 0 && (
										<Typography variant="body2" sx={{ color: colors.inkSoft, ml: 4 }}>
											{pack.modules.map((m) => m.label).join(", ")}
										</Typography>
									)}
								</Box>
							))}
						</Stack>
						<Typography variant="body2" sx={{ color: colors.inkSoft, mt: 2 }}>
							Always included: {ALWAYS_INCLUDED.join(", ")}.
						</Typography>
					</Box>
					<Box>
						<Typography sx={{ fontFamily: fontDisplay, fontSize: "0.78rem", textTransform: "uppercase", letterSpacing: "0.06em", color: colors.inkSoft, mb: 1 }}>
							Your yearly total
						</Typography>
						{result ? (
							<>
								<Typography data-testid="yearly-total" sx={{ fontFamily: fontDisplay, fontSize: "1.8rem", fontWeight: 700 }}>
									{inr(result.yearlyValue)}
								</Typography>
								<Typography variant="body2" color="text.secondary">
									per year, + GST ({list.gstRatePercent}%)
								</Typography>
								{result.discountPercent > 0 && (
									<Typography variant="body2" sx={{ mt: 1 }}>
										Volume discount: {result.discountPercent}% off ({inr(result.ratePerStudent)}/student/year)
									</Typography>
								)}
								{result.minimumTopUp > 0 && (
									<Typography variant="body2" sx={{ mt: 1 }}>
										Minimum {inr(list.minimumAnnualAmount)}/yr applies
									</Typography>
								)}
								{result.setupFee > 0 && (
									<Typography variant="body2" sx={{ mt: 1 }}>
										One-time setup fee: {inr(result.setupFee)} (separate, + GST)
									</Typography>
								)}
							</>
						) : (
							<Typography sx={{ color: colors.inkSoft }}>Enter a valid student count to see your total.</Typography>
						)}
						<Button component={RouterLink} to={quoteHref} variant="contained" sx={{ mt: 2 }}>
							Get a quote for this plan
						</Button>
						{list.quoteTerms && (
							<Typography variant="caption" component="p" sx={{ color: colors.inkSoft, mt: 2 }}>
								{list.quoteTerms}
							</Typography>
						)}
					</Box>
				</Box>
			)}
		</Box>
	);
}
