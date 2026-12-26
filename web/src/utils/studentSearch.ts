import { useState } from "react";
import type { AutocompleteInputChangeReason } from "@mui/material/Autocomplete";
import { searchStudents, type StudentListRowResponse } from "../api/students";
import { useOptimisticSearch } from "./useOptimisticSearch";

/** Same rule as StudentRepository.MATCHES_SEARCH: the words in order, in the full name (either way round) or the admission number. */
export function matchesStudent(student: StudentListRowResponse, query: string): boolean {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const first = student.firstName;
	const last = student.lastName ?? "";
	return [`${first} ${last}`, `${last} ${first}`, student.admissionNumber ?? ""].some((text) => hasWordsInOrder(text.toLowerCase(), words));
}

function hasWordsInOrder(text: string, words: string[]): boolean {
	let from = 0;
	for (const word of words) {
		const at = text.indexOf(word, from);
		if (at < 0) return false;
		from = at + word.length;
	}
	return true;
}

export function studentLabel(student: StudentListRowResponse): string {
	return `${student.firstName}${student.lastName ? " " + student.lastName : ""} (${student.studentId})`;
}

const PICKER_SIZE = 20;

/** Search state shared by the single and multi student pickers. `campusId` null = every campus. */
export function useStudentPickerSearch(campusId: number | null) {
	const [inputValue, setInputValue] = useState("");
	// Only what was typed is searched for: picking a student puts their label in the input, which is not a search.
	const [query, setQuery] = useState("");
	const { rows, pending, error, retry } = useOptimisticSearch<StudentListRowResponse>({
		query,
		scope: String(campusId),
		pageSize: PICKER_SIZE,
		load: (search) => searchStudents({ search: search || null, campusId, size: PICKER_SIZE }),
		matches: matchesStudent,
		errorMessage: "Failed to search students",
	});

	function onInputChange(text: string, reason: AutocompleteInputChangeReason) {
		setInputValue(text);
		setQuery(reason === "input" ? text : "");
	}

	return { inputValue, onInputChange, options: rows, pending, error, retry };
}
