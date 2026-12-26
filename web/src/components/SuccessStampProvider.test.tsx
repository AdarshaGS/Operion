import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SuccessStampProvider, useSuccessStamp } from "./SuccessStampProvider";

function Trigger({ title }: { title: string }) {
	const successStamp = useSuccessStamp();
	return <button onClick={() => successStamp.show(title)}>{title}</button>;
}

/** Shows the trigger, then unmounts it, like a page that navigates away right after saving. */
function NavigatesAway() {
	const [mounted, setMounted] = useState(true);
	const successStamp = useSuccessStamp();
	return mounted ? (
		<button
			onClick={() => {
				successStamp.show("Account activated");
				setMounted(false);
			}}
		>
			save
		</button>
	) : null;
}

describe("SuccessStampProvider", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("shows the tick on show() and removes it after 3 seconds", () => {
		render(
			<SuccessStampProvider>
				<Trigger title="Marks approved" />
			</SuccessStampProvider>,
		);
		expect(screen.queryByRole("status")).toBeNull();

		act(() => screen.getByRole("button").click());
		expect(screen.getByRole("status")).toHaveTextContent("Marks approved");

		act(() => vi.advanceTimersByTime(3000));
		expect(screen.queryByRole("status")).toBeNull();
	});

	it("keeps showing after the calling component unmounts", () => {
		render(
			<SuccessStampProvider>
				<NavigatesAway />
			</SuccessStampProvider>,
		);
		act(() => screen.getByRole("button").click());
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByRole("status")).toHaveTextContent("Account activated");
	});

	it("replaces a tick that is still showing and restarts its 3 seconds", () => {
		render(
			<SuccessStampProvider>
				<Trigger title="First" />
				<Trigger title="Second" />
			</SuccessStampProvider>,
		);
		act(() => screen.getByText("First").click());
		act(() => vi.advanceTimersByTime(2000));
		act(() => screen.getByRole("button", { name: "Second" }).click());

		expect(screen.getAllByRole("status")).toHaveLength(1);
		expect(screen.getByRole("status")).toHaveTextContent("Second");
		act(() => vi.advanceTimersByTime(2000));
		expect(screen.getByRole("status")).toHaveTextContent("Second");
		act(() => vi.advanceTimersByTime(1000));
		expect(screen.queryByRole("status")).toBeNull();
	});

	it("is a no-op outside the provider", () => {
		render(<Trigger title="Lonely" />);
		act(() => screen.getByRole("button").click());
		expect(screen.queryByRole("status")).toBeNull();
	});
});
