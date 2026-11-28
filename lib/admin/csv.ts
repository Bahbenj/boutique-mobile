/**
 * CSV au format Excel français : séparateur « ; », BOM UTF-8, lignes CRLF.
 * Cellule : guillemets échappés et formules neutralisées (une valeur saisie par
 * un client commençant par = + - @ ne doit jamais s'exécuter dans Excel).
 */
export function csvCell(value: string | number | boolean | null | undefined) {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "oui" : "non";
  if (typeof value === "number") return String(value).replace(".", ",");
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const toCsv = (rows: (string | number | boolean | null | undefined)[][]) => "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n");
