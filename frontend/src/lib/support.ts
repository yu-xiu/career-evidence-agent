import { apiSend } from "./api";

export type SupportTurn = {
  role: "user" | "bot";
  text: string;
};

export type SupportAnswer = {
  answer: string;
  /** True when the assistant declined to answer and the question should go to a person. */
  escalate: boolean;
  intent: string;
};

/** Signed-in route. The assistant can read this account's plan, so it needs to know whose. */
export async function askSupport(payload: {
  question: string;
  history: SupportTurn[];
  page?: string;
}): Promise<SupportAnswer> {
  return apiSend<SupportAnswer>("POST", "/support/ask", payload);
}
