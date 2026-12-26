import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "../../auth/AuthContext";
import { listExternalServices } from "../../api/externalServices";
import ApartmentIcon from "@mui/icons-material/Apartment";
import BadgeIcon from "@mui/icons-material/Badge";
import BrushIcon from "@mui/icons-material/Brush";
import CableIcon from "@mui/icons-material/Cable";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import CreditCardIcon from "@mui/icons-material/CreditCard";
import DescriptionIcon from "@mui/icons-material/Description";
import DynamicFormIcon from "@mui/icons-material/DynamicForm";
import EventNoteIcon from "@mui/icons-material/EventNote";
import GroupIcon from "@mui/icons-material/Group";
import HistoryIcon from "@mui/icons-material/History";
import ImportExportIcon from "@mui/icons-material/ImportExport";
import LocationCityIcon from "@mui/icons-material/LocationCity";
import NotificationsIcon from "@mui/icons-material/Notifications";
import RuleIcon from "@mui/icons-material/Rule";
import SupportAgentIcon from "@mui/icons-material/SupportAgent";
import SecurityIcon from "@mui/icons-material/Security";
import SettingsApplicationsIcon from "@mui/icons-material/SettingsApplications";
import GavelIcon from "@mui/icons-material/Gavel";
import PrivacyTipIcon from "@mui/icons-material/PrivacyTip";
import SyncAltIcon from "@mui/icons-material/SyncAlt";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import WorkIcon from "@mui/icons-material/Work";
import WorkspacePremiumIcon from "@mui/icons-material/WorkspacePremium";
import { AcademicYearsPanel } from "./AcademicYearsPanel";
import { AuditLogsPanel } from "./AuditLogsPanel";
import { CertificateTypesPanel } from "./CertificateTypesPanel";
import Stack from "@mui/material/Stack";
import { BusinessSettingsPanel } from "./BusinessSettingsPanel";
import { SectionBackContext } from "./PanelTitle";
import { CampusesPanel } from "./CampusesPanel";
import { CustomFieldsPanel } from "./CustomFieldsPanel";
import { DepartmentsPanel } from "./DepartmentsPanel";
import { DesignationsPanel } from "./DesignationsPanel";
import { SchoolTemplatePanel } from "./SchoolTemplatePanel";
import { GlobalConfigurationsPanel } from "./GlobalConfigurationsPanel";
import { ExternalServicesPanel } from "./ExternalServicesPanel";
import { IdCardStudioPanel } from "./IdCardStudioPanel";
import { ImportsExportsPanel } from "./ImportsExportsPanel";
import { LetterFormatsPanel } from "./LetterFormatsPanel";
import { NotificationSettingsPanel } from "./NotificationSettingsPanel";
import { OrganisationBrandingPanel } from "./OrganisationBrandingPanel";
import { OrganisationProfilePanel } from "./OrganisationProfilePanel";
import { ProfileChangeRequestsPanel } from "./ProfileChangeRequestsPanel";
import { PrivacyConsolePanel } from "./PrivacyConsolePanel";
import { RegulatoryExportsPanel } from "./RegulatoryExportsPanel";
import { RolesPanel } from "./RolesPanel";
import { SupportTicketsPanel } from "./SupportTicketsPanel";
import { TransferConnectorsPanel } from "./TransferConnectorsPanel";
import { UsersPanel } from "./UsersPanel";
import { WorkingCalendarPanel } from "./WorkingCalendarPanel";

export interface SettingsSection {
	key: string;
	label: string;
	description: string;
	icon: ReactNode;
	panel: ReactNode;
	/** The panel renders its own title through PanelTitle, so SettingsSectionPage must not render a header row. */
	selfTitled?: boolean;
	/** Backend module code (e.g. "COMMUNICATION") this section depends on; the section is hidden when the module is switched off for the organisation. */
	module?: string;
	/** Hidden when the platform has enabled no third-party integration for the organisation (nothing to configure). */
	needsIntegrations?: boolean;
	/** Hidden unless the user holds at least one of these permission codes (the backend still enforces 403). */
	requiredPermissions?: string[];
}

export interface SettingsGroup {
	key: string;
	label: string;
	sections: SettingsSection[];
}

/** Single source of truth for both the Settings landing page (SettingsPage) and each
 * section's own page (SettingsSectionPage) - one list drives the grouped tile grid and
 * the /settings/:section route so the two can't drift out of sync. Sections are grouped
 * under five labeled groups (Organisation / Access & security / Configuration / Compliance / System);
 * a not-yet-built section slots into the group it belongs to as soon as it ships. */
