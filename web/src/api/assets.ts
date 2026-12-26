import { safeHref } from "../utils/safeUrl";
import { ApiError, apiFetch } from "./client";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

export interface AssetUploadResponse {
	reference: string;
	url: string;
}

/**
 * Separate from api/client.ts's request() - that helper always sends JSON, but a file
 * upload needs a multipart body with a browser-generated boundary (no explicit
 * Content-Type header, or the boundary is lost). Mirrors client.ts's own auth/error
 * handling otherwise.
 */
export async function uploadAsset(file: File): Promise<AssetUploadResponse> {
	const formData = new FormData();
	formData.append("file", file);

	const response = await apiFetch("/api/v1/assets", { method: "POST", body: formData });
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new ApiError(response.status, body?.error ?? `Upload failed with status ${response.status}`);
	}
	return response.json() as Promise<AssetUploadResponse>;
}

export type AssetTarget =
	| { kind: "own"; path: string }
	| { kind: "external"; href: string | null };

/**
 * Decides how a stored file reference is loaded. Relative "/uploads/..." paths and absolute URLs on our own API
 * origin whose path starts with /uploads/ need the login token ("own"); anything else is passed through untouched
 * ("external", href already limited to http(s) by safeHref). Origins are compared as parsed URLs, never by string
 * prefix, so "https://api.example.com.evil.test/uploads/x.png" is external and never gets the token.
 */
export function resolveAssetTarget(value: string): AssetTarget {
	const trimmed = value.trim();
	let parsed: URL;
	try {
		parsed = new URL(trimmed, API_BASE_URL);
	} catch {
		return { kind: "external", href: null };
	}
	if (parsed.origin === new URL(API_BASE_URL).origin && parsed.pathname.startsWith("/uploads/")) {
		return { kind: "own", path: `${parsed.pathname}${parsed.search}` };
	}
	return { kind: "external", href: safeHref(parsed.href) };
}

/** Fetches an own-origin upload with the login token; throws ApiError on failure. */
export async function fetchAssetBlob(url: string): Promise<Blob> {
	const target = resolveAssetTarget(url);
	if (target.kind !== "own") {
		throw new ApiError(400, "Not an uploaded file on this server");
	}
	const response = await apiFetch(target.path);
	if (!response.ok) {
		throw new ApiError(response.status, `Could not load file (status ${response.status})`);
	}
	return response.blob();
}

/** The path of an upload the API names only by its bare reference (the report card's logo, stamp and signature). */
export function assetPath(reference: string | null | undefined): string | null {
	return reference ? `/uploads/${reference}` : null;
}
