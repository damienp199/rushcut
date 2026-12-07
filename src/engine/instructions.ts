import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Les instructions éditoriales données à Claude, une par usage, dans instructions/<nom>.md : relues à chaque appel,
 * pour qu'une modification compte tout de suite. Le format de réponse reste dans le code, qui le lit.
 */
export const instructions = (repoRoot: string, name: "montage" | "chat" | "publication" | "avis"): string => readFileSync(join(repoRoot, "instructions", `${name}.md`), "utf8").trim();
