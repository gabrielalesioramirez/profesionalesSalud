import { clinicConfig } from "@/config/clinic";
import { LegalPage } from "@/components/site/legal-page";

export const metadata = { title: "Términos y condiciones" };

export default function TermsPage() {
  const cancellation = { title: "Política de cancelación", body: [clinicConfig.booking.cancellationPolicy] };
  return (
    <LegalPage
      title="Términos y condiciones"
      sections={[...clinicConfig.legal.terms, cancellation]}
      other={{ href: "/privacidad", label: "Política de privacidad" }}
    />
  );
}
