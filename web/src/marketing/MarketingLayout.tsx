import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { Seal, Wordmark } from "../branding/Wordmark";
import { colors } from "../theme";

const NAV_LINKS = [
	{ label: "Product", to: "/welcome#product" },
	{ label: "Pricing", to: "/welcome#pricing" },
	{ label: "Modules", to: "/welcome#modules" },
	{ label: "About us", to: "/about" },
	{ label: "Contact us", to: "/contact" },
	{ label: "Sign in", to: "/login" },
];

export function MarketingLayout({ children }: { children: ReactNode }) {
	return (
		<Box sx={{ bgcolor: colors.paper, color: colors.ink, minHeight: "100vh" }}>
			<Box component="header" sx={{ bgcolor: colors.paperRaised, borderBottom: `1px solid ${colors.rule}` }}>
				<Box sx={{ maxWidth: 1180, mx: "auto", px: { xs: 2.5, md: 4 }, py: 1.5, display: "flex", alignItems: "center", gap: 3 }}>
					<Wordmark size="small" />
					<Stack component="nav" direction="row" spacing={3} sx={{ ml: 2, flexGrow: 1, display: { xs: "none", sm: "flex" } }}>
						{NAV_LINKS.map((l) => (
							<Link key={l.label} component={RouterLink} to={l.to} underline="none" color={colors.inkSoft} sx={{ fontSize: "0.88rem" }}>
								{l.label}
							</Link>
						))}
					</Stack>
					<Box sx={{ flexGrow: { xs: 1, sm: 0 } }} />
					<Button component={RouterLink} to="/contact" variant="contained">
						Book a walkthrough
					</Button>
				</Box>
			</Box>

			{children}

			<Box component="footer" sx={{ borderTop: `1px solid ${colors.rule}`, py: 3 }}>
				<Box
					sx={{
						maxWidth: 1180,
						mx: "auto",
						px: { xs: 2.5, md: 4 },
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
						flexWrap: "wrap",
						gap: 1,
					}}
				>
					<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
						<Seal size={20} />
						<Typography variant="body2" color="text.secondary">
							Operion — school administration software
						</Typography>
					</Stack>
					<Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
						<Link component={RouterLink} to="/about" underline="hover" variant="body2" color={colors.inkSoft}>
							About us
						</Link>
						<Link component={RouterLink} to="/contact" underline="hover" variant="body2" color={colors.inkSoft}>
							Contact us
						</Link>
						<Link component={RouterLink} to="/login" underline="hover" variant="body2" color={colors.inkSoft}>
							Sign in to your school's portal →
						</Link>
					</Stack>
				</Box>
			</Box>
		</Box>
	);
}
