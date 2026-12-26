import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../api/certificates", () => ({
	CERTIFICATE_STATUS_LABELS: { REQUESTED: "Requested" },
	listCertificates: vi.fn(async () => []),
}));
vi.mock("./CertificatesTable", () => ({ CertificatesTable: () => <div>table</div> }));

import { CertificatesPage } from "./CertificatesPage";

describe("CertificatesPage back", () => {
	it("goes one level up to /students", async () => {
		render(
			<MemoryRouter initialEntries={["/students/certificates"]}>
				<Routes>
					<Route path="/students/certificates" element={<CertificatesPage />} />
					<Route path="/students" element={<div>STUDENTS PARENT</div>} />
				</Routes>
			</MemoryRouter>,
		);
		fireEvent.click(await screen.findByRole("button", { name: "Back to students" }));
		expect(await screen.findByText("STUDENTS PARENT")).toBeInTheDocument();
	});
});
