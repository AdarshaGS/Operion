import { useEffect, useState } from "react";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { getSyllabus, type SyllabusTopic } from "../../api/learning";

/** Optional "Syllabus topic" choice for one class and subject. Shows nothing until the subject has topics. */
export function SyllabusTopicPicker({
	classId,
	subjectId,
	value,
	onChange,
}: {
	classId: number | "";
	subjectId: number | "";
	value: number | "";
	onChange: (topicId: number | "") => void;
}) {
	const [loaded, setLoaded] = useState<{ key: string; topics: SyllabusTopic[]; failed?: boolean } | null>(null);
	const key = `${classId}:${subjectId}`;

	useEffect(() => {
		if (classId === "" || subjectId === "") return;
		let current = true;
		getSyllabus(classId, subjectId)
			.then((syllabus) => {
				if (current) setLoaded({ key, topics: syllabus.topics });
			})
			.catch(() => {
				if (current) setLoaded({ key, topics: [], failed: true });
			});
		return () => {
			current = false;
		};
	}, [classId, subjectId, key]);

	// A saved topic that has since been removed would show as "No topic" but still be submitted, so clear it.
	const missing = value !== "" && loaded !== null && loaded.key === key && !loaded.failed && !loaded.topics.some((t) => t.id === value);
	useEffect(() => {
		if (missing) onChange("");
	}, [missing, onChange]);

	// Topics from an earlier class or subject are never shown for the current pick.
	const topics = loaded && loaded.key === key ? loaded.topics : [];
	if (topics.length === 0) return null;
	return (
		<TextField select label="Syllabus topic (optional)" value={topics.some((t) => t.id === value) ? value : ""} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}>
			<MenuItem value="">No topic</MenuItem>
			{topics.map((t) => (
				<MenuItem key={t.id} value={t.id}>{t.chapter} – {t.title}</MenuItem>
			))}
		</TextField>
	);
}
