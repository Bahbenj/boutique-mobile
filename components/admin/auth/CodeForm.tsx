"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { verifyLoginCode, type CodeState } from "@/app/admin/mfa-actions";
import { Button } from "@/components/ui/Button";
import { CodeInput } from "./CodeInput";

/** Connexion, étape 2 : le code affiché par l'application d'authentification. */
export function CodeForm() {
  const next = useSearchParams().get("next") ?? "";
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyLoginCode, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <CodeInput autoFocus error={state.error} disabled={state.locked} />
      <Button type="submit" size="lg" className="w-full" disabled={pending || state.locked}>
        {pending ? "Vérification…" : "Valider"}
      </Button>
    </form>
  );
}
