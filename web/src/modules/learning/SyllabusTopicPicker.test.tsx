import { render, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSyllabus: vi.fn() }));
vi.mock("../../api/learning", () => mocks);

import { SyllabusTopicPicker } from "./SyllabusTopicPicker";

const topic = { id: 5, chapter: "Ch", title: "Fractions", ordinal: 1, plannedDate: null, progress: [] };

beforeEach(() => {
	mocks.getSyllabus.mockReset();
});

it("clears a saved topic that is no longer in the syllabus, and keeps one that is", async () => {
	mocks.getSyllabus.mockResolvedValue({ topics: [topic] });
	const gone = vi.fn();
	render(<SyllabusTopicPicker classId={1} subjectId={1} value={9} onChange={gone} />);
	await waitFor(() => expect(gone).toHaveBeenCalledWith(""));
	const kept = vi.fn();
	const { findByText } = render(<SyllabusTopicPicker classId={1} subjectId={1} value={5} onChange={kept} />);
	await findByText("Ch – Fractions");
	expect(kept).not.toHaveBeenCalled();
});

it("keeps the saved topic when the syllabus could not be loaded", async () => {
	mocks.getSyllabus.mockRejectedValue(new Error("offline"));
	const onChange = vi.fn();
	render(<SyllabusTopicPicker classId={1} subjectId={1} value={9} onChange={onChange} />);
	await waitFor(() => expect(mocks.getSyllabus).toHaveBeenCalled());
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(onChange).not.toHaveBeenCalled();
});
