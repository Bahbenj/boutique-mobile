"use client";

import { useId, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Champ du code à 6 chiffres : clavier numérique, remplissage automatique du code
 * (autocomplete one-time-code), espaces et tirets acceptés au collage.
 */
export function CodeInput({ label = "Code à 6 chiffres", error, className, ...props }: { label?: string; error?: string } & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 \-]{6,9}"
        maxLength={9}
        required
        placeholder="123 456"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className={cn(
          "h-14 w-full rounded-2xl border border-line bg-raised px-4 text-center text-2xl font-bold tracking-[0.3em] tabular-nums outline-none placeholder:text-fg/25",
          "focus:border-accent focus:ring-4 focus:ring-accent/25 aria-[invalid=true]:border-danger",
        )}
        {...props}
      />
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-2 rounded-2xl bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
