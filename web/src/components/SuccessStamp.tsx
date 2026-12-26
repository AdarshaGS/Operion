import { useEffect } from "react";
import Box from "@mui/material/Box";
import { keyframes } from "@mui/material/styles";
import { fontDisplay } from "../theme";

/** Total time the confirmation stays on screen before `onDone` fires. */
const DURATION_MS = 3000;
/** Final 300 ms fade, expressed as the keyframe percentage where it starts. */
const FADE_START = `${((DURATION_MS - 300) / DURATION_MS) * 100}%`;

// Whole card: quick fade in, hold, fade out at the end.
const cardLife = keyframes`
	0%            { opacity: 0; }
	8%            { opacity: 1; }
	${FADE_START} { opacity: 1; }
	100%          { opacity: 0; }
`;

// Circle pops in with a small overshoot.
const circlePop = keyframes`
	0%   { transform: scale(0.4); opacity: 0; }
	70%  { transform: scale(1.08); opacity: 1; }
	100% { transform: scale(1); opacity: 1; }
`;

// Tick draws itself from left to right.
const tickDraw = keyframes`
	from { stroke-dashoffset: 48; }
	to   { stroke-dashoffset: 0; }
`;

const textRise = keyframes`
	from { opacity: 0; transform: translateY(6px); }
	to   { opacity: 1; transform: translateY(0); }
`;

const REDUCED_MOTION = "@media (prefers-reduced-motion: reduce)";

interface SuccessStampProps {
	/** Text shown under the tick, e.g. "Organisation created". */
	title: string;
	/** Called once the confirmation has finished, so the caller can unmount it. */
	onDone: () => void;
}

/**
 * Brief, non-blocking success confirmation for rare events: a green tick in the centre
 * of the screen with a line of text below, shown for 3 seconds. Pointer-events are off,
 * so the page stays usable. Reduced motion shows the tick without drawing or popping.
 */
export function SuccessStamp({ title, onDone }: SuccessStampProps) {
	useEffect(() => {
		const timer = window.setTimeout(onDone, DURATION_MS);
		return () => window.clearTimeout(timer);
	}, [onDone]);

	return (
		<Box
			role="status"
			aria-live="polite"
			sx={{
				position: "fixed",
				top: "50%",
				left: "50%",
				transform: "translate(-50%, -50%)",
				zIndex: (theme) => theme.zIndex.modal + 1,
				pointerEvents: "none",
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				gap: 1.5,
				px: 5,
				py: 3.5,
				borderRadius: 3,
				bgcolor: "background.paper",
				boxShadow: 8,
				opacity: 0,
				animation: `${cardLife} ${DURATION_MS}ms linear forwards`,
			}}
		>
			<Box
				component="svg"
				viewBox="0 0 52 52"
				aria-hidden
				sx={{
					width: 88,
					height: 88,
					color: "success.main",
					animation: `${circlePop} 350ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both`,
					[REDUCED_MOTION]: { animation: "none" },
				}}
			>
				<circle cx="26" cy="26" r="24" fill="currentColor" opacity="0.14" />
				<circle cx="26" cy="26" r="24" fill="none" stroke="currentColor" strokeWidth="2.5" />
				<Box
					component="path"
					d="M15 27 l7.5 7.5 L37 19"
					fill="none"
					stroke="currentColor"
					strokeWidth="4.5"
					strokeLinecap="round"
					strokeLinejoin="round"
					sx={{
						strokeDasharray: 48,
						strokeDashoffset: 48,
						animation: `${tickDraw} 400ms ease-out 250ms forwards`,
						[REDUCED_MOTION]: { animation: "none", strokeDashoffset: 0 },
					}}
				/>
			</Box>
			<Box
				component="span"
				sx={{
					fontFamily: fontDisplay,
					fontWeight: 700,
					fontSize: "1.15rem",
					color: "text.primary",
					animation: `${textRise} 300ms ease-out 400ms both`,
					[REDUCED_MOTION]: { animation: "none" },
				}}
			>
				{title}
			</Box>
		</Box>
	);
}
