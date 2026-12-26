import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import FilterListIcon from "@mui/icons-material/FilterList";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { useCan } from "../../auth/useCan";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { useBackTarget } from "../../utils/useBackTarget";
import { AddFeeDialog } from "./AddFeeDialog";
import { AdmissionFeeSettingsPanel } from "./AdmissionFeeSettingsPanel";
import { FeeCategoriesPanel } from "./FeeCategoriesPanel";
import { FeeCategoryDialog } from "./FeeCategoryDialog";
import { FeeStructuresPanel } from "./FeeStructuresPanel";

/** Setup-time fee configuration (#203) - split from the daily collection workflow, which
 * lives in FeeCollectionPage. */
export function FeesSetupPage() {
	const navigate = useNavigate();
	// Opened from the Dashboard setup card, Back returns there instead of to fee collection.
	const back = useBackTarget("/fees");
	const academicYearId = useSelectedAcademicYearId();
	const [categoriesVersion, setCategoriesVersion] = useState(0);
	const [feesVersion, setFeesVersion] = useState(0);
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [classMenuAnchor, setClassMenuAnchor] = useState<HTMLElement | null>(null);
	const [adding, setAdding] = useState<"fee" | "category" | null>(null);

	const canManageCategory = useCan("FEE_CATEGORY_MANAGE");
	// Adding a fee also assigns and invoices it. useCan takes any-of, so all three are checked separately.
	const canManageStructure = useCan("FEE_STRUCTURE_MANAGE");
	const canManageAssignment = useCan("FEE_ASSIGNMENT_MANAGE");
	const canManageInvoice = useCan("FEE_INVOICE_MANAGE");
	const canAddFee = canManageStructure && canManageAssignment && canManageInvoice;

	const categoriesChanged = () => setCategoriesVersion((v) => v + 1);

	function openAdd(what: "fee" | "category") {
		setMenuAnchor(null);
		setAdding(what);
	}

	return (
		<Stack spacing={3}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Tooltip title={back.fromDashboard ? "Back to dashboard" : "Back to fee collection"}>
					<IconButton onClick={() => navigate(back.path)} aria-label={back.fromDashboard ? "Back to dashboard" : "Back to fee collection"} sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Typography variant="h6" component="h1">
					Fee structures
				</Typography>
				{(canManageStructure || canManageCategory) && (
					<IconButton
						aria-label="Fee structure actions"
						aria-haspopup="menu"
						aria-expanded={menuAnchor !== null}
						onClick={(e) => setMenuAnchor(e.currentTarget)}
						sx={{ ml: "auto" }}
					>
						<MoreVertIcon />
					</IconButton>
				)}
				<Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
					{canManageStructure && (
						<MenuItem
							onClick={() => {
								setClassMenuAnchor(menuAnchor);
								setMenuAnchor(null);
							}}
						>
							<ListItemIcon><FilterListIcon fontSize="small" /></ListItemIcon>
							Filter by class
						</MenuItem>
					)}
					{canAddFee && (
						<MenuItem onClick={() => openAdd("fee")} disabled={academicYearId === null}>
							<ListItemIcon><AddIcon fontSize="small" /></ListItemIcon>
							Add fee
						</MenuItem>
					)}
					{canManageCategory && (
						<MenuItem onClick={() => openAdd("category")}>
							<ListItemIcon><AddIcon fontSize="small" /></ListItemIcon>
							Add category
						</MenuItem>
					)}
				</Menu>
			</Box>
			{canManageStructure && (
				<FeeStructuresPanel
					categoriesVersion={categoriesVersion}
					feesVersion={feesVersion}
					classMenuAnchor={classMenuAnchor}
					onClassMenuClose={() => setClassMenuAnchor(null)}
				/>
			)}
			{canManageCategory && <FeeCategoriesPanel version={categoriesVersion} onChanged={categoriesChanged} />}
			{/* Readable by anyone on this page; the panel itself makes it editable only with ORGANISATION_MANAGE. */}
			<AdmissionFeeSettingsPanel />

			{adding === "fee" && academicYearId !== null && (
				<AddFeeDialog academicYearId={academicYearId} onClose={() => setAdding(null)} onApplied={() => setFeesVersion((v) => v + 1)} />
			)}
			{adding === "category" && <FeeCategoryDialog category={null} onClose={() => setAdding(null)} onSaved={categoriesChanged} />}
		</Stack>
	);
}
