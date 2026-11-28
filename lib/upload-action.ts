"use server";

import { getAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Envoi d'une photo (déjà compressée dans le navigateur) vers Supabase Storage,
 * PAR LE SERVEUR, avec la session de la personne : les cookies de session
 * restent HttpOnly (illisibles par le JavaScript de la page) et les règles du
 * bucket s'appliquent comme avant (admin avec double authentification pour
 * products/ et categories/ ; client pour son dossier reviews/<son id>/, 20 photos
 * par jour).
 */

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg" };

export type UploadResult = { ok: true; url: string } | { ok: false; error: string };

export async function uploadPhoto(formData: FormData): Promise<UploadResult> {
  const file = formData.get("file");
  const folder = String(formData.get("folder") ?? "");
  if (!(file instanceof File) || !TYPES[file.type]) return { ok: false, error: "Photo non reconnue : réessayez avec une photo JPEG." };
  if (file.size > MAX_BYTES) return { ok: false, error: "Photo trop lourde après compression (3 Mo au plus)." };

  const supabase = await createClient();
  if (folder === "products" || folder === "categories") {
    if (!(await getAdmin())) return { ok: false, error: "Accès refusé : reconnectez-vous." };
  } else {
    const { data } = await supabase.auth.getClaims();
    const uid = data?.claims?.sub;
    if (!uid || folder !== `reviews/${uid}`) return { ok: false, error: "Connectez-vous pour ajouter une photo." };
  }

  const path = `${folder}/${crypto.randomUUID()}.${TYPES[file.type]}`;
  const { error } = await supabase.storage.from("catalog").upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (error) {
    if (/row-level security|unauthorized|403/i.test(error.message)) {
      return {
        ok: false,
        error: folder.startsWith("reviews/") ? "Envoi refusé : 20 photos par jour au plus. Réessayez demain, ou reconnectez-vous." : "Accès refusé : reconnectez-vous.",
      };
    }
    console.error("[supabase] envoi de photo", { message: error.message });
    return { ok: false, error: "La photo n'a pas été envoyée. Vérifiez la connexion et réessayez." };
  }
  return { ok: true, url: supabase.storage.from("catalog").getPublicUrl(path).data.publicUrl };
}

/** Photo envoyée pendant l'édition d'un produit puis retirée avant d'enregistrer : effacée tout de suite (admin). */
export async function discardUploadedPhoto(url: string): Promise<void> {
  if (!(await getAdmin())) return;
  const path = decodeURIComponent(String(url).split("/storage/v1/object/public/catalog/")[1] ?? "");
  if (!/^(products|categories)\/[\w-]+\.(webp|jpg)$/.test(path)) return;
  const supabase = await createClient();
  await supabase.storage.from("catalog").remove([path]);
}
