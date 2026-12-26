import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { SHOW_EMPTY_OPTION } from "./showEmptyOption";

function CampusSelect({ withFix }: { withFix: boolean }) {
	return (
		<TextField select label="Campus" value="" onChange={() => {}} slotProps={withFix ? SHOW_EMPTY_OPTION : undefined}>
			<MenuItem value="">All campuses</MenuItem>
			<MenuItem value={1}>North</MenuItem>
		</TextField>
	);
}

describe("SHOW_EMPTY_OPTION", () => {
	it("shows the empty-value option as the selected choice", () => {
		render(<CampusSelect withFix />);
		expect(screen.getByRole("combobox")).toHaveTextContent("All campuses");
	});

	it("without it MUI leaves the box blank (the bug this fixes)", () => {
		render(<CampusSelect withFix={false} />);
		expect(screen.getByRole("combobox")).not.toHaveTextContent("All campuses");
	});
});
