import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssetLink } from "../components/AssetLink";
import { fetchAssetBlob } from "./assets";
import { useAssetUrl } from "./useAssetUrl";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("./client", async (orig) => ({ ...(await orig<typeof import("./client")>()), apiFetch }));

const create = vi.fn();
const revoke = vi.fn();
let counter = 0;

function ok(): Response {
	return new Response(new Blob(["x"]), { status: 200 });
}

beforeEach(() => {
	counter = 0;
	create.mockImplementation(() => `blob:test/${++counter}`);
	Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
	apiFetch.mockReset();
	apiFetch.mockImplementation(() => Promise.resolve(ok()));
});

afterEach(() => {
	cleanup();
	create.mockReset();
	revoke.mockReset();
	vi.restoreAllMocks();
});

describe("useAssetUrl", () => {
	it("fetches a relative upload through apiFetch and exposes an object URL", async () => {
		const { result } = renderHook(() => useAssetUrl("/uploads/a.png"));
		await waitFor(() => expect(result.current.src).toBe("blob:test/1"));
		expect(apiFetch).toHaveBeenCalledWith("/uploads/a.png");
	});

	it("fetches an absolute own-origin upload through apiFetch", async () => {
		const { result } = renderHook(() => useAssetUrl("http://localhost:8080/uploads/a.png"));
		await waitFor(() => expect(result.current.src).toBeDefined());
		expect(apiFetch).toHaveBeenCalledWith("/uploads/a.png");
	});

	it.each([
		"https://api.example.com.evil.test/uploads/x.png",
		"https://evil.test/uploads/x.png",
		"//evil.test/uploads/x.png",
		"http://localhost:8080@evil.test/uploads/x.png",
		"http://localhost:8081/uploads/x.png",
	])("never sends the token to %s", async (value) => {
		const { result } = renderHook(() => useAssetUrl(value));
		await waitFor(() => expect(result.current.loading).toBe(false));
		expect(apiFetch).not.toHaveBeenCalled();
		await expect(fetchAssetBlob(value)).rejects.toThrow();
		expect(apiFetch).not.toHaveBeenCalled();
	});

	it("passes an external https URL through unchanged", async () => {
		const { result } = renderHook(() => useAssetUrl("https://cdn.test/logo.png"));
		await waitFor(() => expect(result.current.src).toBe("https://cdn.test/logo.png"));
	});

	it("refuses non-http schemes", async () => {
		const { result } = renderHook(() => useAssetUrl("javascript:alert(1)"));
		await waitFor(() => expect(result.current.error).toBe(true));
		expect(result.current.src).toBeUndefined();
	});

	it("revokes the object URL on unmount", async () => {
		const { result, unmount } = renderHook(() => useAssetUrl("/uploads/a.png"));
		await waitFor(() => expect(result.current.src).toBe("blob:test/1"));
		unmount();
		expect(revoke).toHaveBeenCalledWith("blob:test/1");
	});

	it("revokes the previous object URL when the url changes", async () => {
		const { result, rerender } = renderHook(({ u }) => useAssetUrl(u), { initialProps: { u: "/uploads/a.png" } });
		await waitFor(() => expect(result.current.src).toBe("blob:test/1"));
		rerender({ u: "/uploads/b.png" });
		await waitFor(() => expect(result.current.src).toBe("blob:test/2"));
		expect(revoke).toHaveBeenCalledWith("blob:test/1");
	});

	it("ignores a late answer for a previous url", async () => {
		let resolveFirst: (r: Response) => void = () => {};
		apiFetch.mockImplementationOnce(() => new Promise<Response>((r) => (resolveFirst = r)));
		const { result, rerender } = renderHook(({ u }) => useAssetUrl(u), { initialProps: { u: "/uploads/a.png" } });
		rerender({ u: "/uploads/b.png" });
		await waitFor(() => expect(result.current.src).toBe("blob:test/1"));
		await act(async () => {
			resolveFirst(ok());
		});
		expect(create).toHaveBeenCalledTimes(1);
		expect(result.current.src).toBe("blob:test/1");
	});

	it("reports an error when the fetch fails", async () => {
		apiFetch.mockImplementation(() => Promise.resolve(new Response("no", { status: 401 })));
		const { result } = renderHook(() => useAssetUrl("/uploads/a.png"));
		await waitFor(() => expect(result.current.error).toBe(true));
	});
});

describe("AssetLink", () => {
	it("opens a tab synchronously, then points it at the blob URL", async () => {
		const win = { opener: {}, location: { href: "" }, close: vi.fn() };
		const open = vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);
		render(<AssetLink url="/uploads/a.pdf">Download</AssetLink>);
		fireEvent.click(screen.getByRole("button", { name: "Download" }));
		expect(open).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(win.location.href).toBe("blob:test/1"));
		expect(win.opener).toBeNull();
		expect(win.close).not.toHaveBeenCalled();
	});

	it("closes the tab and reports when the fetch fails", async () => {
		apiFetch.mockImplementation(() => Promise.resolve(new Response("no", { status: 401 })));
		const win = { opener: {}, location: { href: "" }, close: vi.fn() };
		vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);
		const onError = vi.fn();
		render(
			<AssetLink url="/uploads/a.pdf" onError={onError}>
				Download
			</AssetLink>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Download" }));
		await waitFor(() => expect(win.close).toHaveBeenCalled());
		expect(onError).toHaveBeenCalled();
		expect(screen.getByRole("alert")).toBeTruthy();
	});
});
