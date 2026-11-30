export type AdminAccess = "ALLOWED" | "NOT_FOUND" | "SETUP_TWO_FACTOR";

/**
 * Who may open the admin. A session of an account with a second factor only exists once the code
 * was given (or on a trusted device), so the account flag is enough.
 */
export function adminAccess(user: { role?: string | null; twoFactorEnabled?: boolean | null } | null | undefined): AdminAccess {
  if (user?.role !== "ADMIN") return "NOT_FOUND";
  return user.twoFactorEnabled ? "ALLOWED" : "SETUP_TWO_FACTOR";
}