export const SETTINGS_GROUPS: SettingsGroup[] = [
	{
		key: "organisation",
		label: "Organisation",
		sections: [
			{
				key: "profile",
				label: "Organisation profile",
				description: "Name, logo, contact, address, tax identifiers, timezone, currency, date format, and working days",
				icon: <BadgeIcon />,
				panel: (
					<Stack spacing={4}>
						<OrganisationProfilePanel />
						{/* Second panel on the page: the back arrow belongs only to the first title. */}
						<SectionBackContext.Provider value={null}>
							<BusinessSettingsPanel />
						</SectionBackContext.Provider>
					</Stack>
				),
				selfTitled: true,
			},
			{
				key: "campuses",
				label: "Campuses",
				description: "Add or manage campuses",
				icon: <LocationCityIcon />,
				panel: <CampusesPanel />,
				selfTitled: true,
			},
			{
				key: "departments",
				label: "Departments",
				description: "Manage the organisation's departments",
				icon: <ApartmentIcon />,
				panel: <DepartmentsPanel />,
				selfTitled: true,
			},
			{
				key: "designations",
				label: "Designations",
				description: "Manage staff designations",
				icon: <WorkIcon />,
				panel: <DesignationsPanel />,
				selfTitled: true,
			},
			{
				key: "school-template",
				label: "School setup template",
				description: "Pre-fill grade levels, departments, designations, roles, fee and inventory categories, and a default grading scale",
				icon: <AutoAwesomeIcon />,
				panel: <SchoolTemplatePanel />,
				selfTitled: true,
			},
		],
	},
	{
		key: "access-security",
		label: "Access & security",
		sections: [
			{
				key: "members",
				label: "Members",
				description: "Manage member accounts and role assignments",
				icon: <GroupIcon />,
				panel: <UsersPanel />,
			},
			{
				key: "roles",
				label: "Roles",
				description: "Define roles and their permissions",
				icon: <SecurityIcon />,
				panel: <RolesPanel />,
				selfTitled: true,
			},
			{
				key: "audit-logs",
				label: "Audit logs",
				description: "Who changed roles, fee records, marks, student data, and settings",
				icon: <HistoryIcon />,
				panel: <AuditLogsPanel />,
				selfTitled: true,
			},
			{
				key: "profile-change-requests",
				label: "Profile change requests",
				description: "Review self-service phone/email/photo change requests from staff and guardians",
				icon: <RuleIcon />,
				panel: <ProfileChangeRequestsPanel />,
			},
		],
	},
	{
		key: "configuration",
		label: "Configuration",
		sections: [
			{
				key: "global-configurations",
				label: "Global configurations",
				description: "Organisation-wide on/off settings, such as whether payroll needs a second approver",
				icon: <SettingsApplicationsIcon />,
				panel: <GlobalConfigurationsPanel />,
				selfTitled: true,
				requiredPermissions: ["ORGANISATION_MANAGE"],
			},
			{
				key: "academic-years",
				label: "Academic years",
				description: "Manage academic year periods",
				icon: <CalendarMonthIcon />,
				panel: <AcademicYearsPanel />,
				selfTitled: true,
			},
			{
				key: "working-calendar",
				label: "Working calendar",
				description: "Holidays, special working days, and school timings",
				icon: <EventNoteIcon />,
				panel: <WorkingCalendarPanel />,
			},
			{
				key: "branding",
				label: "Branding & documents",
				description: "Logo, stamp, signature, footer text, and numbering formats for printed documents",
				icon: <BrushIcon />,
				panel: <OrganisationBrandingPanel />,
				selfTitled: true,
			},
			{
				key: "letter-formats",
				label: "Letter formats",
				description: "Branded header/footer template for question papers and report cards",
				icon: <DescriptionIcon />,
				panel: <LetterFormatsPanel />,
			},
			{
				key: "certificate-types",
				label: "Certificate types",
				description: "Transfer, bonafide and other certificates: wording, numbering and approval rules",
				icon: <WorkspacePremiumIcon />,
				panel: <CertificateTypesPanel />,
			},
			{
				key: "id-card-studio",
				label: "ID Card Studio",
				description: "Design ID card layouts bound to live student data",
				icon: <CreditCardIcon />,
				panel: <IdCardStudioPanel />,
			},
			{
				key: "notifications",
				label: "Notifications",
				description: "Notification templates - channel credentials and who may send live under Integrations & Roles",
				icon: <NotificationsIcon />,
				panel: <NotificationSettingsPanel />,
				module: "COMMUNICATION",
			},
			{
				key: "custom-fields",
				label: "Custom fields",
				description: "Add your own extra fields to records like Student, without a code change",
				icon: <DynamicFormIcon />,
				panel: <CustomFieldsPanel />,
				selfTitled: true,
			},
		],
	},
	{
		key: "compliance",
		label: "Compliance",
		sections: [
			{
				key: "privacy",
				label: "Privacy & consent",
				description: "Track consent, and handle requests to access, correct, export or delete personal data",
				icon: <PrivacyTipIcon />,
				panel: <PrivacyConsolePanel />,
				module: "COMPLIANCE",
				requiredPermissions: ["PRIVACY_MANAGE"],
			},
			{
				key: "regulatory-exports",
				label: "Regulatory exports",
				description: "Map student or staff records onto an external reporting layout and download it as CSV",
				icon: <GavelIcon />,
				panel: <RegulatoryExportsPanel />,
				module: "COMPLIANCE",
				requiredPermissions: ["REGULATORY_EXPORT_MANAGE"],
			},
			{
				key: "transfer-connectors",
				label: "Transfer hand-offs",
				description: "Prepare and track a transferred student's record for an external system",
				icon: <SyncAltIcon />,
				panel: <TransferConnectorsPanel />,
				module: "COMPLIANCE",
				requiredPermissions: ["REGULATORY_EXPORT_MANAGE"],
			},
		],
	},
	{
		key: "system",
		label: "System",
		sections: [
			{
				key: "imports-exports",
				label: "Imports & exports",
				description: "Bulk import school data from Excel/CSV, or export existing records",
				icon: <ImportExportIcon />,
				panel: <ImportsExportsPanel />,
				selfTitled: true,
			},
			{
				key: "integrations",
				label: "Integrations & API",
				description: "Connect your own accounts for 3rd-party services like email and SMS delivery",
				icon: <CableIcon />,
				panel: <ExternalServicesPanel />,
				needsIntegrations: true,
			},
			{
				key: "support",
				label: "Support",
				description: "Report an issue to the Operion team and track its status",
				icon: <SupportAgentIcon />,
				panel: <SupportTicketsPanel />,
				selfTitled: true,
				requiredPermissions: ["ORGANISATION_MANAGE"],
			},
		],
	},
];

