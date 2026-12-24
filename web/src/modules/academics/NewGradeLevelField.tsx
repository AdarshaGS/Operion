import { useState } from "react";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { ApiError } from "../../api/client";
import { createGradeLevel, type GradeLevelResponse } from "../../api/gradeLevels";

/** Inline "+ New grade level" for the Add-class dialog: creates the grade (ordered after the existing ones) and hands it back. */
export function NewGradeLevelField({
	existing,
	onCreated,
	onError,
}: {
	existing: GradeLevelResponse[];
	onCreated: (grade: GradeLevelResponse) => void;
	onError: (message: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [saving, setSaving] = useState(false);

	async function create() {
		if (!name.trim()) return;
		setSaving(true);
		try {
			const sequenceOrder = existing.reduce((max, level) => Math.max(max, level.sequenceOrder), 0) + 1;
			const grade = await createGradeLevel({ name: name.trim(), sequenceOrder });
			setName("");
			setOpen(false);
			onCreated(grade);
		} catch (err) {
			onError(err instanceof ApiError ? err.message : "Failed to create grade level");
		} finally {
			setSaving(false);
		}
	}

	if (!open) {
		return (
			<Button size="small" onClick={() => setOpen(true)} sx={{ alignSelf: "flex-start" }}>
				+ New grade level
			</Button>
		);
	}
	return (
		<Stack direction="row" spacing={1}>
			<TextField label="New grade level name" value={name} onChange={(e) => setName(e.target.value)} size="small" fullWidth autoFocus />
			<Button onClick={create} disabled={saving || !name.trim()}>
				Create
			</Button>
			<Button onClick={() => setOpen(false)}>Cancel</Button>
		</Stack>
	);
}
