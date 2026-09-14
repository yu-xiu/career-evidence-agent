import { LegalDoc, LegalLink, LegalSection } from "../components/LegalDoc";
import { CONTACT_EMAIL } from "../lib/contact";
import type { Page } from "../types";

export function ContactPage({ setPage }: { setPage: (p: Page) => void }) {
  return (
    <LegalDoc eyebrow="CONTACT" title="Contact" updated="Darluwin AI Labs LLC">
      <LegalSection title="Email">
        <p>Questions about DaResume, billing, or the account can go to this address.</p>
        <p>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="text-foreground underline underline-offset-4 decoration-border hover:text-primary"
          >
            {CONTACT_EMAIL}
          </a>
        </p>
      </LegalSection>

      <LegalSection title="Where else to look">
        <p>
          Change or cancel a paid plan, or delete the account, from Account after you sign in. The
          rules are in the{" "}
          <LegalLink page="terms" setPage={setPage}>
            Terms of use
          </LegalLink>
          . How we handle data is in the{" "}
          <LegalLink page="privacy" setPage={setPage}>
            Privacy policy
          </LegalLink>
          .
        </p>
      </LegalSection>
    </LegalDoc>
  );
}
