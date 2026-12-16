import Link from "next/link";
import { clinicConfig } from "@/config/clinic";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="eyebrow">Error 404</p>
      <h1 className="text-4xl">No encontramos esta página</h1>
      <p className="text-muted">Puede que el enlace haya cambiado.</p>
      <Link href="/" className="font-medium text-primary hover:underline">
        Volver a {clinicConfig.name}
      </Link>
    </div>
  );
}
