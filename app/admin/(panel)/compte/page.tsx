import type { Metadata } from "next";
import { listMyDevices } from "@/lib/admin/mfa";
import { roleLabels, requireStaff } from "@/lib/auth";
import { AdminPage } from "@/components/admin/AdminPage";
import { MfaDevices } from "@/components/admin/settings/MfaDevices";
import { PasswordForm } from "@/components/admin/settings/PasswordForm";

export const metadata: Metadata = { title: "Mon compte" };

/** Mon compte (toute l'équipe) : double authentification et mot de passe. */
export default async function AdminAccountPage() {
  const staff = await requireStaff();
  const devices = await listMyDevices();
  return (
    <AdminPage title="Mon compte" description={`${staff.email} · ${roleLabels[staff.role]}`}>
      <div className="space-y-4">
        <MfaDevices devices={devices} />
        <PasswordForm />
      </div>
    </AdminPage>
  );
}
