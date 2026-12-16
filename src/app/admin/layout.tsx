import Link from "next/link";
import { clinicConfig } from "@/config/clinic";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@/lib/db";
import { logout } from "@/actions/auth";
import { AdminNav, type NavItem } from "@/components/admin/admin-nav";

export const metadata = { title: "Panel" };
export const dynamic = "force-dynamic";

const baseItems: NavItem[] = [
  { href: "/admin", label: "Agenda" },
  { href: "/admin/lista-espera", label: "Lista de espera" },
  { href: "/admin/servicios", label: "Servicios" },
  { href: "/admin/profesionales", label: "Profesionales y horarios" },
  { href: "/admin/coberturas", label: "Coberturas" },
  { href: "/admin/galeria", label: "Galería" },
  { href: "/admin/configuracion", label: "Configuración" },
  { href: "/admin/auditoria", label: "Auditoría" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin("/admin");
  const waiting = await prisma.waitlistEntry.count({ where: { status: { in: ["OPEN", "NOTIFIED"] } } });
  const items = baseItems.map((i) => (i.href === "/admin/lista-espera" ? { ...i, badge: waiting } : i));

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:border-b-0 lg:border-r">
        <div className="flex h-full flex-col gap-6 p-4 lg:p-5">
          <div className="flex items-center justify-between lg:block">
            <Link href="/" className="font-serif text-xl">
              {clinicConfig.name}
            </Link>
            <p className="text-xs text-muted lg:mt-1">Panel de administración</p>
          </div>
          <AdminNav items={items} />
          <div className="mt-auto hidden border-t border-line pt-4 text-sm lg:block">
            <p className="font-medium">{user.name}</p>
            <p className="text-xs text-muted">{user.professional ? user.professional.name : "Administración"}</p>
            <div className="mt-3 flex gap-3 text-muted">
              <Link href="/" className="hover:text-ink">
                Ver sitio
              </Link>
              <form action={logout}>
                <button className="hover:text-ink">Salir</button>
              </form>
            </div>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-10">{children}</main>
    </div>
  );
}
