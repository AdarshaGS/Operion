import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/permissions", () => ({ listPermissions: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/schoolTemplate", () => ({
	applySchoolTemplate: vi.fn(),
	getSchoolTemplatePreview: vi.fn().mockRejectedValue(new Error("not needed")),
	getStarterPackNeeds: vi.fn().mockRejectedValue(new Error("not needed")),
}));
vi.mock("../../api/schoolTemplateItems", () => ({
	createSchoolTemplateItem: vi.fn(),
	deleteSchoolTemplateItem: vi.fn(),
	setSchoolTemplateCategoryIncluded: vi.fn(),
	setSchoolTemplateItemIncluded: vi.fn(),
	updateSchoolTemplateItem: vi.fn(),
	listSchoolTemplateItems: vi.fn((category: string) =>
		Promise.resolve(
			category === "HOLIDAY"
				? [{ id: 1, category: "HOLIDAY", name: "Republic Day", code: "01-26", included: true, permissionCodes: [] }]
				: [],
		),
	),
}));

import { getSchoolTemplatePreview, type SchoolTemplatePreviewResponse } from "../../api/schoolTemplate";
import { SchoolTemplatePanel } from "./SchoolTemplatePanel";

function previewWith(overrides: Partial<SchoolTemplatePreviewResponse>): SchoolTemplatePreviewResponse {
	return {
		grades: [{ name: "Grade 1", alreadyExists: true }],
		departments: [], designations: [], roles: [], feeCategories: [], itemCategories: [], items: [], assetTypes: [],
		leaveTypes: [], classes: [], sections: [], subjects: [], certificateTypes: [], holidays: [],
		gradingScaleExists: true,
		...overrides,
	};
}

beforeEach(() => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: () => true,
		isModuleEnabled: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
});

describe("SchoolTemplatePanel", () => {
	it("keeps the explanation behind an info icon and drops the per-section caption", async () => {
		render(
			<MemoryRouter>
				<SchoolTemplatePanel />
			</MemoryRouter>,
		);
		expect(await screen.findByRole("button", { name: "About the school setup template" })).toBeInTheDocument();
		expect(screen.queryByText(/Your own editable catalogue/)).not.toBeInTheDocument();
		expect(screen.queryByText(/Tick what your school needs/)).not.toBeInTheDocument();
	});

	it("lists template holidays with a readable date", async () => {
		render(
			<MemoryRouter>
				<SchoolTemplatePanel />
			</MemoryRouter>,
		);
		fireEvent.click(await screen.findByText("Holidays"));
		expect(await screen.findByText("Republic Day")).toBeInTheDocument();
		expect(screen.getByText("26 Jan")).toBeInTheDocument();
	});

	it("disables Apply and explains why on hover once everything exists", async () => {
		vi.mocked(getSchoolTemplatePreview).mockResolvedValueOnce(previewWith({}));
		render(
			<MemoryRouter>
				<SchoolTemplatePanel />
			</MemoryRouter>,
		);
		const button = await screen.findByRole("button", { name: /Apply school template/ });
		await waitFor(() => expect(button).toBeDisabled());
		expect(screen.queryByText(/grading scale already exists/)).not.toBeInTheDocument();
		fireEvent.mouseOver(button.parentElement!);
		expect(await screen.findByRole("tooltip")).toHaveTextContent("Already applied");
	});

	it("keeps Apply enabled while a ticked row is still missing", async () => {
		vi.mocked(getSchoolTemplatePreview).mockResolvedValueOnce(previewWith({ subjects: [{ name: "Music", alreadyExists: false }] }));
		render(
			<MemoryRouter>
				<SchoolTemplatePanel />
			</MemoryRouter>,
		);
		const button = await screen.findByRole("button", { name: "Apply school template" });
		await act(async () => {});
		expect(button).toBeEnabled();
	});
});
