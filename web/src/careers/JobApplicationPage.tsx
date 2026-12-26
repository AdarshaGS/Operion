import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { listPublicSubjects, submitJobApplication, type PublicSubjectResponse } from "../api/jobApplications";
import { ApiError } from "../api/client";
import { Wordmark } from "../branding/Wordmark";
import { colors } from "../theme";

/** Public, unauthenticated - same trust tier as ClaimInvitePage. A generic "apply for
 * an open role" form, not tied to any one vertical - specialization is a freeSolo
 * Autocomplete: options come from the org's subject catalog once its slug resolves
 * (#286), but typing a value that isn't in the catalog is still allowed, since not
 * every org has one, and this pipeline covers non-teaching roles too. */
export function JobApplicationPage() {
	// ?org=<slug> comes from the careers link an organisation shares (see careersUrl).
	const [searchParams] = useSearchParams();
	const [organisationSlug, setOrganisationSlug] = useState(searchParams.get("org") ?? "");
	const [applicantName, setApplicantName] = useState("");
	const [email, setEmail] = useState("");
	const [phone, setPhone] = useState("");
	const [specialization, setSpecialization] = useState("");
	const [subjects, setSubjects] = useState<PublicSubjectResponse[]>([]);
	const [yearsExperience, setYearsExperience] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitted, setSubmitted] = useState(false);
	const [submitting, setSubmitting] = useState(false);

	function loadSubjects() {
		if (!organisationSlug.trim()) return;
		listPublicSubjects(organisationSlug.trim())
			.then(setSubjects)
			.catch(() => setSubjects([]));
	}

	// eslint-disable-next-line react-hooks/exhaustive-deps
	useEffect(loadSubjects, []);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		setSubmitting(true);
		try {
			await submitJobApplication({
				organisationSlug: organisationSlug.trim(),
				applicantName,
				email,
				phone: phone.trim(),
				specialization: specialization || null,
				yearsExperience: yearsExperience ? Number(yearsExperience) : null,
			});
			setSubmitted(true);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Couldn't submit your application - check the organisation slug and try again");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh", bgcolor: colors.paper }}>
			<Paper
				component="form"
				onSubmit={handleSubmit}
				variant="outlined"
				sx={{ p: 4, width: 420, borderColor: colors.rule, boxShadow: "0 1px 2px rgba(22,35,58,0.09)" }}
			>
				<Stack spacing={2}>
					<Box sx={{ mb: 0.5 }}>
						<Wordmark tagline="Careers" />
					</Box>

					{submitted ? (
						<Alert severity="success">Your application has been submitted. The organisation will get in touch if there's a fit.</Alert>
					) : (
						<>
							<Typography variant="body2" color="text.secondary">
								Apply for an open role
							</Typography>
							{error && <Alert severity="error">{error}</Alert>}
							<TextField
								label="Organisation slug"
								value={organisationSlug}
								onChange={(e) => setOrganisationSlug(e.target.value)}
								onBlur={loadSubjects}
								required
								autoFocus
								autoComplete="off"
								autoCapitalize="off"
								autoCorrect="off"
								spellCheck={false}
								helperText="The organisation's login identifier - ask them if you don't have it"
							/>
							<TextField label="Full name" value={applicantName} onChange={(e) => setApplicantName(e.target.value)} required />
							<TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
							<TextField
								label="Mobile number"
								type="tel"
								autoComplete="tel"
								value={phone}
								onChange={(e) => setPhone(e.target.value)}
								required
								slotProps={{
									htmlInput: { maxLength: 20, pattern: "\\s*\\+?[0-9][0-9 \\(\\)\\-]{5,19}", title: "Enter a phone number, for example +91 98765 43210" },
								}}
							/>
							<Autocomplete
								freeSolo
								options={subjects.map((s) => s.name)}
								inputValue={specialization}
								onInputChange={(_, value) => setSpecialization(value)}
								renderInput={(params) => (
									<TextField {...params} label="Specialization" helperText="Subjects, skills, or area of expertise" />
								)}
							/>
							<TextField
								label="Years of experience"
								type="number"
								value={yearsExperience}
								onChange={(e) => setYearsExperience(e.target.value)}
							/>
							<Button type="submit" variant="contained" disabled={submitting}>
								{submitting ? "Submitting..." : "Submit application"}
							</Button>
						</>
					)}
				</Stack>
			</Paper>
		</Box>
	);
}
