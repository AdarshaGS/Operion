import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AboutPage } from "./AboutPage";
import { ContactPage } from "./ContactPage";

function renderAt(ui: React.ReactElement, path: string) {
	return render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
}

describe("ContactPage", () => {
	it("renders the form and prefills the student count from ?students=", () => {
		renderAt(<ContactPage />, "/contact?students=450");
		expect(screen.getByRole("heading", { name: "Contact us" })).toBeInTheDocument();
		expect(screen.getByLabelText(/mobile number/i)).toBeInTheDocument();
		expect(screen.getByLabelText(/number of students/i)).toHaveValue("450");
	});

	it.each(["abc", "0", "100001", "12.5"])("ignores invalid ?students=%s", (v) => {
		renderAt(<ContactPage />, `/contact?students=${v}`);
		expect(screen.getByLabelText(/number of students/i)).toHaveValue("");
	});

	it("parses ?packs= and ignores junk codes", () => {
		renderAt(<ContactPage />, "/contact?packs=STAFF,bad%20code,<script>,ACADEMICS_PLUS,STAFF");
		expect(screen.getByText("Staff")).toBeInTheDocument();
		expect(screen.getByText("Academics plus")).toBeInTheDocument();
		expect(screen.queryByText(/script/i)).not.toBeInTheDocument();
		expect(screen.getAllByText("Staff")).toHaveLength(1);
	});

	it("nav Book a walkthrough links to /contact", () => {
		renderAt(<ContactPage />, "/contact");
		expect(screen.getByRole("link", { name: "Book a walkthrough" })).toHaveAttribute("href", "/contact");
	});
});

describe("AboutPage", () => {
	it("has no email address and links to /contact", () => {
		const { container } = renderAt(<AboutPage />, "/about");
		expect(container.textContent).not.toContain("@");
		const links = screen.getAllByRole("link", { name: "Book a walkthrough" });
		expect(links.length).toBeGreaterThan(0);
		links.forEach((l) => expect(l).toHaveAttribute("href", "/contact"));
	});
});
