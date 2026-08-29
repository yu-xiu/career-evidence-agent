import { LegalDoc, LegalSection } from "../components/LegalDoc";
import { CONTACT_EMAIL } from "../lib/contact";

export function ContactPage() {
  return (
    <LegalDoc eyebrow="CONTACT" title="Contact" updated="Darluwin AI Labs LLC">
      <LegalSection title="Email">
        <p>Questions about DaResume, billing, or anything else can go to this address.</p>
        <p>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="text-foreground underline underline-offset-4 decoration-border hover:text-primary"
          >
            {CONTACT_EMAIL}
          </a>
        </p>
      </LegalSection>

      <LegalSection title="Account and billing">
        <p>
          You can delete your account from Account. Paid plans are managed in Stripe’s customer
          portal, also from Account.
        </p>
      </LegalSection>
    </LegalDoc>
  );
}
