import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

vi.mock("../api/jobApplications", () => ({
	listPublicSubjects: vi.fn().mockResolvedValue([]),
	submitJobApplication: vi.fn().mockResolvedValue({}),
}));

import { submitJobApplication } from "../api/jobApplications";
import { JobApplicationPage } from "./JobApplicationPage";

it("asks for a mobile number, checks its shape and sends it", async () => {
	render(
		<MemoryRouter initialEntries={["/careers?org=govt-high-school"]}>
			<JobApplicationPage />
		</MemoryRouter>,
	);
	const mobile = screen.getByLabelText<HTMLInputElement>(/Mobile number/);
	expect(mobile.validity.valueMissing).toBe(true);
	fireEvent.change(mobile, { target: { value: "not a number" } });
	expect(mobile.validity.patternMismatch).toBe(true);
	fireEvent.change(mobile, { target: { value: "+91 98765 43210" } });
	expect(mobile.validity.valid).toBe(true);

	fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: "Asha Rao" } });
	fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "asha@example.com" } });
	fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
	await waitFor(() => expect(submitJobApplication).toHaveBeenCalledWith(expect.objectContaining({ phone: "+91 98765 43210" })));
});
