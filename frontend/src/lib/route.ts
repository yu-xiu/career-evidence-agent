import type { Page } from "../types";

/** One screen in the URL. Analysis results add the run id so Back returns to the form. */
export type AppRoute = {
  page: Page;
  analysisId?: string;
  featureSlug?: string;
  /** Interview practice prepared for one Applied row. */
  applicationId?: string;
};

const PAGE_PATH: Record<Page, string> = {
  landing: "/",
  features: "/features",
  pricing: "/pricing",
  terms: "/terms",
  privacy: "/privacy",
  contact: "/contact",
  account: "/account",
  analysis: "/analysis",
  interview: "/interview",
  memory: "/experience",
  applied: "/applied",
};

const PATH_PAGE = new Map<string, Page>(
  (Object.entries(PAGE_PATH) as [Page, string][]).map(([page, path]) => [path, page]),
);

export function isPublicPage(page: Page): boolean {
  return (
    page === "landing" ||
    page === "features" ||
    page === "pricing" ||
    page === "terms" ||
    page === "privacy" ||
    page === "contact"
  );
}

export function parsePath(pathname: string): AppRoute {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return { page: "landing" };
  if (parts[0] === "analysis" && parts.length === 2) {
    return { page: "analysis", analysisId: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === "features" && parts.length === 2) {
    return { page: "features", featureSlug: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === "interview" && parts.length === 2) {
    return { page: "interview", applicationId: decodeURIComponent(parts[1]) };
  }
  const page = PATH_PAGE.get(`/${parts[0]}`);
  if (page && parts.length === 1) return { page };
  return { page: "landing" };
}

export function pathFor(route: AppRoute): string {
  if (route.page === "analysis" && route.analysisId) {
    return `/analysis/${encodeURIComponent(route.analysisId)}`;
  }
  if (route.page === "features" && route.featureSlug) {
    return `/features/${encodeURIComponent(route.featureSlug)}`;
  }
  if (route.page === "interview" && route.applicationId) {
    return `/interview/${encodeURIComponent(route.applicationId)}`;
  }
  return PAGE_PATH[route.page];
}

export function readRoute(): AppRoute {
  return parsePath(window.location.pathname);
}
