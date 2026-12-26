import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import { listApplicantDocumentFiles, uploadApplicantDocument, verifyApplicantDocument, type ApplicantDocumentFile } from "../../api/admissions";
import { uploadAsset, resolveAssetUrl } from "../../api/assets";
import { ApiError } from "../../api/client";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { DOC_TYPES, docLabel, verificationLabel } from "./admissionStatus";

const COLORS: Record<string, "success" | "error" | "default"> = { VERIFIED: "success", REJECTED: "error", PENDING: "default" };

function errMsg(err: unknown, fallback: string) {
	return err instanceof ApiError ? err.message : fallback;
}

/** Uploaded files for one applicant: the file goes to the asset store first, then its metadata is recorded. */
export function ApplicantDocumentsTab({ applicantId, onChanged }: { applicantId: number; onChanged: () => void }) {
	const canManage = useCan("STUDENT_DOCUMENT_MANAGE");
	const stamp = useSuccessStamp();
	const [files, setFiles] = useState<ApplicantDocumentFile[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [uploadOpen, setUploadOpen] = useState(false);
	const [docType, setDocType] = useState<string>(DOC_TYPES[0]);
	const [file, setFile] = useState<File | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [rejectTarget, setRejectTarget] = useState<ApplicantDocumentFile | null>(null);
	const [reason, setReason] = useState("");
	const [rejectError, setRejectError] = useState<string | null>(null);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	const refresh = useCallback(() => {
		listApplicantDocumentFiles(applicantId)
			.then(setFiles)
			.catch((err) => setError(errMsg(err, "Failed to load documents")));
	}, [applicantId]);

	useEffect(refresh, [refresh]);

	async function handleUpload() {
		if (!file) return;
		setSubmitting(true);
		setUploadError(null);
		try {
			const asset = await uploadAsset(file);
			await uploadApplicantDocument(applicantId, { docType, fileReference: asset.reference, fileName: file.name, mimeType: file.type || null });
			setUploadOpen(false);
			setFile(null);
			stamp.show("Document uploaded");
			refresh();
			onChanged();
		} catch (err) {
			// Keep the dialog open with the chosen file; the error shows inside it.
			setUploadError(errMsg(err, "Failed to upload document"));
		} finally {
			setSubmitting(false);
		}
	}

	async function decide(doc: ApplicantDocumentFile, status: "VERIFIED" | "REJECTED", why?: string) {
		setError(null);
		setRejectError(null);
		try {
			await verifyApplicantDocument(applicantId, doc.id, status, why);
			stamp.show(status === "VERIFIED" ? "Document verified" : "Document rejected");
			setRejectTarget(null);
			setReason("");
			refresh();
			onChanged();
		} catch (err) {
			// A rejection keeps its dialog (and the typed reason) open and shows the error there.
			if (status === "REJECTED") setRejectError(errMsg(err, "Failed to update the document"));
			else setError(errMsg(err, "Failed to update the document"));
		}
	}

	return (
		<Stack spacing={2}>
			<Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
				<Typography variant="subtitle1">Uploaded documents</Typography>
				<Can anyOf={["STUDENT_DOCUMENT_MANAGE"]}>
					<Button
						size="small"
						startIcon={<AddIcon />}
						onClick={() => {
							setUploadError(null);
							setUploadOpen(true);
						}}
					>
						Upload document
					</Button>
				</Can>
			</Stack>
			{error && (
				<Alert severity="error" onClose={() => setError(null)}>
					{error}
				</Alert>
			)}
			{files && files.length === 0 && <Alert severity="info">No documents uploaded yet.</Alert>}
			{files && files.length > 0 && (
				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Type</TableCell>
								<TableCell>File</TableCell>
								<TableCell>Status</TableCell>
								<TableCell />
							</TableRow>
						</TableHead>
						<TableBody>
							{files.map((doc) => (
								<TableRow key={doc.id}>
									<TableCell>
										{docLabel(doc.docType)}
										{doc.superseded && (
											<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
												Replaced by a newer upload
											</Typography>
										)}
									</TableCell>
									<TableCell>
										{doc.fileUrl ? (
											<a href={resolveAssetUrl(doc.fileUrl)} target="_blank" rel="noreferrer">
												{doc.fileName}
											</a>
										) : (
											doc.fileName
										)}
									</TableCell>
									<TableCell>
										<Chip label={verificationLabel(doc.verificationStatus)} size="small" color={COLORS[doc.verificationStatus] ?? "default"} />
										{doc.verificationStatus === "REJECTED" && doc.rejectionReason && (
											<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
												{doc.rejectionReason}
											</Typography>
										)}
									</TableCell>
									<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
										{canManage && !doc.superseded && doc.verificationStatus === "PENDING" && (
											<>
												<Button size="small" onClick={() => decide(doc, "VERIFIED")}>
													Verify
												</Button>
												<Button size="small" color="error" onClick={() => {
														setRejectError(null);
														setRejectTarget(doc);
													}}>
													Reject
												</Button>
											</>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			)}

			<Dialog open={uploadOpen} onClose={() => setUploadOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>Upload document</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{uploadError && <Alert severity="error">{uploadError}</Alert>}
						<TextField select label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)} fullWidth>
							{DOC_TYPES.map((t) => (
								<MenuItem key={t} value={t}>
									{docLabel(t)}
								</MenuItem>
							))}
						</TextField>
						<Button variant="outlined" onClick={() => inputRef.current?.click()}>
							{file ? file.name : "Choose file (PNG, JPG, or PDF)"}
						</Button>
						<input ref={inputRef} type="file" accept="image/png,image/jpeg,application/pdf" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setUploadOpen(false)}>Cancel</Button>
					<Button variant="contained" disabled={!file || submitting} onClick={handleUpload}>
						Upload
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={rejectTarget !== null} onClose={() => setRejectTarget(null)} fullWidth maxWidth="xs">
				<DialogTitle>Reject {rejectTarget ? docLabel(rejectTarget.docType) : "document"}</DialogTitle>
				<DialogContent>
					{rejectError && (
						<Alert severity="error" sx={{ mt: 1 }}>
							{rejectError}
						</Alert>
					)}
					<TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus multiline rows={3} fullWidth sx={{ mt: 1 }} />
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setRejectTarget(null)}>Cancel</Button>
					<Button color="error" variant="contained" disabled={!reason.trim()} onClick={() => rejectTarget && decide(rejectTarget, "REJECTED", reason.trim())}>
						Reject document
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
