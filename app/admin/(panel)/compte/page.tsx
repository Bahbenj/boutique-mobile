import type { Metadata } from "next";
import { listMyDevices } from "@/lib/admin/mfa";
import { roleLabels, requireStaff } from "@/lib/auth";
import { AdminPage } from "@/components/admin/AdminPage";
import { MfaDevices } from "@/components/admin/settings/MfaDevices";
import { PasswordForm } from "@/components/admin/settings/PasswordForm";
import { SessionCard } from "@/components/admin/settings/SessionCard";

export const metadata: Metadata = { title: "Mon compte" };

/** Mon compte (toute l'équipe) : session (12 heures), double authentification, mot de passe. */
export default async function AdminAccountPage() {
  const staff = await requireStaff();
  const devices = await listMyDevices();
  return (
    <AdminPage title="Mon compte" description={`${staff.email} · ${roleLabels[staff.role]}`}>
      <div className="space-y-4">
        <SessionCard startedAt={staff.sessionStartedAt} expiresAt={staff.sessionExpiresAt} />
        <MfaDevices devices={devices} />
        <PasswordForm />
      </div>
    </AdminPage>
  );
}
