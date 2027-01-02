import { useEffect, useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { type FeeCategoryResponse, listFeeCategories } from "../../api/feeCategories";
import { listFeeStructureGroups, type FeeStructureGroupResponse } from "../../api/feeStructureGroups";
import { listFeeStructures, type FeeStructureResponse } from "../../api/feeStructures";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { useCampusFiltered, useSelectedCampusId } from "../../layout/selectedCampus";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { useSchoolClassLabel } from "../../utils/useSchoolClassLabel";
import { currency } from "./money";

/** "Everyone / Class / Student"; older lines have no audience, so say how they get charged instead. */
function appliesToLabel(structure: FeeStructureResponse, category: FeeCategoryResponse | undefined): string {
	switch (structure.appliesTo) {
		case "EVERYONE":
			return "Everyone";
		case "CLASS":
			return "Class";
		case "STUDENT":
			return "Student";
		default:
			if (category?.categoryType === "HOSTEL") return "Students given a bed";
			return category?.requiredAtAdmission ? "At admission" : "Assigned manually";
	}
}

/** "ACTIVE" -> "Active", "PARTLY_PAID" -> "Partly paid". */
function statusLabel(status: string): string {
	const text = status.toLowerCase().replace(/_/g, " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function dueLabel(structure: FeeStructureResponse): string {
	if (structure.installments.length === 1) return structure.installments[0].dueDate;
	return `${structure.installments.length} installments`;
}

interface FeeStructuresPanelProps {
	/** Changes when categories or fees are saved elsewhere on the page, so they show here at once. */
	categoriesVersion: number;
	feesVersion: number;
	/** Where the class list opens (the page's menu button); null while it is closed. */
	classMenuAnchor: HTMLElement | null;
	onClassMenuClose: () => void;
}

/** One class's fees, for the academic year and campus picked in the top bar. */
export function FeeStructuresPanel({ categoriesVersion, feesVersion, classMenuAnchor, onClassMenuClose }: FeeStructuresPanelProps) {
	const [classes, setClasses] = useState<SchoolClassResponse[]>([]);
	const [categories, setCategories] = useState<FeeCategoryResponse[]>([]);
	const [schoolClassId, setSchoolClassId] = useState<number | null>(null);
	const [group, setGroup] = useState<FeeStructureGroupResponse | null | undefined>(undefined);
	const [structures, setStructures] = useState<FeeStructureResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const classLabel = useSchoolClassLabel();

	useEffect(() => {
		listSchoolClasses().then(setClasses).catch(() => {});
	}, []);

	useEffect(() => {
		listFeeCategories().then(setCategories).catch(() => {});
	}, [categoriesVersion]);

	const selectedCampusId = useSelectedCampusId();
	const academicYearId = useSelectedAcademicYearId();
	const yearClasses = useMemo(() => classes.filter((c) => c.academicYearId === academicYearId), [classes, academicYearId]);
	const campusYearClasses = useCampusFiltered(yearClasses);
	const schoolClass = campusYearClasses.find((c) => c.id === schoolClassId);

	// Starts on the first class so the page opens showing fees; a class from another campus or year gives way to it.
	useEffect(() => {
		if (!schoolClass) setSchoolClassId(campusYearClasses[0]?.id ?? null);
	}, [campusYearClasses, schoolClass]);

	function refreshGroup() {
		if (academicYearId === null || !schoolClass) {
			setGroup(undefined);
			setStructures([]);
			return;
		}
		listFeeStructureGroups(academicYearId, schoolClass.id)
			.then((groups) => setGroup(groups[0] ?? null))
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load fee structure"));
	}

	useEffect(refreshGroup, [academicYearId, schoolClass, feesVersion]);

	function refreshStructures() {
		if (!group) {
			setStructures([]);
			return;
		}
		listFeeStructures(group.id)
			.then(setStructures)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load fee structure lines"));
	}

	useEffect(refreshStructures, [group]);

	function categoryName(id: number): string {
		return categories.find((c) => c.id === id)?.name ?? `#${id}`;
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				{schoolClass && <Typography variant="h6">{classLabel(schoolClass)}</Typography>}

				{academicYearId !== null && classes.length > 0 && campusYearClasses.length === 0 && (
					<Alert severity="info">
						{selectedCampusId !== null && yearClasses.length > 0 ? "No classes in the selected campus." : "No classes in the selected academic year."}
					</Alert>
				)}

				{error && <Alert severity="error">{error}</Alert>}

				{schoolClass && (
					<TableContainer>
						<Table size="small" aria-label="Class fees">
							<TableHead>
								<TableRow>
									<TableCell>Fee</TableCell>
									<TableCell>Amount</TableCell>
									<TableCell>Due</TableCell>
									<TableCell>Applies to</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{structures.map((structure) => (
									<TableRow key={structure.id}>
										<TableCell>
											{categoryName(structure.feeCategoryId)}
											{structure.status !== "ACTIVE" && <Chip label={statusLabel(structure.status)} size="small" sx={{ ml: 1 }} />}
										</TableCell>
										<TableCell>{currency(structure.amount)}</TableCell>
										<TableCell>{dueLabel(structure)}</TableCell>
										<TableCell>{appliesToLabel(structure, categories.find((c) => c.id === structure.feeCategoryId))}</TableCell>
									</TableRow>
								))}
								{structures.length === 0 && group !== undefined && (
									<TableRow>
										<TableCell colSpan={4}>No fees for this class yet.</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>

			<Menu
				anchorEl={classMenuAnchor}
				open={classMenuAnchor !== null}
				onClose={onClassMenuClose}
				slotProps={{ list: { "aria-label": "Classes" }, paper: { sx: { maxHeight: 400 } } }}
			>
				{campusYearClasses.length === 0 && <MenuItem disabled>No classes to show</MenuItem>}
				{campusYearClasses.map((option) => (
					<MenuItem
						key={option.id}
						selected={option.id === schoolClass?.id}
						onClick={() => {
							setSchoolClassId(option.id);
							onClassMenuClose();
						}}
					>
						{classLabel(option)}
					</MenuItem>
				))}
			</Menu>
		</Paper>
	);
}
