import { Link as RouterLink } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { colors, fontDisplay } from "../theme";
import { MarketingLayout } from "./MarketingLayout";
import { MODULE_COUNT, MODULE_GROUPS } from "./marketingContent";

const SECTIONS = [
	{
		title: "What Operion is",
		body: "Operion is school administration software for Indian schools. It replaces the attendance register, the fee ledger and the report-card spreadsheets your office already runs on, and keeps them in one place.",
	},
	{
		title: "Who it is for",
		body: "School offices and principals run the school in it. Teachers sign in to the teacher portal for their classes and daily work, and parents sign in to the parent portal to see their child's information and announcements.",
	},
	{
		title: "How it works",
		body: "Operion runs in the browser on any device, so there is nothing to install. Each school organisation has one login, and the software is built for multiple campuses and multiple academic years. Every record has a paper trail, and corrections are tracked.",
	},
	{
		title: "How it is priced",
		body: "Per student, per year. Every school gets the Core pack, and you add only the packs you need. There are no per-admin seat fees. See the pricing card on the home page for the current rates.",
	},
];

export function AboutPage() {
	return (
		<MarketingLayout>
			<Box sx={{ maxWidth: 900, mx: "auto", px: { xs: 2.5, md: 4 }, py: { xs: 5, md: 7 } }}>
				<Typography variant="h3" component="h1" sx={{ fontSize: { xs: "1.9rem", md: "2.4rem" }, mb: 3 }}>
					About us
				</Typography>
				<Stack spacing={3}>
					{SECTIONS.map((s) => (
						<Box key={s.title}>
							<Typography variant="h6" sx={{ mb: 0.5 }}>
								{s.title}
							</Typography>
							<Typography sx={{ color: colors.inkSoft, maxWidth: "65ch" }}>{s.body}</Typography>
						</Box>
					))}
					<Box>
						<Typography variant="h6" sx={{ mb: 0.5 }}>
							What is in it
						</Typography>
						<Typography sx={{ color: colors.inkSoft, mb: 1.5 }}>
							{MODULE_COUNT} modules in {MODULE_GROUPS.length} groups:
						</Typography>
						<Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5 }}>
							{MODULE_GROUPS.map((g) => (
								<Box key={g.group} sx={{ border: `1px solid ${colors.rule}`, bgcolor: colors.paperRaised, borderRadius: 1.5, px: 1.75, py: 1 }}>
									<Typography sx={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: "0.92rem" }}>{g.group}</Typography>
									<Typography variant="body2" color="text.secondary">
										{g.modules.length} {g.modules.length === 1 ? "module" : "modules"}
									</Typography>
								</Box>
							))}
						</Stack>
					</Box>
				</Stack>
				<Box sx={{ mt: 5 }}>
					<Button component={RouterLink} to="/contact" variant="contained" size="large">
						Book a walkthrough
					</Button>
				</Box>
			</Box>
		</MarketingLayout>
	);
}
