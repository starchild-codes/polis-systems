import { createFileRoute, Link } from "@tanstack/react-router";
import { Building2, LockKeyhole, MapPin, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { useAuth } from "@/lib/auth";
import { useZones } from "@/lib/zone-store";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Polis Systems" },
      {
        name: "description",
        content: "Your organization, operational zones, and workspace access.",
      },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { organizationName, organizationRole, profile } = useAuth();
  const zones = useZones();
  return (
    <>
      <PageHeader
        title="Workspace settings"
        description="Your organization, operating zones, and access"
      />
      <div className="page-shell max-w-5xl animate-fade-up">
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="surface-card p-5 sm:p-6">
            <Building2 className="mb-4 h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold">Organization</h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Workspace name</dt>
                <dd className="mt-1 font-medium">{organizationName || "Your organization"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Signed-in account</dt>
                <dd className="mt-1 break-words font-medium">
                  {profile?.full_name || profile?.email || "Organization member"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Your workspace role</dt>
                <dd className="mt-1 font-medium capitalize">{organizationRole || "Member"}</dd>
              </div>
            </dl>
            <p className="mt-5 border-t border-border pt-4 text-sm leading-6 text-muted-foreground">
              Organization details and access are managed by your administrator. Editing these
              settings from this page is not available yet.
            </p>
          </section>
          <section className="surface-card p-5 sm:p-6">
            <MapPin className="mb-4 h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold">Operational zones</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Zones available to tasks and collectors in this workspace.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {zones.map((zone) => (
                <span
                  key={zone.id}
                  className="rounded-lg border border-primary/15 bg-primary/5 px-3 py-2 text-sm font-medium text-primary"
                >
                  {zone.name}
                </span>
              ))}
            </div>
            {!zones.length && (
              <p className="mt-4 text-sm text-muted-foreground">
                No zones loaded. Check the Tasks or Collectors page for availability.
              </p>
            )}
          </section>
        </div>
        <section className="surface-card p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="h-5 w-5 text-primary" /> Access & communication
          </h2>
          <div className="mt-4 grid gap-5 text-sm leading-6 text-muted-foreground sm:grid-cols-2">
            <p>
              <strong className="text-foreground">Verified access.</strong> New accounts require
              approval. Your workspace role controls access to operations, and organization records
              stay scoped to your team.
            </p>
            <p>
              <strong className="text-foreground">WhatsApp updates.</strong> Assignments are sent
              explicitly from a task. Proof and review outcomes follow the configured field
              workflow. Email digests and configurable notification schedules are not available yet.
            </p>
          </div>
          <Link
            to="/demo"
            className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
          >
            <LockKeyhole className="h-4 w-4" />
            Explore the public demo
          </Link>
        </section>
      </div>
    </>
  );
}
