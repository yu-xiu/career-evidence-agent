import { ApiError } from "./api";

const BASE_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export type FeedbackPayload = {
  message: string;
  replyEmail?: string;
  page?: string;
};

/** Public route. No auth header. */
export async function sendFeedback(payload: FeedbackPayload): Promise<void> {
  const res = await fetch(`${BASE_URL}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail;
    const message =
      typeof detail === "string"
        ? detail
        : typeof detail?.message === "string"
          ? detail.message
          : "Could not send the comment.";
    throw new ApiError(message, res.status, detail);
  }
}
