"use client";
import { useMemo } from "react";
import { useAuthGuard } from "@/src/hooks/useAuthGuard";
import { getAuthToken } from "@/src/utils/authToken";

/**
 * How much data the logged-in user may see on "team" screens.
 *
 *  - "all"  : system admin roles. Backend applies no org restriction.
 *  - "org"  : roles configured with verticals (sec_roles.parent_ids), e.g.
 *             "AC Super Admin" or "Asteco Colliers Admin". Backend restricts
 *             /all endpoints to the organizations in the user's token.
 *  - "team" : everyone else with reports. Backend /team/all endpoints
 *             return the manager's team.
 *  - "self" : plain employees. Only their own records.
 *
 * Mirrors the backend: isAdminRole() in utils/rbac.util.ts, and the
 * `verticals` / `organizations` claims set at login in auth.controller.ts.
 * The backend enforces the real restriction; this only picks the endpoint.
 */
export type TeamScope = "all" | "org" | "team" | "self";

const ADMIN_ROLES = new Set(["ADMIN", "SUPER ADMIN", "SYSTEM ADMIN"]);

const normalizeRole = (role: unknown) =>
  String(role ?? "").trim().toUpperCase().replace(/[_\s]+/g, " ");

const decodeTokenClaims = (): Record<string, any> | null => {
  if (typeof window === "undefined") return null;
  const token = getAuthToken();
  if (!token) return null;
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
};

const toIdList = (value: unknown): number[] =>
  Array.isArray(value)
    ? value.map(Number).filter((n) => Number.isFinite(n) && n > 0)
    : [];

export function resolveTeamScope(
  role: unknown,
  claims: Record<string, any> | null
): TeamScope {
  const normalized = normalizeRole(claims?.role ?? role);
  if (ADMIN_ROLES.has(normalized)) return "all";
  if (toIdList(claims?.verticals).length > 0) return "org";
  if (normalized === "EMPLOYEE") return "self";
  return "team";
}

export function useTeamScope() {
  const { userInfo, isChecking } = useAuthGuard();
  const role = userInfo?.role;

  return useMemo(() => {
    const claims = isChecking ? null : decodeTokenClaims();
    const scope = resolveTeamScope(role, claims);
    return {
      scope,
      /** Can see employees beyond their own record (shows team filters). */
      canViewOthers: scope !== "self",
      /** Uses the org-scoped /all endpoints instead of /team/all. */
      usesOrgEndpoints: scope === "all" || scope === "org",
      orgIds: toIdList(claims?.organizations),
      verticalIds: toIdList(claims?.verticals),
    };
  }, [role, isChecking]);
}
