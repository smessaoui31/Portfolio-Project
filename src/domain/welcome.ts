/** The home page title: the brothers greet you, by your first name when they know it. */
export function greeting(firstName: string | null | undefined): string {
  const name = firstName?.trim();
  return name ? `Salut ${name}, c'est les frères.` : "Salut, c'est les frères.";
}
