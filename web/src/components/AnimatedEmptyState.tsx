import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

/**
 * Centred message for a list that loaded with nothing in it: the icon pops in, then the text fades up. Still when the
 * device asks for reduced motion. Its parent must be a flex column for it to fill the remaining height.
 */
export function AnimatedEmptyState({ icon, message }: { icon: ReactNode; message: string }) {
	return (
		<Box
			role="status"
			sx={{
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap: 1.5,
				flexGrow: 1,
				minHeight: 240,
				textAlign: "center",
				"@keyframes emptyPop": { "0%": { transform: "scale(0.6)", opacity: 0 }, "70%": { transform: "scale(1.08)", opacity: 1 }, "100%": { transform: "scale(1)", opacity: 1 } },
				"@keyframes emptyRise": { from: { transform: "translateY(6px)", opacity: 0 }, to: { transform: "none", opacity: 1 } },
				"& > svg": { fontSize: 56, animation: "emptyPop 420ms ease-out both" },
				"& > p": { animation: "emptyRise 300ms ease-out 200ms both" },
				"@media (prefers-reduced-motion: reduce)": { "& > svg, & > p": { animation: "none" } },
			}}
		>
			{icon}
			<Typography variant="body1" component="p" sx={{ fontWeight: 600 }}>
				{message}
			</Typography>
		</Box>
	);
}
