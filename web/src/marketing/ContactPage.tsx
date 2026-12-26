import { useSearchParams } from "react-router-dom";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { colors } from "../theme";
import { MarketingLayout } from "./MarketingLayout";
import { WalkthroughForm } from "./WalkthroughForm";

function parseStudents(raw: string | null): number | undefined {
	if (raw === null || !/^\d+$/.test(raw)) return undefined;
	const n = Number(raw);
	return n >= 1 && n <= 100000 ? n : undefined;
}

const PACK_CODE = /^[A-Z0-9_]+$/;
const MAX_PACKS = 10;

/** Whitelist: only well-formed codes survive, deduplicated, at most MAX_PACKS. Never rendered as HTML. */
function parsePacks(raw: string | null): string[] {
	if (!raw) return [];
	const out: string[] = [];
	for (const part of raw.split(",")) {
		if (PACK_CODE.test(part) && !out.includes(part)) out.push(part);
		if (out.length === MAX_PACKS) break;
	}
	return out;
}

export function ContactPage() {
	const [params] = useSearchParams();
	const students = parseStudents(params.get("students"));
	const packs = parsePacks(params.get("packs"));

	return (
		<MarketingLayout>
			<Box sx={{ maxWidth: 720, mx: "auto", px: { xs: 2.5, md: 4 }, py: { xs: 5, md: 7 } }}>
				<Typography variant="h3" component="h1" sx={{ fontSize: { xs: "1.9rem", md: "2.4rem" }, mb: 1 }}>
					Contact us
				</Typography>
				<Typography sx={{ color: colors.inkSoft, mb: 3 }}>Leave your number and our team will call you to set up a walkthrough.</Typography>
				<Box sx={{ bgcolor: colors.paperRaised, border: `1px solid ${colors.rule}`, borderRadius: 2, p: { xs: 3, md: 4 } }}>
					<WalkthroughForm defaultStudents={students} packs={packs} />
				</Box>
			</Box>
		</MarketingLayout>
	);
}
