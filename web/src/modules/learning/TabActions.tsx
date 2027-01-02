import { type ReactNode, useContext } from "react";
import Stack from "@mui/material/Stack";
import { createPortal } from "react-dom";
import { TabActionsSlot } from "./tabActionsSlot";

/** Puts a panel's filters and buttons at the right end of the tab row. A panel shown on its own keeps them above its content. */
export function TabActions({ children }: { children: ReactNode }) {
	const slot = useContext(TabActionsSlot);
	const row = (
		<Stack className="no-print" direction="row" useFlexGap spacing={1} sx={{ alignItems: "center", flexWrap: { xs: "wrap", lg: "nowrap" }, py: 1 }}>
			{children}
		</Stack>
	);
	if (slot === undefined) return row;
	return slot && createPortal(row, slot);
}
