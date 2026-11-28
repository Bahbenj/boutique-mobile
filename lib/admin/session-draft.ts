"use client";

/**
 * Brouillon local avant la fin de la session admin (12 heures) : les champs des
 * formulaires de la page sont copiés dans le navigateur (localStorage, cet
 * appareil seulement), puis proposés à la reconnexion. Rien n'est envoyé au
 * serveur. Mots de passe et codes ne sont jamais copiés. Gardé 24 heures.
 */

type FieldValue = { key: string; value?: string; checked?: boolean };
export type SessionDraft = { path: string; savedAt: number; fields: FieldValue[] };

const PREFIX = "admin-session-draft:";
const MAX_AGE = 24 * 3600_000;
const SKIP = new Set(["password", "hidden", "file", "submit", "button", "reset", "image"]);

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function controls(root: ParentNode) {
  return [...root.querySelectorAll<Control>("main input, main textarea, main select")].filter((el) => {
    if (el instanceof HTMLInputElement && (SKIP.has(el.type) || el.autocomplete === "one-time-code")) return false;
    return !el.disabled && !el.closest("[data-no-draft]");
  });
}

/** Clé stable d'un champ : name, sinon libellé, sinon position (même page, même ordre). */
function keyOf(el: Control, i: number) {
  const label = el.labels?.[0]?.textContent?.trim() || el.getAttribute("aria-label") || "";
  return `${el.name || label || el.id}#${i}`;
}

export function saveSessionDraft(path = location.pathname): boolean {
  const fields: FieldValue[] = controls(document).map((el, i) =>
    el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") ? { key: keyOf(el, i), checked: el.checked } : { key: keyOf(el, i), value: el.value },
  );
  if (!fields.some((f) => f.value || f.checked)) return false;
  try {
    localStorage.setItem(PREFIX + path, JSON.stringify({ path, savedAt: Date.now(), fields } satisfies SessionDraft));
    return true;
  } catch {
    return false; // stockage plein ou interdit : la déconnexion a lieu quand même
  }
}

export function readSessionDraft(path: string): SessionDraft | null {
  try {
    const raw = localStorage.getItem(PREFIX + path);
    const d = raw ? (JSON.parse(raw) as SessionDraft) : null;
    if (!d || Date.now() - d.savedAt > MAX_AGE) {
      localStorage.removeItem(PREFIX + path);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

export const clearSessionDraft = (path: string) => {
  try {
    localStorage.removeItem(PREFIX + path);
  } catch {}
};

/** Remplit les champs (y compris ceux pilotés par React : setter natif puis évènements). */
export function restoreSessionDraft(d: SessionDraft): number {
  const byKey = new Map(d.fields.map((f) => [f.key, f]));
  let n = 0;
  controls(document).forEach((el, i) => {
    const f = byKey.get(keyOf(el, i));
    if (!f) return;
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      if (f.checked !== undefined && el.checked !== f.checked) {
        el.click();
        n++;
      }
      return;
    }
    if (f.value === undefined || el.value === f.value) return;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, f.value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    n++;
  });
  clearSessionDraft(d.path);
  return n;
}
