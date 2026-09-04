import { supabase } from "./supabase";

const BASE_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  /** Raw `detail` from the API. An object when a route has more to say than one sentence. */
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function authHeader(accessToken?: string): Promise<Record<string, string>> {
  const token = accessToken ?? (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new ApiError("Sign in to continue.", 401);
  return { Authorization: `Bearer ${token}` };
}

async function unwrap<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    const message =
      typeof detail === "string"
        ? detail
        : typeof detail?.message === "string"
          ? detail.message
          : "Request failed.";
    throw new ApiError(message, response.status, detail);
  }
  return body as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { headers: await authHeader() });
  return unwrap<T>(res);
}

export async function apiSend<T>(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  accessToken?: string,
): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { ...(await authHeader(accessToken)), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return unwrap<T>(res);
}

export async function apiUpload<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  return upload<T>(path, form);
}

/** Several files under one field name, which FastAPI reads as `list[UploadFile]`. */
export async function apiUploadMany<T>(path: string, field: string, files: File[]): Promise<T> {
  const form = new FormData();
  for (const file of files) form.append(field, file);
  return upload<T>(path, form);
}

async function upload<T>(path: string, form: FormData): Promise<T> {
  // No Content-Type here on purpose. The browser sets it with the multipart boundary.
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: await authHeader(),
    body: form,
  });
  return unwrap<T>(res);
}
