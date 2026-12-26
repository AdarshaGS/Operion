import { describe, expect, it } from "vitest";
import { allowedNextStages, stageNeedsReason, docLabel, publicFormUrl, statusLabel } from "./admissionStatus";

describe("admissionStatus", () => {
	it("maps backend statuses to UI labels", () => {
		expect(statusLabel("ENQUIRY")).toBe("Enquiry");
		expect(statusLabel("APPLICATION")).toBe("Application");
		expect(statusLabel("CONVERTED")).toBe("Approved");
		expect(statusLabel("REJECTED")).toBe("Rejected");
		expect(statusLabel("WHATEVER")).toBe("WHATEVER");
	});

	it("labels every stage", () => {
		for (const [code, label] of Object.entries({ OFFERED: "Offered", WAITLISTED: "Waitlisted", WITHDRAWN: "Withdrawn", ASSESSMENT: "Assessment" })) {
			expect(statusLabel(code)).toBe(label);
		}
	});

	it("mirrors the backend stage-move table", () => {
		expect(allowedNextStages("ENQUIRY")).toEqual(["APPLICATION", "WAITLISTED", "REJECTED", "WITHDRAWN"]);
		expect(allowedNextStages("APPLICATION")).toEqual(["ASSESSMENT", "OFFERED", "WAITLISTED", "REJECTED", "WITHDRAWN"]);
		expect(allowedNextStages("OFFERED")).not.toContain("CONVERTED");
		expect(allowedNextStages("WAITLISTED")).toContain("OFFERED");
		expect(allowedNextStages("CONVERTED")).toEqual([]);
		expect(allowedNextStages("REJECTED")).toEqual([]);
		expect(allowedNextStages("WITHDRAWN")).toEqual([]);
		expect(allowedNextStages("UNKNOWN")).toEqual([]);
	});

	it("asks for a reason only when ending the application", () => {
		expect(stageNeedsReason("REJECTED")).toBe(true);
		expect(stageNeedsReason("WITHDRAWN")).toBe(true);
		expect(stageNeedsReason("OFFERED")).toBe(false);
	});

	it("builds the public link and doc labels", () => {
		expect(publicFormUrl("https://x.io", " my school ")).toBe("https://x.io/apply/my%20school");
		expect(docLabel("PHOTO")).toBe("Photo");
	});
});
