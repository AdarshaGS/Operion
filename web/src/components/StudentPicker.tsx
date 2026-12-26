import { useEffect, useState } from "react";
import Autocomplete from "@mui/material/Autocomplete";
import TextField from "@mui/material/TextField";
import type { StudentListRowResponse } from "../api/students";
import { useSelectedCampusId } from "../layout/selectedCampus";
import { studentLabel, useStudentPickerSearch } from "../utils/studentSearch";

interface StudentPickerProps {
	value: number | "";
	onChange: (studentId: number | "", student: StudentListRowResponse | null) => void;
	label?: string;
	required?: boolean;
	fullWidth?: boolean;
	/** Ignore the top-bar campus. Needed to find students who have left: with no current class they belong to no campus. */
	allCampuses?: boolean;
}

/** Reusable server-searched student picker - schools run 500-2,000+ students, so unlike
 * CustomerPicker/department pickers this can't just fetch everything up front. Offers the
 * top-bar campus's students. Renders name + system-generated student id to disambiguate common names. */
export function StudentPicker({ value, onChange, label = "Student", required, fullWidth, allCampuses = false }: StudentPickerProps) {
	const selectedCampusId = useSelectedCampusId();
	const { inputValue, onInputChange, options, pending, error, retry } = useStudentPickerSearch(allCampuses ? null : selectedCampusId);
	const [selected, setSelected] = useState<StudentListRowResponse | null>(null);

	useEffect(() => {
		if (value === "") setSelected(null);
	}, [value]);

	return (
		<Autocomplete
			options={options}
			value={selected}
			onChange={(_event, student) => {
				setSelected(student);
				onChange(student ? student.id : "", student);
			}}
			inputValue={inputValue}
			onInputChange={(_event, text, reason) => onInputChange(text, reason)}
			onOpen={() => {
				if (error) retry();
			}}
			getOptionLabel={studentLabel}
			isOptionEqualToValue={(option, val) => option.id === val.id}
			filterOptions={(all) => all}
			loading={pending}
			loadingText="Searching…"
			noOptionsText={error ? "Search failed" : "No students found"}
			renderInput={(params) => <TextField {...params} label={label} required={required} error={error !== null} helperText={error ?? undefined} />}
			fullWidth={fullWidth}
		/>
	);
}
