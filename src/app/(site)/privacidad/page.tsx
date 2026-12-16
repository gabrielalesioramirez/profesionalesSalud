import { clinicConfig } from "@/config/clinic";
import { LegalPage } from "@/components/site/legal-page";

export const metadata = { title: "Política de privacidad" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Política de privacidad"
      sections={clinicConfig.legal.privacy}
      other={{ href: "/terminos", label: "Términos y condiciones" }}
    />
  );
}
