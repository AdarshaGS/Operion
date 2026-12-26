import { useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../api/client";
import { colors } from "../theme";
import { submitWalkthroughRequest } from "./walkthroughApi";

interface Errors {
	name?: string;
	mobile?: string;
	schoolName?: string;
	studentCount?: string;
}

function validateWalkthrough(name: string, mobile: string, schoolName: string, students: string): Errors {
	const errors: Errors = {};
	const n = name.trim();
	if (n.length < 2 || n.length > 100) errors.name = "Enter your name (2-100 characters).";
	const m = mobile.trim();
	const digits = m.replace(/\D/g, "").length;
	if (m.length < 7 || m.length > 20 || !/^[0-9 +\-()]+$/.test(m) || digits < 10 || digits > 15) {
		errors.mobile = "Enter a valid mobile number (10-15 digits).";
	}
	const s = schoolName.trim();
	if (s.length < 2 || s.length > 200) errors.schoolName = "Enter your school's name (2-200 characters).";
	if (students.trim() !== "") {
		const count = Number(students);
		if (!Number.isInteger(count) || count < 1 || count > 100000) errors.studentCount = "Enter a number between 1 and 100000.";
	}
	return errors;
}

export function WalkthroughForm({ defaultStudents, packs = [] }: { defaultStudents?: number; packs?: string[] }) {
	const [name, setName] = useState("");
	const [mobile, setMobile] = useState("");
	const [schoolName, setSchoolName] = useState("");
	const [students, setStudents] = useState<string | null>(null);
	const [website, setWebsite] = useState("");
	const [errors, setErrors] = useState<Errors>({});
	const [submitting, setSubmitting] = useState(false);
	const [done, setDone] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);

	const studentsValue = students ?? (defaultStudents ? String(defaultStudents) : "");

	async function onSubmit(e: FormEvent) {
		e.preventDefault();
		setFormError(null);
		const found = validateWalkthrough(name, mobile, schoolName, studentsValue);
		setErrors(found);
		if (Object.keys(found).length > 0) return;
		setSubmitting(true);
		try {
			await submitWalkthroughRequest({
				name: name.trim(),
				mobile: mobile.trim(),
				schoolName: schoolName.trim(),
				studentCount: studentsValue.trim() === "" ? null : Number(studentsValue),
				...(packs.length > 0 ? { packs } : {}),
				website,
			});
			setDone(true);
		} catch (err) {
			setFormError(
				err instanceof ApiError && err.status === 429
					? "Too many requests, please try again later."
					: "Something went wrong sending your request. Please try again.",
			);
		} finally {
			setSubmitting(false);
		}
	}

	if (done) {
		return (
			<Box role="status">
				<Typography variant="h6" sx={{ mb: 0.5 }}>
					Thank you — we have your details.
				</Typography>
				<Typography sx={{ color: colors.inkSoft }}>Our team will call you to set up a walkthrough.</Typography>
			</Box>
		);
	}

	return (
		<Box component="form" onSubmit={onSubmit} noValidate>
			<Stack spacing={2} sx={{ maxWidth: 460 }}>
				{formError && <Alert severity="error">{formError}</Alert>}
				<TextField label="Your name" value={name} onChange={(e) => setName(e.target.value)} error={!!errors.name} helperText={errors.name} required />
				<TextField
					label="Mobile number"
					value={mobile}
					onChange={(e) => setMobile(e.target.value)}
					error={!!errors.mobile}
					helperText={errors.mobile}
					type="tel"
					required
				/>
				<TextField
					label="School name"
					value={schoolName}
					onChange={(e) => setSchoolName(e.target.value)}
					error={!!errors.schoolName}
					helperText={errors.schoolName}
					required
				/>
				<TextField
					label="Number of students (optional)"
					value={studentsValue}
					onChange={(e) => setStudents(e.target.value)}
					error={!!errors.studentCount}
					helperText={errors.studentCount}
					slotProps={{ htmlInput: { inputMode: "numeric" } }}
				/>
				{packs.length > 0 && (
					<Box>
						<Typography variant="body2" sx={{ color: colors.inkSoft, mb: 0.5 }}>
							Interested in
						</Typography>
						<Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75 }}>
							{packs.map((code) => (
								<Chip key={code} label={code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, " ")} size="small" />
							))}
						</Stack>
					</Box>
				)}
				<input
					type="text"
					name="website"
					value={website}
					onChange={(e) => setWebsite(e.target.value)}
					tabIndex={-1}
					autoComplete="off"
					aria-hidden="true"
					style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
				/>
				<Box>
					<Button type="submit" variant="contained" size="large" disabled={submitting}>
						{submitting ? "Sending…" : "Request a walkthrough"}
					</Button>
				</Box>
			</Stack>
		</Box>
	);
}
