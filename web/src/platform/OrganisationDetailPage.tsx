import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import BusinessIcon from "@mui/icons-material/Business";
import CardMembershipIcon from "@mui/icons-material/CardMembership";
import ExtensionIcon from "@mui/icons-material/Extension";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import TuneIcon from "@mui/icons-material/Tune";
import {
	listOrganisationExternalServices,
	setOrganisationExternalServiceEnabled,
	type OrganisationExternalServiceResponse,
} from "./api/organisationExternalServices";
import { listOrganisationModules, setOrganisationModuleEnabled, type OrganisationModuleResponse } from "./api/organisationModules";
import { changeOrganisationStatus, getOrganisation, type OrganisationResponse } from "./api/organisations";
import { listPlans, type PlanResponse } from "./api/plans";
import { generateInvoice, listInvoices, markInvoicePaid, type PlatformInvoiceResponse } from "./api/platformInvoices";
import { PlatformApiError } from "./api/platformClient";
import { OrganisationBillingProfilePanel } from "./billing/OrganisationBillingProfilePanel";
import { createSubscription, listSubscriptions, type SubscriptionResponse } from "./api/subscriptions";
import { colors } from "../theme";
import { IconTile, SectionCard } from "../components/DashboardKit";
import { useSuccessStamp } from "../components/SuccessStampProvider";
import { PlatformPageTitle } from "./layout/PlatformPageTitle";
import { OrganisationDatabaseSection } from "./OrganisationDatabaseSection";
import { ActivityTimeline } from "./crm/ActivityTimeline";
import { ContactsSection } from "./crm/ContactsSection";
import { TasksSection } from "./crm/TasksSection";

const ORG_STATUS_COLOR: Record<string, "success" | "warning" | "error" | "default"> = {
	TRIAL: "warning",
	ACTIVE: "success",
	SUSPENDED: "error",
	ARCHIVED: "default",
};

const ALL_ORG_STATUSES = ["TRIAL", "ACTIVE", "SUSPENDED", "ARCHIVED"];

const INVOICE_STATUS_COLOR: Record<string, "success" | "default" | "warning" | "error"> = { DRAFT: "default", ISSUED: "warning", PAID: "success", CANCELLED: "error" };

function currency(amount: number): string {
	return `₹${amount.toLocaleString("en-IN")}`;
}

function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

/** Responsive grid of on/off tiles - keeps each label next to its switch instead of a full-width table. */
function ToggleGrid({ children }: { children: ReactNode }) {
	return <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>{children}</Box>;
}

function ToggleTile({ label, checked, children }: { label: string; checked: boolean; children: ReactNode }) {
	return (
		<Box
			sx={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				gap: 1,
				pl: 2,
				pr: 1,
				py: 0.5,
				borderRadius: "12px",
				border: `1px solid ${checked ? colors.accent : colors.rule}`,
				backgroundColor: checked ? colors.accentSoft : colors.paper,
			}}
		>
			<Typography variant="body2" sx={{ fontWeight: 600, color: colors.ink, minWidth: 0 }} noWrap>
				{label}
			</Typography>
			{children}
		</Box>
	);
}

type CrmSection = "contacts" | "tasks" | "activity";
const CRM_SECTION_LABEL: Record<CrmSection, string> = { contacts: "Add contact", tasks: "Add follow-up", activity: "Log activity" };

