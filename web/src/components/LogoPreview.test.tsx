import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LogoPreview } from "./LogoPreview";

describe("LogoPreview", () => {
	it("renders the image for https URLs", () => {
		render(<LogoPreview url="https://cdn.example.com/logo.png" />);
		expect(screen.getByAltText("Organisation logo")).toHaveAttribute("src", "https://cdn.example.com/logo.png");
	});

	it("does not render an image for non-https URLs and links only http(s)", () => {
		const { unmount } = render(<LogoPreview url="javascript:alert(1)" />);
		expect(screen.queryByAltText("Organisation logo")).not.toBeInTheDocument();
		expect(screen.getByText(/doesn't open as an image/)).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Open link" })).not.toBeInTheDocument();
		unmount();

		render(<LogoPreview url="http://cdn.example.com/logo.png" />);
		expect(screen.queryByAltText("Organisation logo")).not.toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Open link" })).toBeInTheDocument();
	});
});
