import { useState, type SyntheticEvent } from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import { BooksPanel } from "./BooksPanel";
import { BorrowPanel } from "./BorrowPanel";
import { LibrarySettingsPanel } from "./LibrarySettingsPanel";
import { OverduePanel } from "./OverduePanel";

type LibraryTab = "books" | "borrow" | "overdue" | "settings";

export function LibraryPage() {
	const [tab, setTab] = useState<LibraryTab>("books");

	function handleChange(_event: SyntheticEvent, value: LibraryTab) {
		setTab(value);
	}

	return (
		<Stack spacing={2}>
			<Box sx={{ borderBottom: 1, borderColor: "divider" }}>
				<Tabs value={tab} onChange={handleChange}>
					<Tab label="Books" value="books" />
					<Tab label="Borrow / return" value="borrow" />
					<Tab label="Overdue" value="overdue" />
					<Tab label="Settings" value="settings" />
				</Tabs>
			</Box>

			{tab === "books" && <BooksPanel />}
			{tab === "borrow" && <BorrowPanel />}
			{tab === "overdue" && <OverduePanel />}
			{tab === "settings" && <LibrarySettingsPanel />}
		</Stack>
	);
}
