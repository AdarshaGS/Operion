import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { WalkthroughForm } from "./WalkthroughForm";
import * as walkthroughApi from "./walkthroughApi";

function fill(mobile: string) {
	fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Asha Rao" } });
	fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: mobile } });
	fireEvent.change(screen.getByLabelText(/school name/i), { target: { value: "Green Valley School" } });
	fireEvent.click(screen.getByRole("button", { name: /request a walkthrough/i }));
}

describe("WalkthroughForm", () => {
	afterEach(() => vi.restoreAllMocks());

	it("blocks a bad mobile number and does not call the API", async () => {
		const submit = vi.spyOn(walkthroughApi, "submitWalkthroughRequest").mockResolvedValue(undefined);
		render(<WalkthroughForm />);
		fill("12345");
		expect(await screen.findByText(/valid mobile number/i)).toBeInTheDocument();
		expect(submit).not.toHaveBeenCalled();
	});

	it("shows the thank-you message on success and sends the honeypot empty", async () => {
		const submit = vi.spyOn(walkthroughApi, "submitWalkthroughRequest").mockResolvedValue(undefined);
		render(<WalkthroughForm defaultStudents={800} />);
		fill("+91 98765 43210");
		expect(await screen.findByText(/thank you/i)).toBeInTheDocument();
		expect(submit).toHaveBeenCalledWith({
			name: "Asha Rao",
			mobile: "+91 98765 43210",
			schoolName: "Green Valley School",
			studentCount: 800,
			website: "",
		});
	});

	it("shows a rate-limit message on 429 and keeps the form", async () => {
		vi.spyOn(walkthroughApi, "submitWalkthroughRequest").mockRejectedValue(new ApiError(429, "slow down"));
		render(<WalkthroughForm />);
		fill("9876543210");
		await waitFor(() => expect(screen.getByText(/too many requests/i)).toBeInTheDocument());
		expect(screen.getByLabelText(/your name/i)).toBeInTheDocument();
	});

	it("shows the packs as chips and sends them", async () => {
		const submit = vi.spyOn(walkthroughApi, "submitWalkthroughRequest").mockResolvedValue(undefined);
		render(<WalkthroughForm defaultStudents={800} packs={["CORE", "ACADEMICS_PLUS"]} />);
		expect(screen.getByText("Academics plus")).toBeInTheDocument();
		fill("9876543210");
		expect(await screen.findByText(/thank you/i)).toBeInTheDocument();
		expect(submit).toHaveBeenCalledWith(expect.objectContaining({ packs: ["CORE", "ACADEMICS_PLUS"] }));
	});
});
