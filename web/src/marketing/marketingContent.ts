export const MODULE_GROUPS = [
	{
		group: "Overview",
		modules: [{ name: "Dashboard", description: "Overall school activity at a glance, the first screen for administrators." }],
	},
	{
		group: "Academics",
		modules: [
			{ name: "Students", description: "Student records and guardians in one register." },
			{ name: "Admissions", description: "Admission inquiries and applicants, including a public inquiry form." },
			{ name: "Academics", description: "Classes, sections, subjects, teacher assignments and the timetable." },
			{ name: "Attendance", description: "Daily student and staff attendance, with a correction trail." },
			{ name: "Examinations", description: "Marks entry and report cards computed from the marks." },
			{ name: "Library", description: "Book catalogue and borrowing records." },
			{ name: "Learning", description: "Homework, lesson plans and quizzes." },
			{ name: "Certificates", description: "Generate certificates from document templates." },
		],
	},
	{
		group: "Operations",
		modules: [
			{ name: "Fees", description: "Fee collection, demands and waivers." },
			{ name: "Transport", description: "Vehicles, drivers and routes." },
			{ name: "Communication", description: "Announcements posted once for the school." },
			{ name: "Messaging", description: "Conversations between people inside Operion." },
			{ name: "Inventory", description: "Stock and assets the school holds." },
			{ name: "Purchase", description: "Purchasing from suppliers." },
			{ name: "Sales", description: "Sales to customers from your stock, with each customer's purchase history." },
			{ name: "Reports", description: "Build and run reports across your school's data." },
		],
	},
	{
		group: "Administration",
		modules: [
			{ name: "HR", description: "Staff records, departments, designations and leave." },
			{ name: "Payroll", description: "Staff salary processing." },
			{ name: "Performance", description: "Staff KPIs and performance tracking." },
			{ name: "Members & roles", description: "Who can sign in, and what each role can see and do." },
			{ name: "Settings", description: "Campuses, academic years and school setup." },
		],
	},
	{
		group: "Portals",
		modules: [
			{ name: "Parent portal", description: "Parents sign in on the web to see their child's information and announcements." },
			{ name: "Teacher portal", description: "Teachers sign in on the web for their classes and daily work." },
		],
	},
];

export const MODULE_COUNT = MODULE_GROUPS.reduce((n, g) => n + g.modules.length, 0);

/** Modules every school gets whatever packs it picks; shown under the pricing card. */
export const ALWAYS_INCLUDED = ["Members & roles", "Settings", "Parent portal", "Teacher portal", "Admissions", "Certificates"];