/** Flattened view of SETTINGS_GROUPS, for lookups that don't care about grouping (the
 * /settings/:section route). */
export const SETTINGS_SECTIONS: SettingsSection[] = SETTINGS_GROUPS.flatMap((group) => group.sections);

/** Whether the platform has enabled at least one integration for this organisation. null until known; an
 * unreadable answer (e.g. no permission, network) also stays null so the section is never hidden on a guess.
 * Kept at module level so revisiting Settings doesn't flash the section while the answer reloads. */
let lastIntegrationsAvailable: boolean | null = null;

function useIntegrationsAvailable(): boolean | null {
	const [available, setAvailable] = useState<boolean | null>(lastIntegrationsAvailable);
	useEffect(() => {
		let cancelled = false;
		listExternalServices()
			.then((services) => {
				lastIntegrationsAvailable = services.some((service) => service.enabled);
				if (!cancelled) setAvailable(lastIntegrationsAvailable);
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, []);
	return available;
}

/** SETTINGS_GROUPS minus sections whose module is switched off, that need an integration none of which is
 * enabled, or whose requiredPermissions the user holds none of (and any group left empty). */
export function useVisibleSettingsGroups(): SettingsGroup[] {
	const { isModuleEnabled, hasAnyPermission } = useAuth();
	const integrationsAvailable = useIntegrationsAvailable();
	return useMemo(
		() =>
			SETTINGS_GROUPS.map((group) => ({
				...group,
				sections: group.sections.filter(
					(section) =>
						(!section.module || isModuleEnabled(section.module)) &&
						!(section.needsIntegrations && integrationsAvailable === false) &&
						(!section.requiredPermissions || hasAnyPermission(section.requiredPermissions)),
				),
			})).filter((group) => group.sections.length > 0),
		[isModuleEnabled, hasAnyPermission, integrationsAvailable],
	);
}
