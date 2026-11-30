export type AdminAccess = "ALLOWED" | "NOT_FOUND" | "SETUP_TWO_FACTOR";

/**
 * Who may open the admin. New sessions of an account with a second factor only exist once the code
 * was given (or on a trusted device), and turning the second factor on signs the other devices out
 * (TwoFactorSetup), so the account flag is enough.
 */
export function adminAccess(user: { role?: string | null; twoFactorEnabled?: boolean | null } | null | undefined): AdminAccess {
  if (user?.role !== "ADMIN") return "NOT_FOUND";
  return user.twoFactorEnabled ? "ALLOWED" : "SETUP_TWO_FACTOR";
}
