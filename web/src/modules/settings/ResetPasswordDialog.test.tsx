import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResetPasswordDialog } from "./ResetPasswordDialog";
import * as usersApi from "../../api/users";

vi.mock("../../api/users", () => ({ resetUserPassword: vi.fn() }));

function renderDialog() {
	const onClose = vi.fn();
	const onNotice = vi.fn();
	const onError = vi.fn();
	render(<ResetPasswordDialog open onClose={onClose} userId={7} email="t@x.test" onNotice={onNotice} onError={onError} />);
	return { onClose, onNotice, onError };
}

describe("ResetPasswordDialog", () => {
	afterEach(() => vi.clearAllMocks());

	it("shows the temporary password once, with the must-change notice", async () => {
		vi.mocked(usersApi.resetUserPassword).mockResolvedValue({ method: "TEMPORARY_PASSWORD", temporaryPassword: "Tmp-Pass-1234!x" });
		const { onClose } = renderDialog();

		fireEvent.click(await screen.findByRole("button", { name: "Reset password" }));

		expect(await screen.findByTestId("temporary-password")).toHaveTextContent("Tmp-Pass-1234!x");
		expect(screen.getByText(/shown only once/)).toBeInTheDocument();
		expect(screen.getByText(/must change it at next sign-in/)).toBeInTheDocument();
		expect(usersApi.resetUserPassword).toHaveBeenCalledWith(7);
		expect(onClose).toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		await waitFor(() => expect(screen.queryByTestId("temporary-password")).not.toBeInTheDocument());
	});

	it("reports that the link was sent on the email path", async () => {
		vi.mocked(usersApi.resetUserPassword).mockResolvedValue({ method: "EMAIL_LINK" });
		const { onNotice } = renderDialog();

		fireEvent.click(await screen.findByRole("button", { name: "Reset password" }));

		await waitFor(() => expect(onNotice).toHaveBeenCalledWith("Reset link sent to t@x.test"));
		expect(screen.queryByTestId("temporary-password")).not.toBeInTheDocument();
	});

	it("passes a failure to the page", async () => {
		vi.mocked(usersApi.resetUserPassword).mockRejectedValue(new Error("boom"));
		const { onError } = renderDialog();

		fireEvent.click(await screen.findByRole("button", { name: "Reset password" }));

		await waitFor(() => expect(onError).toHaveBeenCalledWith("Failed to reset the password"));
	});

	it("tells the admin to copy manually when the clipboard write fails", async () => {
		vi.mocked(usersApi.resetUserPassword).mockResolvedValue({ method: "TEMPORARY_PASSWORD", temporaryPassword: "Tmp-Pass-1234!x" });
		Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
		renderDialog();

		fireEvent.click(await screen.findByRole("button", { name: "Reset password" }));
		await screen.findByTestId("temporary-password");
		fireEvent.click(screen.getByRole("button", { name: "Copy" }));

		expect(await screen.findByText(/Couldn't copy — select the password and copy it manually/)).toBeInTheDocument();
		const field = screen.getByLabelText("Temporary password (select to copy)") as HTMLInputElement;
		expect(field.value).toBe("Tmp-Pass-1234!x");
		expect(field).toHaveAttribute("readonly");
	});
});
