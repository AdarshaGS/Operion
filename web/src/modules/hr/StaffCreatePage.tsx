import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import Tooltip from "@mui/material/Tooltip";
import { Can } from "../../auth/Can";
import { useAuth } from "../../auth/AuthContext";
import { useCan } from "../../auth/useCan";
import { StaffInviteDialog } from "../../components/StaffInviteDialog";
import { listCampuses, type CampusResponse } from "../../api/campuses";
import type { StaffInviteResponse } from "../../api/users";
import { generateTemporaryPassword } from "../../auth/generateTemporaryPassword";
import { TemporaryPasswordField, TemporaryPasswordNotice } from "../../components/TemporaryPasswordField";
import { ApiError } from "../../api/client";
import { createPerson, getPerson, GENDER_OPTIONS, type PersonResponse } from "../../api/persons";
import { listMemberships } from "../../api/memberships";
import { listDepartments, type DepartmentResponse } from "../../api/departments";
import { listDesignations, type DesignationResponse } from "../../api/designations";
import { listRoles, type RoleResponse } from "../../api/roles";
import { createStaffProfile, listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";
import { SHOW_EMPTY_OPTION } from "../../components/showEmptyOption";

const EMPLOYMENT_TYPES = ["PERMANENT", "CONTRACT", "PART_TIME"];
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72;

type LoginMethod = "invite" | "password";

interface StaffForm {
	firstName: string;
	lastName: string;
	gender: string;
	email: string;
	phone: string;
	address: string;
	employeeCode: string;
	dateOfJoining: string;
	campusId: number | "";
	departmentId: number | "";
	designationId: string;
	employmentType: string;
	reportingManagerId: string;
}

const EMPTY_FORM: StaffForm = {
	firstName: "",
	lastName: "",
	gender: "",
	email: "",
	phone: "",
	address: "",
	employeeCode: "",
	dateOfJoining: "",
	campusId: "",
	departmentId: "",
	designationId: "",
	employmentType: "PERMANENT",
	reportingManagerId: "",
};

/** HR > Add staff: the one way to create a staff member, optionally with a login. The Person is created here (or, with
 * `?personId=<id>`, an existing Person is used), then ONE call to POST /hr/staff creates the staff profile and - when
 * "Give login access" is on - the login and its membership, atomically on the server. The login is either an emailed invite
 * (they set their own password) or created active with a generated temporary password (changed on first sign-in). */
export function StaffCreatePage() {
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const personIdParam = searchParams.get("personId");
	const existingPersonId = personIdParam && /^\d+$/.test(personIdParam) ? Number(personIdParam) : null;
	// A ?personId that is not a number must not silently turn into a new-person form.
	const badPersonLink = personIdParam !== null && existingPersonId === null;
	const [personLoadFailed, setPersonLoadFailed] = useState(false);

	const [form, setForm] = useState<StaffForm>(EMPTY_FORM);
	const [campuses, setCampuses] = useState<CampusResponse[]>([]);
	const [designations, setDesignations] = useState<DesignationResponse[]>([]);
	const [departments, setDepartments] = useState<DepartmentResponse[]>([]);
	const [roles, setRoles] = useState<RoleResponse[]>([]);
	const [existingStaff, setExistingStaff] = useState<StaffProfileResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	// Creating the StaffProfile is POST /hr/staff (HR_STAFF_MANAGE); the login part needs MEMBERSHIP_MANAGE (the <Can> block below).
	const canManageStaff = useCan("HR_STAFF_MANAGE");
	const { hasPermission } = useAuth();

	const [givesAccess, setGivesAccess] = useState(false);
	const [loginEmail, setLoginEmail] = useState("");
	const [loginPhone, setLoginPhone] = useState("");
	const [accessRoleId, setAccessRoleId] = useState<number | "">("");
	const [loginMethod, setLoginMethod] = useState<LoginMethod>("password");
	const [password, setPassword] = useState(() => generateTemporaryPassword());
	const [issuedPassword, setIssuedPassword] = useState<string | null>(null);
	const [issuedInvite, setIssuedInvite] = useState<StaffInviteResponse | null>(null);
	const [landingPath, setLandingPath] = useState("/hr");
	const [done, setDone] = useState(false);
	// ?personId: the existing Person this profile attaches to; name fields are prefilled from it and locked.
	const [existingPerson, setExistingPerson] = useState<PersonResponse | null>(null);
	const [personLoading, setPersonLoading] = useState(existingPersonId !== null);
	const [personHasLogin, setPersonHasLogin] = useState(false);
	// The Person created on a previous submit that then failed at the staff-profile/login step. A retry reuses it instead of
	// creating a second Person; `key` is the person fields it was created from, so editing any of them starts a fresh Person.
	const [createdPerson, setCreatedPerson] = useState<{ person: PersonResponse; key: string } | null>(null);
	// The backend refuses a role whose permissions the actor does not hold themselves, so only offer roles they can delegate.
	const delegableRoles = roles.filter((role) => role.status === "ACTIVE" && role.permissionCodes.every((code) => hasPermission(code)));

	useEffect(() => {
		listCampuses().then(setCampuses).catch(() => {});
		listDesignations().then(setDesignations).catch(() => {});
		listDepartments().then(setDepartments).catch(() => {});
		listRoles().then(setRoles).catch(() => {});
		listStaffProfiles().then(setExistingStaff).catch(() => {});
	}, []);

	useEffect(() => {
		if (existingPersonId === null) {
			return;
		}
		getPerson(existingPersonId)
			.then((person) => {
				setExistingPerson(person);
				setForm((prev) => ({
					...prev,
					firstName: person.firstName,
					lastName: person.lastName,
					gender: person.gender ?? "",
					email: person.email ?? "",
					phone: person.phone ?? "",
					address: person.address ?? "",
				}));
				setLoginEmail(person.email ?? "");
				setLoginPhone(person.phone ?? "");
			})
			.catch((err) => {
				setPersonLoadFailed(true);
				setError(err instanceof ApiError ? err.message : "Could not load that person");
			})
			.finally(() => setPersonLoading(false));
		// Best effort: needs MEMBERSHIP_VIEW. If it fails the backend still refuses a second login with a clear message.
		listMemberships()
			.then((memberships) => setPersonHasLogin(memberships.some((m) => m.personId === existingPersonId && m.status === "ACTIVE")))
			.catch(() => {});
	}, [existingPersonId]);

	function setField<K extends keyof StaffForm>(key: K, value: StaffForm[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	function toggleAccess(on: boolean) {
		setGivesAccess(on);
		if (on && loginEmail === "") {
			setLoginEmail(form.email);
		}
		if (on && loginPhone === "") {
			setLoginPhone(form.phone);
		}
	}

	const inviting = givesAccess && !personHasLogin;

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		if (!form.firstName.trim() || !form.lastName.trim() || !form.gender) {
			setError("First name, last name and gender are required");
			return;
		}
		if (!form.employeeCode.trim() || !form.dateOfJoining || !form.designationId) {
			setError("Staff ID, joining date, and designation are required to create an HR staff profile");
			return;
		}
		if (inviting) {
			if (!loginEmail.trim() || accessRoleId === "") {
				setError("An email address and a role are required to give login access");
				return;
			}
			if (loginMethod === "password") {
				if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
					setError(`The password must be between ${MIN_PASSWORD} and ${MAX_PASSWORD} characters`);
					return;
				}
			}
		}
		setSubmitting(true);
		try {
			let personId: number;
			if (existingPerson) {
				personId = existingPerson.id;
			} else {
				const personKey = JSON.stringify([form.firstName, form.lastName, form.gender, form.email, form.phone, form.address]);
				if (createdPerson !== null && createdPerson.key === personKey) {
					personId = createdPerson.person.id;
				} else {
					const person = await createPerson({
						firstName: form.firstName.trim(),
						lastName: form.lastName.trim(),
						gender: form.gender,
						email: form.email || null,
						phone: form.phone || null,
						address: form.address || null,
					});
					setCreatedPerson({ person, key: personKey });
					personId = person.id;
				}
			}

			const staffProfile = await createStaffProfile({
				personId,
				campusId: form.campusId === "" ? null : form.campusId,
				employeeCode: form.employeeCode.trim(),
				designationId: Number(form.designationId),
				departmentId: form.departmentId === "" ? null : form.departmentId,
				dateOfJoining: form.dateOfJoining,
				employmentType: form.employmentType,
				reportingManagerId: form.reportingManagerId === "" ? null : Number(form.reportingManagerId),
				access: inviting
					? {
							email: loginEmail.trim(),
							roleId: Number(accessRoleId),
							phone: loginPhone.trim() || null,
							password: loginMethod === "password" ? password : null,
						}
					: null,
			});
			const path = `/hr/staff/${staffProfile.id}`;
			if (staffProfile.invite) {
				// Show the claim link before leaving - the token is never shown again.
				setLandingPath(path);
				setNotice(
					staffProfile.invite.emailSent
						? `Invite emailed to ${loginEmail.trim()}`
						: `Invite created for ${loginEmail.trim()}, but the email could not be sent - share the link shown with them`,
				);
				setIssuedInvite(staffProfile.invite);
				setDone(true);
				return;
			}
			if (inviting) {
				// A login was requested and no invite came back: it was created active with the password.
				setLandingPath(path);
				setNotice("Staff added. Login is active with the temporary password below.");
				setIssuedPassword(password);
				setDone(true);
				return;
			}
			navigate(path, { replace: true });
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to add staff");
		} finally {
			setSubmitting(false);
		}
	}

	const personLocked = existingPersonId !== null;
	const disabled = done || submitting;

	return (
		<Stack spacing={2}>
			<Typography variant="h4" component="h1">
				Add staff
			</Typography>

			{badPersonLink && <Alert severity="error">This link points to an unknown person.</Alert>}
			{error && <Alert severity="error">{error}</Alert>}
			{notice && (
				<Alert
					severity="success"
					action={
						<Button color="inherit" size="small" onClick={() => navigate(landingPath, { replace: true })}>
							Open staff profile
						</Button>
					}
				>
					{notice}
					{issuedPassword && <TemporaryPasswordNotice password={issuedPassword} />}
				</Alert>
			)}

			<Paper component="form" onSubmit={handleSubmit} sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Typography variant="subtitle1">Staff details</Typography>
					{personLocked && existingPerson && (
						<Alert severity="info">Adding an HR profile for the existing person {existingPerson.firstName} {existingPerson.lastName}.</Alert>
					)}
					<Box sx={{ display: "flex", gap: 2 }}>
						<TextField label="First name" value={form.firstName} onChange={(e) => setField("firstName", e.target.value)} required fullWidth disabled={disabled || personLocked} />
						<TextField label="Last name" value={form.lastName} onChange={(e) => setField("lastName", e.target.value)} required fullWidth disabled={disabled || personLocked} />
						<TextField select label="Gender" value={form.gender} onChange={(e) => setField("gender", e.target.value)} required fullWidth disabled={disabled || personLocked}>
							{GENDER_OPTIONS.map((gender) => (
								<MenuItem key={gender} value={gender}>
									{gender}
								</MenuItem>
							))}
						</TextField>
					</Box>
					<Box sx={{ display: "flex", gap: 2 }}>
						<TextField label="Email (optional)" type="email" value={form.email} onChange={(e) => setField("email", e.target.value)} fullWidth disabled={disabled || personLocked} />
						<TextField label="Phone (optional)" value={form.phone} onChange={(e) => setField("phone", e.target.value)} fullWidth disabled={disabled || personLocked} />
					</Box>
					<TextField label="Address (optional)" value={form.address} onChange={(e) => setField("address", e.target.value)} fullWidth multiline disabled={disabled || personLocked} />

					<Box sx={{ display: "flex", gap: 2 }}>
						<TextField label="Staff ID" value={form.employeeCode} onChange={(e) => setField("employeeCode", e.target.value)} required fullWidth disabled={disabled} />
						<TextField
							label="Joining date"
							type="date"
							value={form.dateOfJoining}
							onChange={(e) => setField("dateOfJoining", e.target.value)}
							required
							fullWidth
							disabled={disabled}
							slotProps={{ inputLabel: { shrink: true } }}
						/>
					</Box>
					<Box sx={{ display: "flex", gap: 2 }}>
						<TextField select slotProps={SHOW_EMPTY_OPTION} label="Campus" value={form.campusId} onChange={(e) => setField("campusId", e.target.value === "" ? "" : Number(e.target.value))} fullWidth disabled={disabled}>
							<MenuItem value="">All campuses</MenuItem>
							{campuses.map((campus) => (
								<MenuItem key={campus.id} value={campus.id}>
									{campus.name}
								</MenuItem>
							))}
						</TextField>
						<TextField select label="Department (optional)" value={form.departmentId} onChange={(e) => setField("departmentId", e.target.value === "" ? "" : Number(e.target.value))} fullWidth disabled={disabled}>
							<MenuItem value="">No department</MenuItem>
							{departments.map((department) => (
								<MenuItem key={department.id} value={department.id}>
									{department.name}
								</MenuItem>
							))}
						</TextField>
					</Box>

					<Box sx={{ display: "flex", gap: 2 }}>
						<TextField select label="Designation" value={form.designationId} onChange={(e) => setField("designationId", e.target.value)} required fullWidth disabled={disabled}>
							{designations.map((designation) => (
								<MenuItem key={designation.id} value={designation.id}>
									{designation.name}
								</MenuItem>
							))}
						</TextField>
						<TextField select label="Employment type" value={form.employmentType} onChange={(e) => setField("employmentType", e.target.value)} required fullWidth disabled={disabled}>
							{EMPLOYMENT_TYPES.map((type) => (
								<MenuItem key={type} value={type}>
									{type}
								</MenuItem>
							))}
						</TextField>
						<TextField select label="Reporting manager (optional)" value={form.reportingManagerId} onChange={(e) => setField("reportingManagerId", e.target.value)} fullWidth disabled={disabled}>
							<MenuItem value="">No reporting manager</MenuItem>
							{existingStaff.map((staff) => (
								<MenuItem key={staff.id} value={staff.id}>
									{staff.employeeCode} — {staff.designationName}
								</MenuItem>
							))}
						</TextField>
					</Box>

					<Can anyOf={["MEMBERSHIP_MANAGE"]}>
						<Divider />
						{personHasLogin ? (
							<Alert severity="info">This person already has a login.</Alert>
						) : (
							<>
								<FormControlLabel
									control={<Switch checked={givesAccess} onChange={(e) => toggleAccess(e.target.checked)} disabled={disabled} />}
									label="Give login access"
								/>
								{givesAccess && (
									<Stack spacing={2}>
										<Box sx={{ display: "flex", gap: 2 }}>
											<TextField label="Login email" type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} required fullWidth disabled={disabled} />
											<TextField label="Login phone (optional)" value={loginPhone} onChange={(e) => setLoginPhone(e.target.value)} fullWidth disabled={disabled} />
										</Box>
										<TextField
											select
											label="Role"
											value={accessRoleId}
											onChange={(e) => setAccessRoleId(e.target.value === "" ? "" : Number(e.target.value))}
											required
											disabled={disabled}
											helperText="Staff are added to the campus and department chosen above. Only roles whose permissions you hold yourself are listed."
											fullWidth
										>
											{delegableRoles.map((role) => (
												<MenuItem key={role.id} value={role.id}>
													{role.name}
												</MenuItem>
											))}
										</TextField>
										<RadioGroup value={loginMethod} onChange={(e) => setLoginMethod(e.target.value as LoginMethod)}>
											<FormControlLabel value="password" control={<Radio />} disabled={disabled} label="Set a temporary password" />
											<FormControlLabel value="invite" control={<Radio />} disabled={disabled} label="Email an invite (they set their own password)" />
										</RadioGroup>
										{loginMethod === "password" && <TemporaryPasswordField value={password} onChange={setPassword} disabled={disabled} />}
									</Stack>
								)}
							</>
						)}
					</Can>

					<Box sx={{ display: "flex", gap: 2, justifyContent: "flex-end" }}>
						<Button onClick={() => navigate("/hr")}>{done ? "Close" : "Cancel"}</Button>
						<Tooltip title={!canManageStaff ? "You don't have permission to create staff profiles" : ""}>
							<span>
								<Button type="submit" variant="contained" disabled={disabled || !canManageStaff || personLoading || badPersonLink || personLoadFailed}>
									{submitting ? "Adding..." : "Add staff"}
								</Button>
							</span>
						</Tooltip>
					</Box>
				</Stack>
			</Paper>
			<StaffInviteDialog
				invite={issuedInvite}
				onClose={() => {
					setIssuedInvite(null);
					navigate(landingPath, { replace: true });
				}}
			/>
		</Stack>
	);
}
