import Link from "next/link";
import { Card } from "@/components/ui/card";
import { confirmWaitlistEntry } from "@/lib/waitlist";

export const metadata = { title: "Confirmar lista de espera" };
export const dynamic = "force-dynamic";

export default async function ConfirmWaitlistPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const ok = await confirmWaitlistEntry(token);
  return (
    <div className="container-page flex justify-center py-14 sm:py-20">
      <Card className="w-full max-w-md p-7 sm:p-9">
        <h1 className="text-3xl">{ok ? "¡Lugar confirmado!" : "El enlace no es válido"}</h1>
        <p className="mt-2 text-[15px] text-muted">
          {ok
            ? "Ya estás en la lista de espera. Te avisamos por email y WhatsApp apenas se libere un turno."
            : "Ya se usó o el pedido se cerró. Si querés, anotate de nuevo desde la reserva."}
        </p>
        <Link href="/reservar" className="mt-6 inline-block font-medium text-primary hover:underline">
          Ir a reservar →
        </Link>
      </Card>
    </div>
  );
}
