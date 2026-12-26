import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResetPasswordButton } from "./ResetPasswordButton";
import * as usersApi from "../../api/users";

vi.mock("../../api/users", () => ({ resetUserPassword: vi.fn() }));

describe("ResetPasswordButton", () => {
	afterEach(() => vi.clearAllMocks());

	it("shows the temporary password once, with the must-change notice", async () => {
		vi.mocked(usersApi.resetUserPassword).mockResolvedValue({ method: "TEMPORARY_PASSWORD", temporaryPassword: "Tmp-Pass-1234!x" });
		render(<ResetPasswordButton userId={7} email="t@x.test" />);

		fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
		fireEvent.click((await screen.findAllByRole("button", { name: "Reset password" })).at(-1)!);

		expect(await screen.findByTestId("temporary-password")).toHaveTextContent("Tmp-Pass-1234!x");
		expect(screen.getByText(/shown only once/)).toBeInTheDocument();
		expect(screen.getByText(/must change it at next sign-in/)).toBeInTheDocument();
		expect(usersApi.resetUserPassword).toHaveBeenCalledWith(7);

		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		await waitFor(() => expect(screen.queryByTestId("temporary-password")).not.toBeInTheDocument());
	});

	it("says the link was sent on the email path", async () => {
		vi.mocked(usersApi.resetUserPassword).mockResolvedValue({ method: "EMAIL_LINK" });
		render(<ResetPasswordButton userId={7} email="t@x.test" />);

		fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
		fireEvent.click(screen.getAllByRole("button", { name: "Reset password" }).at(-1)!);

		expect(await screen.findByText("Reset link sent to t@x.test")).toBeInTheDocument();
		expect(screen.queryByTestId("temporary-password")).not.toBeInTheDocument();
	});

	it("tells the admin to copy manually when the clipboard write fails", async () => {
		vi.mocked(usersApi.resetUserPassword).mockResolvedValue({ method: "TEMPORARY_PASSWORD", temporaryPassword: "Tmp-Pass-1234!x" });
		Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
		render(<ResetPasswordButton userId={7} email="t@x.test" />);

		fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
		fireEvent.click((await screen.findAllByRole("button", { name: "Reset password" })).at(-1)!);
		await screen.findByTestId("temporary-password");
		fireEvent.click(screen.getByRole("button", { name: "Copy" }));

		expect(await screen.findByText(/Couldn't copy — select the password and copy it manually/)).toBeInTheDocument();
		const field = screen.getByLabelText("Temporary password (select to copy)") as HTMLInputElement;
		expect(field.value).toBe("Tmp-Pass-1234!x");
		expect(field).toHaveAttribute("readonly");
	});
});
