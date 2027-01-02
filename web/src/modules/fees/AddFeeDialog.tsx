import { useEffect, useMemo, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { listCampuses, type CampusResponse } from "../../api/campuses";
import { type FeeCategoryResponse, listFeeCategories } from "../../api/feeCategories";
import { applyFee, type ApplyFeeRequest, type ApplyFeeResponse, type FeeAppliesTo, type InstallmentEntry } from "../../api/feeStructures";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import type { StudentListRowResponse } from "../../api/students";
import { useAuth } from "../../auth/AuthContext";
import { useCampusFiltered, useSelectedCampusId } from "../../layout/selectedCampus";
import { studentLabel, useStudentPickerSearch } from "../../utils/studentSearch";
import { useSchoolClassLabel } from "../../utils/useSchoolClassLabel";
import { APPLIES_TO_HELP, currency, splitInstallments } from "./money";

/** Multi-select twin of StudentPicker: server-searched because a school has too many students to preload. */
function StudentMultiPicker({ value, onChange }: { value: StudentListRowResponse[]; onChange: (students: StudentListRowResponse[]) => void }) {
	const { inputValue, onInputChange, options, pending, error, retry } = useStudentPickerSearch(useSelectedCampusId());

	return (
		<Autocomplete
			multiple
			options={options}
			value={value}
			onChange={(_event, students) => onChange(students)}
			inputValue={inputValue}
			onInputChange={(_event, text, reason) => onInputChange(text, reason)}
			onOpen={() => {
				if (error) retry();
			}}
			getOptionLabel={studentLabel}
			isOptionEqualToValue={(option, selected) => option.id === selected.id}
			filterOptions={(all) => all}
			loading={pending}
			loadingText="Searching…"
			noOptionsText={error ? "Search failed" : "No students found"}
			renderInput={(params) => <TextField {...params} label="Students" error={error !== null} helperText={error ?? undefined} />}
			fullWidth
		/>
	);
}

const HOSTEL_FEE_HELP: Partial<Record<FeeAppliesTo, string>> = {
	EVERYONE: "Sets the amount for all classes this year. Only students given a bed are charged",
	CLASS: "Sets the amount for the classes you pick. Only students given a bed are charged",
};

interface AddFeeDialogProps {
	academicYearId: number;
	onClose: () => void;
	/** Called after a successful apply so the caller can refresh. */
	onApplied: () => void;
}

export function AddFeeDialog({ academicYearId, onClose, onApplied }: AddFeeDialogProps) {
	const [categories, setCategories] = useState<FeeCategoryResponse[]>([]);
	const [classes, setClasses] = useState<SchoolClassResponse[]>([]);
	const [campuses, setCampuses] = useState<CampusResponse[]>([]);
	const campusId = useSelectedCampusId();
	const campusClasses = useCampusFiltered(classes);
	const classLabel = useSchoolClassLabel();
	const hostelOn = useAuth().isModuleEnabled("HOSTEL");

	const [feeCategoryId, setFeeCategoryId] = useState("");
	const [amount, setAmount] = useState("");
	const [usesInstallments, setUsesInstallments] = useState(false);
	const [singleDueDate, setSingleDueDate] = useState("");
	const [installmentCount, setInstallmentCount] = useState("2");
	const [dueDates, setDueDates] = useState<string[]>(["", ""]);
	const [appliesTo, setAppliesTo] = useState<FeeAppliesTo>("EVERYONE");
	const [pickedClasses, setPickedClasses] = useState<SchoolClassResponse[]>([]);
	const [pickedStudents, setPickedStudents] = useState<StudentListRowResponse[]>([]);

	const [step, setStep] = useState<"form" | "review">("form");
	const [preview, setPreview] = useState<ApplyFeeResponse | null>(null);
	// Set once applied with a CONFLICT/FAILED class: shown instead of closing silently.
	const [result, setResult] = useState<ApplyFeeResponse | null>(null);
	const [busy, setBusy] = useState(false);
	const submitting = useRef(false);
	// Apply sends exactly what was previewed.
	const previewed = useRef<ApplyFeeRequest | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		listFeeCategories().then(setCategories).catch(() => {});
		listSchoolClasses(academicYearId).then(setClasses).catch(() => {});
		listCampuses().then(setCampuses).catch(() => {});
	}, [academicYearId]);

	const feeOptions = useMemo(() => categories.filter((c) => c.status === "ACTIVE" && c.categoryType !== "TRANSPORT" && (c.categoryType !== "HOSTEL" || hostelOn)), [categories, hostelOn]);
	// A hostel fee is only given its amount here: students are charged when they get a bed.
	const isHostelFee = feeOptions.some((c) => String(c.id) === String(feeCategoryId) && c.categoryType === "HOSTEL");

	const amountNumber = Number(amount);
	const count = Number(installmentCount);
	const countValid = Number.isInteger(count) && count >= 2 && count <= 24;
	const installments: InstallmentEntry[] = usesInstallments
		? countValid ? splitInstallments(amountNumber, dueDates.slice(0, count)) : []
		: [{ installmentNumber: 1, dueDate: singleDueDate, amount: amountNumber }];

	const audienceReady = appliesTo === "EVERYONE" || (appliesTo === "CLASS" ? pickedClasses.length > 0 : pickedStudents.length > 0);
	const formReady =
		feeCategoryId !== "" &&
		amountNumber > 0 &&
		installments.length > 0 &&
		installments.every((entry) => entry.dueDate !== "") &&
		audienceReady;

	function changeFee(id: string) {
		setFeeCategoryId(id);
		if (appliesTo === "STUDENT" && categories.some((c) => String(c.id) === String(id) && c.categoryType === "HOSTEL")) setAppliesTo("EVERYONE");
	}

	function changeInstallmentCount(text: string) {
		setInstallmentCount(text);
		const next = Number(text);
		if (Number.isInteger(next) && next >= 2 && next <= 24) {
			setDueDates((dates) => Array.from({ length: next }, (_, i) => dates[i] ?? ""));
		}
	}

	function request(): ApplyFeeRequest {
		return {
			academicYearId,
			feeCategoryId: Number(feeCategoryId),
			amount: amountNumber,
			installments,
			appliesTo,
			schoolClassIds: appliesTo === "CLASS" ? pickedClasses.map((c) => c.id) : [],
			studentIds: appliesTo === "STUDENT" ? pickedStudents.map((s) => s.id) : [],
			campusId,
			dryRun: true,
		};
	}

	async function run(dryRun: boolean) {
		if (submitting.current) return;
		submitting.current = true;
		setBusy(true);
		setError(null);
		try {
			if (dryRun) previewed.current = request();
			if (!previewed.current) return;
			const response = await applyFee({ ...previewed.current, dryRun });
			if (dryRun) {
				setPreview(response);
				setStep("review");
			} else if (response.classes.some((c) => c.status === "CONFLICT" || c.status === "FAILED")) {
				setResult(response);
				onApplied();
			} else {
				onApplied();
				onClose();
			}
		} catch (err) {
			setError(err instanceof ApiError ? err.message : dryRun ? "Failed to check the fee" : "Failed to apply the fee");
		} finally {
			submitting.current = false;
			setBusy(false);
		}
	}

	const shown = result ?? preview;
	const problems = shown?.classes.filter((c) => c.status === "CONFLICT" || c.status === "FAILED") ?? [];
	const existingCount = shown?.classes.filter((c) => c.status === "EXISTING").length ?? 0;
	const newCount = shown?.classes.filter((c) => c.status === "NEW").length ?? 0;
	const canApply =
		preview !== null &&
		(preview.studentsToCharge > 0 ||
			(appliesTo !== "STUDENT" && preview.classes.some((c) => c.status === "NEW" || c.status === "EXISTING")));

	return (
		<Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
			<DialogTitle>Add fee</DialogTitle>
			<DialogContent>
				{error && (
					<Alert severity="error" sx={{ mb: 2 }}>
						{error}
					</Alert>
				)}
				{step === "form" && (
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Fee" value={feeCategoryId} onChange={(e) => changeFee(e.target.value)} required fullWidth>
							{feeOptions.map((category) => (
								<MenuItem key={category.id} value={category.id}>
									{category.name}
								</MenuItem>
							))}
						</TextField>
						<TextField label="Total amount" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required fullWidth />
						<FormControlLabel
							control={<Checkbox checked={usesInstallments} onChange={(e) => setUsesInstallments(e.target.checked)} />}
							label="Pay in installments"
						/>
						{!usesInstallments && (
							<TextField
								label="Due date"
								type="date"
								value={singleDueDate}
								onChange={(e) => setSingleDueDate(e.target.value)}
								required
								slotProps={{ inputLabel: { shrink: true } }}
								fullWidth
							/>
						)}
						{usesInstallments && (
							<>
								<TextField
									label="Number of installments"
									type="number"
									value={installmentCount}
									onChange={(e) => changeInstallmentCount(e.target.value)}
									error={!countValid}
									helperText={countValid ? undefined : "Enter 2 to 24"}
									slotProps={{ htmlInput: { min: 2, max: 24 } }}
									fullWidth
								/>
								{countValid &&
									installments.map((entry, index) => (
										<Box key={index} sx={{ display: "flex", gap: 1 }}>
											<TextField
												label={`Installment ${entry.installmentNumber} due date`}
												type="date"
												value={dueDates[index] ?? ""}
												onChange={(e) => setDueDates((dates) => dates.map((d, i) => (i === index ? e.target.value : d)))}
												slotProps={{ inputLabel: { shrink: true } }}
												sx={{ flex: 1 }}
											/>
											<TextField
												label={`Installment ${entry.installmentNumber} amount`}
												value={amountNumber > 0 ? entry.amount.toFixed(2) : ""}
												slotProps={{ input: { readOnly: true } }}
												sx={{ flex: 1 }}
											/>
										</Box>
									))}
							</>
						)}

						<FormControl>
							<FormLabel id="add-fee-applies-to">Applies to</FormLabel>
							<RadioGroup
								row
								aria-labelledby="add-fee-applies-to"
								value={appliesTo}
								onChange={(e) => setAppliesTo(e.target.value as FeeAppliesTo)}
							>
								<FormControlLabel value="EVERYONE" control={<Radio />} label="Everyone" />
								<FormControlLabel value="CLASS" control={<Radio />} label="Class" />
								{!isHostelFee && <FormControlLabel value="STUDENT" control={<Radio />} label="Student" />}
							</RadioGroup>
							<FormHelperText>
								{isHostelFee ? HOSTEL_FEE_HELP[appliesTo] : APPLIES_TO_HELP[appliesTo]}
								{appliesTo === "EVERYONE" && campuses.length > 1
									? `. ${campusId === null ? "All campuses" : `${campuses.find((c) => c.id === campusId)?.name ?? "Selected campus"} only`}.`
									: ""}
							</FormHelperText>
						</FormControl>
						{appliesTo === "CLASS" && (
							<Autocomplete
								multiple
								options={campusClasses}
								value={pickedClasses}
								onChange={(_event, next) => setPickedClasses(next)}
								getOptionLabel={classLabel}
								isOptionEqualToValue={(option, selected) => option.id === selected.id}
								renderInput={(params) => <TextField {...params} label="Classes" />}
								fullWidth
							/>
						)}
						{appliesTo === "STUDENT" && <StudentMultiPicker value={pickedStudents} onChange={setPickedStudents} />}
					</Stack>
				)}

				{step === "review" && shown && (
					<Stack spacing={1.5} sx={{ mt: 1 }}>
						{isHostelFee ? (
							<Typography>
								The hostel fee {result ? "was" : "will be"} set at {currency(amountNumber)} for {newCount} {newCount === 1 ? "class" : "classes"}. No one is
								charged now; you add it when giving a student a bed.
							</Typography>
						) : (
						<Typography>
							{shown.studentsToCharge} {shown.studentsToCharge === 1 ? "student" : "students"}{" "}
							{result ? "were" : "will be"} charged {currency(amountNumber)} each, {currency(shown.totalAmount)} in total.
						</Typography>
						)}
						{shown.alreadyCharged > 0 && (
							<Typography color="text.secondary">
								{shown.alreadyCharged} already {shown.alreadyCharged === 1 ? "has" : "have"} this fee and {result ? "were" : "will be"} skipped.
							</Typography>
						)}
						{!result && existingCount > 0 && (
							<Typography color="text.secondary">
								{existingCount} {existingCount === 1 ? "class already has" : "classes already have"} this fee. The due dates saved there are kept.
							</Typography>
						)}
						{problems.map((c) => (
							<Alert key={c.schoolClassId} severity="error">
								{c.classLabel}: {c.message ?? (c.status === "CONFLICT" ? "Conflicts with an existing fee" : "Could not be applied")}
							</Alert>
						))}
					</Stack>
				)}
			</DialogContent>
			<DialogActions>
				{result ? (
					<Button variant="contained" onClick={onClose}>
						Close
					</Button>
				) : (
					<>
						<Button onClick={onClose} disabled={busy}>
							Cancel
						</Button>
						{step === "review" && (
							<Button
								onClick={() => {
									setStep("form");
									setPreview(null);
									setError(null);
								}}
								disabled={busy}
							>
								Back
							</Button>
						)}
						{step === "form" ? (
							<Button variant="contained" onClick={() => run(true)} disabled={busy || !formReady}>
								Next
							</Button>
						) : (
							<Button variant="contained" onClick={() => run(false)} disabled={busy || !canApply}>
								Apply
							</Button>
						)}
					</>
				)}
			</DialogActions>
		</Dialog>
	);
}
