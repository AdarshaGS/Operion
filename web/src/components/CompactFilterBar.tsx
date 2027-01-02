import { useId, useState, type MouseEvent, type ReactNode } from "react";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Popover from "@mui/material/Popover";
import TextField from "@mui/material/TextField";
import ClearIcon from "@mui/icons-material/Clear";
import FilterListIcon from "@mui/icons-material/FilterList";
import SearchIcon from "@mui/icons-material/Search";

export interface ActiveFilter {
	/** Stable React key, usually the filter's name. */
	key: string;
	/** Describes the filter, e.g. "Status: Active". Not shown: the bar only counts applied filters. */
	label: string;
	onDelete: () => void;
}

export interface CompactFilterBarProps {
	/** Omit (together with onSearchChange) on lists that have no free-text search: the search input is then hidden. */
	searchValue?: string;
	onSearchChange?: (value: string) => void;
	/** Accessible name of the search input. */
	searchLabel?: string;
	searchPlaceholder?: string;
	/** Non-search filters currently applied; drives the count on the Filters button. */
	activeFilters: ActiveFilter[];
	/** Shows a "Clear all" button whenever a search term or any filter is active. */
	onClearAll?: () => void;
	/** Controls kept always visible, before the search input (e.g. attendance's Date). */
	startSlot?: ReactNode;
	/** Trailing content on the row, e.g. a result count. */
	endSlot?: ReactNode;
	/** The filter controls (selects, date fields). Rendered inside the Filters popover. Omit for search only: no Filters button. */
	children?: ReactNode;
	/** Search and Filters start as icons only: the search icon expands into the input, and folds back once empty. */
	iconOnly?: boolean;
	/** The Filters button expands the controls in the row, left of itself, instead of opening the popover. For one or two controls. */
	inlineFilters?: boolean;
}

/**
 * One slim row for list pages: a small search box, a Filters button (badge = number of active filters) that opens the
 * remaining controls in a popover. Applied filters are not spelled out on the page. Fully controlled; the page owns every
 * filter's state, so reset-page-on-change behaviour stays in the page.
 */
export function CompactFilterBar({
	searchValue,
	onSearchChange,
	searchLabel = "Search",
	searchPlaceholder,
	activeFilters,
	onClearAll,
	startSlot,
	endSlot,
	children,
	iconOnly = false,
	inlineFilters = false,
}: CompactFilterBarProps) {
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	const [inlineOpen, setInlineOpen] = useState(false);
	const [searchOpen, setSearchOpen] = useState(false);
	const popoverId = useId();
	const open = anchor !== null;
	const hasSearch = searchValue !== undefined && onSearchChange !== undefined;
	const hasActive = activeFilters.length > 0 || Boolean(searchValue);
	const count = activeFilters.length;
	// A search term keeps the input open, so an applied search is never hidden behind the icon.
	const searchCollapsed = iconOnly && !searchOpen && !searchValue;
	const filterButtonProps = {
		"aria-haspopup": inlineFilters ? undefined : ("dialog" as const),
		"aria-expanded": inlineFilters ? inlineOpen : open,
		"aria-controls": open ? popoverId : undefined,
		"aria-label": count > 0 ? `Filters, ${count} active` : "Filters",
		onClick: (e: MouseEvent<HTMLElement>) => (inlineFilters ? setInlineOpen((shown) => !shown) : setAnchor(e.currentTarget)),
	};

	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
				{startSlot}
				{hasSearch && searchCollapsed && (
					<IconButton aria-label={searchLabel} aria-expanded={false} onClick={() => setSearchOpen(true)}>
						<SearchIcon />
					</IconButton>
				)}
				{hasSearch && !searchCollapsed && (
					<TextField
						size="small"
						autoFocus={iconOnly}
						onFocus={() => setSearchOpen(true)}
						onBlur={() => setSearchOpen(false)}
						value={searchValue}
						onChange={(e) => onSearchChange(e.target.value)}
						placeholder={searchPlaceholder ?? searchLabel}
						// A real width, not just a flex-basis: the row's shrink-to-fit width is measured from it, and a bare
						// basis made the box grow past that measurement and push the Filters button onto a second line.
						sx={{
							width: 240,
							flexShrink: 1,
							minWidth: 140,
							...(iconOnly && {
								"@keyframes expandSearch": { from: { width: 140, opacity: 0 }, to: { width: 240, opacity: 1 } },
								animation: "expandSearch 180ms ease-out",
								"@media (prefers-reduced-motion: reduce)": { animation: "none" },
							}),
						}}
						slotProps={{
							htmlInput: { "aria-label": searchLabel },
							input: {
								startAdornment: (
									<InputAdornment position="start">
										<SearchIcon fontSize="small" />
									</InputAdornment>
								),
								endAdornment: searchValue ? (
									<InputAdornment position="end">
										<IconButton size="small" edge="end" aria-label="Clear search" onClick={() => onSearchChange("")}>
											<ClearIcon fontSize="small" />
										</IconButton>
									</InputAdornment>
								) : undefined,
							},
						}}
					/>
				)}
				{inlineFilters && inlineOpen && children}
				{children && (
					<Badge color="primary" badgeContent={count} invisible={count === 0} overlap={iconOnly ? "circular" : "rectangular"}>
						{iconOnly ? (
							<IconButton {...filterButtonProps}>
								<FilterListIcon />
							</IconButton>
						) : (
							<Button variant="outlined" color="inherit" size="small" startIcon={<FilterListIcon />} {...filterButtonProps} sx={{ height: 40 }}>
								Filters
							</Button>
						)}
					</Badge>
				)}
				{onClearAll && hasActive && (
					<Button size="small" onClick={onClearAll}>
						Clear all
					</Button>
				)}
				{/* An icon-only bar with a startSlot is already pushed right by it; a second auto margin would strand the icons mid-row. */}
				{endSlot && <Box sx={{ ml: iconOnly && startSlot ? 0 : "auto", display: "flex", alignItems: "center", gap: 1 }}>{endSlot}</Box>}
			</Box>

			<Popover
				id={popoverId}
				open={open}
				anchorEl={anchor}
				onClose={() => setAnchor(null)}
				anchorOrigin={{ vertical: "bottom", horizontal: iconOnly ? "right" : "left" }}
				transformOrigin={{ vertical: "top", horizontal: iconOnly ? "right" : "left" }}
				slotProps={{ paper: { role: "dialog", "aria-label": "Filters", sx: { mt: 0.5, p: 2, width: "min(360px, calc(100vw - 32px))" } } }}
			>
				<Box
					sx={{
						display: "grid",
						gap: 1.5,
						gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
						// Pages hand over plain TextFields; make them fill their grid cell whatever min-width they carry.
						"& > .MuiTextField-root, & > .MuiFormControl-root": { width: "100%", minWidth: 0 },
					}}
				>
					{children}
				</Box>
			</Popover>
		</Box>
	);
}
