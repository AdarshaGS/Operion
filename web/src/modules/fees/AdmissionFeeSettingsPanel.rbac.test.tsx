import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/admission", () => ({
	getAdmissionSettings: vi.fn(),
	updateAdmissionSettings: vi.fn(),
}));

import { ApiError } from "../../api/client";
import { getAdmissionSettings, updateAdmissionSettings } from "../../api/admission";
import { AdmissionFeeSettingsPanel } from "./AdmissionFeeSettingsPanel";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(getAdmissionSettings).mockResolvedValue({ feeClearanceMode: "TRACK", assessmentRequired: false });
});
afterEach(() => vi.restoreAllMocks());

describe("AdmissionFeeSettingsPanel RBAC", () => {
	it("shows a read-only view, then Edit opens a dialog whose Save sends the changes", async () => {
		grant("ORGANISATION_MANAGE");
		vi.mocked(updateAdmissionSettings).mockResolvedValue({ feeClearanceMode: "BLOCK", assessmentRequired: true });
		render(<AdmissionFeeSettingsPanel />);

		expect(await screen.findByText("Fee clearance mode: Track")).toBeInTheDocument();
		expect(screen.getByText("Entrance assessment required: No")).toBeInTheDocument();
		expect(screen.queryByRole("radio")).not.toBeInTheDocument();
		expect(screen.queryByText("TRACK")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Edit" }));
		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByRole("radio", { name: "Track" })).toBeChecked();
		fireEvent.click(within(dialog).getByRole("radio", { name: "Block" }));
		fireEvent.click(within(dialog).getByRole("switch", { name: "Entrance assessment required before offer" }));
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

		await waitFor(() => expect(updateAdmissionSettings).toHaveBeenCalledWith({ feeClearanceMode: "BLOCK", assessmentRequired: true }));
		expect(await screen.findByText("Saved.")).toBeInTheDocument();
		expect(await screen.findByText("Fee clearance mode: Block")).toBeInTheDocument();
		expect(screen.getByText("Entrance assessment required: Yes")).toBeInTheDocument();
	});

	it("shows the current values but no Edit button without ORGANISATION_MANAGE", async () => {
		grant("FEE_VIEW");
		vi.mocked(getAdmissionSettings).mockResolvedValue({ feeClearanceMode: "TRACK", assessmentRequired: true });
		render(<AdmissionFeeSettingsPanel />);

		expect(await screen.findByText("Fee clearance mode: Track")).toBeInTheDocument();
		expect(screen.getByText("Entrance assessment required: Yes")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
	});

	it("explains the Block mode and that attendance is never blocked", async () => {
		grant("ORGANISATION_MANAGE");
		vi.mocked(getAdmissionSettings).mockResolvedValue({ feeClearanceMode: "BLOCK", assessmentRequired: false });
		render(<AdmissionFeeSettingsPanel />);

		expect(await screen.findByText(/Coming next: will additionally block marks and academic records/)).toBeInTheDocument();
		expect(screen.getByText(/Attendance is never blocked/)).toBeInTheDocument();
	});

	it("keeps the dialog open with the error when saving fails", async () => {
		grant("ORGANISATION_MANAGE");
		vi.mocked(updateAdmissionSettings).mockRejectedValue(new ApiError(500, "Could not save"));
		render(<AdmissionFeeSettingsPanel />);

		fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.click(within(dialog).getByRole("radio", { name: "Off" }));
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

		expect(await within(dialog).findByText("Could not save")).toBeInTheDocument();
		expect(within(dialog).getByRole("radio", { name: "Off" })).toBeChecked();
	});
});
