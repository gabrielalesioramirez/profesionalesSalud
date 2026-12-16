import { requireAdmin } from "@/lib/session";
import { getClinicSettings } from "@/lib/settings";
import { PageHeader } from "@/components/admin/page-header";
import { SettingsForm } from "@/components/admin/settings-form";
import { Card } from "@/components/ui/card";

export default async function SettingsPage() {
  await requireAdmin();
  const settings = await getClinicSettings();

  return (
    <div className="max-w-3xl">
      <PageHeader title="Configuración" description="Reglas generales de la agenda del consultorio." />
      <Card className="space-y-6 p-6 sm:p-8">
        <SettingsForm maxConcurrentPatients={settings.maxConcurrentPatients} />
        <div className="space-y-2 rounded-xl bg-sunken px-4 py-4 text-sm leading-relaxed text-muted">
          <p className="font-medium text-ink">Cómo se aplica</p>
          <p>
            Al ofrecer un horario, se cuenta cuántos pacientes ya van a estar en el consultorio en ese momento, con
            todos los profesionales. Si se llega al límite, ese horario deja de aparecer para todos los servicios y el
            paciente puede sumarse a la lista de espera.
          </p>
          <p>
            Es independiente del cupo de cada servicio (por ejemplo, un circuito grupal de 4 personas): un horario se
            ofrece solo si hay lugar en el servicio <em>y</em> en el consultorio.
          </p>
          <p>Los turnos ya reservados no se modifican si bajás el límite.</p>
        </div>
      </Card>
    </div>
  );
}
