import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAccountDetail } from "@/lib/admin/accounts";
import { requireAdmin } from "@/lib/auth";
import { AccountDetail } from "@/components/admin/accounts/AccountDetail";

export const metadata: Metadata = { title: "Compte client" };

/** Fiche d'un compte client. Chaque ouverture est inscrite au journal (« consultation »). */
export default async function AdminAccountPage({ params }: PageProps<"/admin/comptes-clients/[id]">) {
  const { id } = await params;
  const staff = await requireAdmin();
  const d = await getAccountDetail(id);
  if (!d) notFound();
  return <AccountDetail d={d} canDelete={staff.role === "owner"} />;
}
