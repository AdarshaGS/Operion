import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SuccessStamp } from "./SuccessStamp";

describe("SuccessStamp", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("announces the title, then calls onDone after 3 seconds", () => {
		const onDone = vi.fn();
		render(<SuccessStamp title="Organisation created" onDone={onDone} />);

		const status = screen.getByRole("status");
		expect(status).toHaveTextContent("Organisation created");

		act(() => vi.advanceTimersByTime(2999));
		expect(onDone).not.toHaveBeenCalled();
		act(() => vi.advanceTimersByTime(1));
		expect(onDone).toHaveBeenCalledTimes(1);
	});
});