export function OrganisationDetailPage() {
	const { organisationId } = useParams<{ organisationId: string }>();
	const orgId = Number(organisationId);
	const navigate = useNavigate();
	const successStamp = useSuccessStamp();

	const [organisation, setOrganisation] = useState<OrganisationResponse | null>(null);
	const [plans, setPlans] = useState<PlanResponse[]>([]);
	const [subscriptions, setSubscriptions] = useState<SubscriptionResponse[]>([]);
	const [invoices, setInvoices] = useState<PlatformInvoiceResponse[]>([]);
	const [externalServices, setExternalServices] = useState<OrganisationExternalServiceResponse[]>([]);
	const [modules, setModules] = useState<OrganisationModuleResponse[]>([]);
	const [error, setError] = useState<string | null>(null);

	const [statusDialogOpen, setStatusDialogOpen] = useState(false);
	const [nextStatus, setNextStatus] = useState("");

	const [subDialogOpen, setSubDialogOpen] = useState(false);
	const [planId, setPlanId] = useState("");
	const [startDate, setStartDate] = useState(todayIso());

	const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false);
	const [periodStart, setPeriodStart] = useState(todayIso());
	const [periodEnd, setPeriodEnd] = useState(todayIso());
	const [dueDate, setDueDate] = useState(todayIso());
	const [invoiceAmount, setInvoiceAmount] = useState("");

	const [submitting, setSubmitting] = useState(false);

	// UX-2: Contacts / Follow-ups / Activity only show once they have data, or when opened from the "..." menu.
	const [crmCounts, setCrmCounts] = useState<Partial<Record<CrmSection, number>>>({});
	const [crmRevealed, setCrmRevealed] = useState<CrmSection[]>([]);
	const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
	const setCrmCount = (section: CrmSection, count: number) => setCrmCounts((prev) => (prev[section] === count ? prev : { ...prev, [section]: count }));
	const isCrmHidden = (section: CrmSection) => crmCounts[section] === 0 && !crmRevealed.includes(section);
	const hiddenCrm = (Object.keys(CRM_SECTION_LABEL) as CrmSection[]).filter(isCrmHidden);
	function revealCrm(section: CrmSection) {
		setCrmRevealed((prev) => [...prev, section]);
		setMoreAnchor(null);
	}

	function refresh() {
		listSubscriptions(orgId)
			.then(setSubscriptions)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load subscriptions"));
		listInvoices(orgId)
			.then(setInvoices)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load invoices"));
		listOrganisationExternalServices(orgId)
			.then(setExternalServices)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load integrations"));
		listOrganisationModules(orgId)
			.then(setModules)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load features"));
	}

	async function handleToggleModule(code: string, enabled: boolean) {
		try {
			await setOrganisationModuleEnabled(orgId, code, enabled);
			// Switching one on can switch its prerequisites on too, so reload the whole list.
			setModules(await listOrganisationModules(orgId));
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to update feature");
		}
	}

	async function handleToggleExternalService(serviceKey: string, enabled: boolean) {
		try {
			const updated = await setOrganisationExternalServiceEnabled(orgId, serviceKey, enabled);
			setExternalServices((prev) => prev.map((service) => (service.serviceKey === serviceKey ? updated : service)));
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to update integration");
		}
	}

	useEffect(() => {
		getOrganisation(orgId)
			.then(setOrganisation)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load organisation"));
		listPlans().then(setPlans).catch(() => {});
		refresh();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [orgId]);

	function planName(id: number): string {
		return plans.find((p) => p.id === id)?.name ?? `Plan #${id}`;
	}

	const activeSubscription = subscriptions.find((s) => s.status === "ACTIVE") ?? null;
	// The active plan is shown once, in the "Current plan" banner; the table lists only the others.
	const pastSubscriptions = subscriptions.filter((s) => s !== activeSubscription);

	async function handleSubscribe(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			await createSubscription(orgId, { planId: Number(planId), startDate });
			setSubDialogOpen(false);
			setPlanId("");
			refresh();
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to start subscription");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleGenerateInvoice(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			const amount = Number(invoiceAmount);
			if (!(amount > 0)) {
				setError("Enter an invoice amount greater than zero");
				return;
			}
			const draft = await generateInvoice(orgId, { periodStart, periodEnd, dueDate, amount });
			setInvoiceDialogOpen(false);
			setInvoiceAmount("");
			navigate(`/platform/invoices/${draft.id}`);
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to generate invoice");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleMarkPaid(id: number) {
		try {
			await markInvoicePaid(id);
			successStamp.show("Invoice marked paid");
			refresh();
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to mark invoice paid");
		}
	}

	async function handleChangeStatus(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			const updated = await changeOrganisationStatus(orgId, nextStatus);
			setOrganisation(updated);
			setStatusDialogOpen(false);
			setNextStatus("");
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to change organisation status");
		} finally {
			setSubmitting(false);
		}
	}

	const availableTransitions = organisation ? ALL_ORG_STATUSES.filter((status) => status !== organisation.status) : [];

	return (
		<Stack spacing={3}>
			<Box>
				<Box sx={{ mb: 1.5 }}>
					<PlatformPageTitle
						title={organisation?.name ?? "—"}
						backTo="/platform/organisations"
						backLabel="Back to organisations"
						adornment={organisation && <Chip label={organisation.status} size="small" color={ORG_STATUS_COLOR[organisation.status] ?? "default"} />}
					/>
				</Box>
				<Paper sx={{ p: { xs: 2.5, md: 3 }, background: colors.heroBg, border: `1px solid ${colors.rule}` }}>
					<Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 2 }}>
						<Stack direction="row" sx={{ alignItems: "center", gap: 2, minWidth: 0 }}>
							<IconTile icon={<BusinessIcon />} tint="violet" size={56} />
							<Box sx={{ minWidth: 0 }}>
								<Typography variant="body2" sx={{ color: colors.inkSoft }}>
									{organisation?.legalName} · slug: {organisation?.slug}
								</Typography>
							</Box>
						</Stack>
						{availableTransitions.length > 0 && (
							<Button variant="outlined" onClick={() => setStatusDialogOpen(true)} sx={{ flexShrink: 0, backgroundColor: colors.paperRaised }}>
								Change status
							</Button>
						)}
					</Stack>
				</Paper>
			</Box>

			{error && <Alert severity="error">{error}</Alert>}

			<SectionCard
				title="Subscription"
				icon={<CardMembershipIcon fontSize="small" />}
				tint="violet"
				headerExtra={
					<Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setSubDialogOpen(true)} disabled={plans.length === 0}>
						Start subscription
					</Button>
				}
			>
				<Stack spacing={2}>
					{plans.length === 0 && <Alert severity="info">No plans exist yet — add one under Plans first.</Alert>}

					{activeSubscription && (
						<Box sx={{ borderRadius: "12px", p: 2, backgroundColor: colors.tintViolet }}>
							<Typography variant="overline" sx={{ color: colors.accent, fontSize: "0.65rem", fontWeight: 700 }}>
								Current plan
							</Typography>
							<Typography variant="h6">
								{planName(activeSubscription.planId)} — {currency(activeSubscription.pricePerStudentPerYear)}/student/year
							</Typography>
							<Typography variant="body2" color="text.secondary">
								Since {activeSubscription.startDate}
							</Typography>
						</Box>
					)}

					{pastSubscriptions.length > 0 && (
						<Typography variant="overline" sx={{ color: colors.inkSoft }}>
							Previous subscriptions
						</Typography>
					)}
					{pastSubscriptions.length > 0 && (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Plan</TableCell>
										<TableCell>Price / student / year</TableCell>
										<TableCell>Start</TableCell>
										<TableCell>End</TableCell>
										<TableCell>Status</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{pastSubscriptions.map((sub) => (
										<TableRow key={sub.id}>
											<TableCell>{planName(sub.planId)}</TableCell>
											<TableCell>{currency(sub.pricePerStudentPerYear)}</TableCell>
											<TableCell>{sub.startDate}</TableCell>
											<TableCell>{sub.endDate ?? "—"}</TableCell>
											<TableCell>
												<Chip label={sub.status} size="small" color={sub.status === "ACTIVE" ? "success" : "default"} />
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</SectionCard>

			<OrganisationBillingProfilePanel organisationId={orgId} />

			<SectionCard
				title="Invoices"
				icon={<ReceiptLongIcon fontSize="small" />}
				tint="orange"
				headerExtra={
					<Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setInvoiceDialogOpen(true)} disabled={!activeSubscription}>
						Generate invoice
					</Button>
				}
			>
				<Stack spacing={2}>
					{!activeSubscription && <Alert severity="info">Start a subscription before generating an invoice.</Alert>}
					{invoices.length === 0 && <Alert severity="info">No invoices generated yet.</Alert>}

					{invoices.length > 0 && (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Number</TableCell>
										<TableCell>Period</TableCell>
										<TableCell>Students billed</TableCell>
										<TableCell>Amount</TableCell>
										<TableCell>Due date</TableCell>
										<TableCell>Status</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{invoices.map((invoice) => (
										<TableRow key={invoice.id}>
											<TableCell>
												<Link component={RouterLink} to={`/platform/invoices/${invoice.id}`}>
													{invoice.invoiceNumber ?? "Draft"}
												</Link>
											</TableCell>
											<TableCell>
												{invoice.periodStart} → {invoice.periodEnd}
											</TableCell>
											<TableCell>{invoice.studentCountAtBilling}</TableCell>
											<TableCell>{currency(invoice.amount)}</TableCell>
											<TableCell>{invoice.dueDate}</TableCell>
											<TableCell>
												<Chip label={invoice.documentType === "CREDIT_NOTE" ? `Credit note · ${invoice.status}` : invoice.status} size="small" color={INVOICE_STATUS_COLOR[invoice.status] ?? "default"} />
											</TableCell>
											<TableCell>
												{invoice.status === "ISSUED" && invoice.documentType !== "CREDIT_NOTE" && (
													<Button size="small" onClick={() => handleMarkPaid(invoice.id)}>
														Mark paid
													</Button>
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</SectionCard>

			<SectionCard title="Features" icon={<TuneIcon fontSize="small" />} tint="green">
				<Stack spacing={2}>
					<Typography variant="body2" color="text.secondary">
						Switch a feature off to remove it from this organisation's menus, dashboard and mobile app, and to block its API.
						Nothing is deleted - switching it back on restores access exactly as it was. Users still need the matching
						permission to see a feature that is on.
					</Typography>
					{modules.length > 0 && (
						<ToggleGrid>
							{modules.map((module) => (
								<ToggleTile key={module.code} label={module.label} checked={module.enabled}>
									<Switch
										checked={module.enabled}
										onChange={(e) => handleToggleModule(module.code, e.target.checked)}
										slotProps={{ input: { "aria-label": `${module.label} enabled` } }}
									/>
								</ToggleTile>
							))}
						</ToggleGrid>
					)}
				</Stack>
			</SectionCard>

			<SectionCard title="Integrations" icon={<ExtensionIcon fontSize="small" />} tint="blue">
				<Stack spacing={2}>
					<Typography variant="body2" color="text.secondary">
						Grants this organisation access to configure its own credentials from its own Settings — the platform never
						sees the values it enters.
					</Typography>

					{externalServices.length === 0 && <Alert severity="info">No integrations available yet.</Alert>}

					{externalServices.length > 0 && (
						<ToggleGrid>
							{externalServices.map((service) => (
								<ToggleTile key={service.serviceKey} label={service.displayName} checked={service.enabled}>
									<Switch
										checked={service.enabled}
										onChange={(e) => handleToggleExternalService(service.serviceKey, e.target.checked)}
										slotProps={{ input: { "aria-label": `${service.displayName} enabled` } }}
									/>
								</ToggleTile>
							))}
						</ToggleGrid>
					)}
				</Stack>
			</SectionCard>

			<OrganisationDatabaseSection orgId={orgId} />

			{hiddenCrm.length > 0 && (
				<Box sx={{ display: "flex", justifyContent: "flex-end" }}>
					<Tooltip title="More sections">
						<IconButton aria-label="More sections" onClick={(e) => setMoreAnchor(e.currentTarget)}>
							<MoreHorizIcon />
						</IconButton>
					</Tooltip>
					<Menu anchorEl={moreAnchor} open={moreAnchor !== null} onClose={() => setMoreAnchor(null)}>
						{hiddenCrm.map((section) => (
							<MenuItem key={section} onClick={() => revealCrm(section)}>
								{CRM_SECTION_LABEL[section]}
							</MenuItem>
						))}
					</Menu>
				</Box>
			)}
			{/* Always mounted so each section can load and report whether it has data; empty ones stay hidden until opened from the menu. */}
			<Box sx={{ display: isCrmHidden("contacts") ? "none" : "block" }}>
				<ContactsSection owner={{ organisationId: orgId }} onChange={(list) => setCrmCount("contacts", list.length)} />
			</Box>
			<Box sx={{ display: isCrmHidden("tasks") ? "none" : "block" }}>
				<TasksSection owner={{ organisationId: orgId }} onCountChange={(n) => setCrmCount("tasks", n)} />
			</Box>
			<Box sx={{ display: isCrmHidden("activity") ? "none" : "block" }}>
				<ActivityTimeline owner={{ organisationId: orgId }} onCountChange={(n) => setCrmCount("activity", n)} />
			</Box>

			<Dialog open={subDialogOpen} onClose={() => setSubDialogOpen(false)} component="form" onSubmit={handleSubscribe} fullWidth maxWidth="xs">
				<DialogTitle>Start subscription</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)} required fullWidth>
							{plans.map((plan) => (
								<MenuItem key={plan.id} value={plan.id}>
									{plan.name} — {currency(plan.pricePerStudentPerYear)}/student/year
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Start date"
							type="date"
							value={startDate}
							onChange={(e) => setStartDate(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setSubDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !planId}>
						Start
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog
				open={invoiceDialogOpen}
				onClose={() => setInvoiceDialogOpen(false)}
				component="form"
				onSubmit={handleGenerateInvoice}
				fullWidth
				maxWidth="xs"
			>
				<DialogTitle>Generate invoice</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField
							label="Period start"
							type="date"
							value={periodStart}
							onChange={(e) => setPeriodStart(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField
							label="Period end"
							type="date"
							value={periodEnd}
							onChange={(e) => setPeriodEnd(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField
							label="Due date"
							type="date"
							value={dueDate}
							onChange={(e) => setDueDate(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField
							label="Amount (before GST)"
							helperText="Enter the amount before GST. A draft is created; GST is added when you review it."
							type="number"
							required
							value={invoiceAmount}
							onChange={(e) => setInvoiceAmount(e.target.value)}
							slotProps={{ htmlInput: { min: 0.01, step: "0.01" } }}
														fullWidth
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setInvoiceDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						Generate
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog
				open={statusDialogOpen}
				onClose={() => setStatusDialogOpen(false)}
				component="form"
				onSubmit={handleChangeStatus}
				fullWidth
				maxWidth="xs"
			>
				<DialogTitle>Change status</DialogTitle>
				<DialogContent>
					<TextField
						select
						label="New status"
						value={nextStatus}
						onChange={(e) => setNextStatus(e.target.value)}
						required
						fullWidth
						sx={{ mt: 1 }}
					>
						{availableTransitions.map((status) => (
							<MenuItem key={status} value={status}>
								{status}
							</MenuItem>
						))}
					</TextField>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setStatusDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !nextStatus}>
						Confirm
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
