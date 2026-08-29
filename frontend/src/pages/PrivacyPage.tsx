import { LegalDoc, LegalLink, LegalSection } from "../components/LegalDoc";
import type { Page } from "../types";

export function PrivacyPage({ setPage }: { setPage: (p: Page) => void }) {
  return (
    <LegalDoc eyebrow="LEGAL" title="Privacy policy" updated="Last updated 26 August 2026">
      <LegalSection title="Who this covers">
        <p>
          This policy describes how DaResume, operated by Darluwin AI Labs LLC, handles information when
          you use the product. It is written to match how the product works today, not a longer
          wish list.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <p>Account: email, display name, and how you signed in (email and password, Google, or GitHub).</p>
        <p>
          Content you provide: resume text, job descriptions, Experience entries, interview answers
          and scores, and Applied notes (company, role, rounds).
        </p>
        <p>
          Billing: Stripe processes payment. We store plan and subscription status, not your full
          card number.
        </p>
        <p>Usage: counts of billed actions such as analyses, so we can show your plan limits.</p>
        <p>
          Uploaded resume files (PDF or similar) are parsed in memory and then discarded. We keep
          the extracted text on the analysis, not the original file.
        </p>
      </LegalSection>

      <LegalSection title="How we use it">
        <p>
          We use this information to run the product: sign you in, score a resume against a job,
          file Experience, generate interview practice, track applications, and bill a paid plan.
        </p>
        <p>
          Darluwin AI Labs LLC does not sell your content and does not use it to train our own models.
        </p>
      </LegalSection>

      <LegalSection title="Model calls">
        <p>
          Features that need a language model send the relevant text to a provider (currently
          OpenAI). That is how scores, rewrites, interview questions, and similar output are
          produced. The provider’s own terms also apply to that processing.
        </p>
      </LegalSection>

      <LegalSection title="Privacy mode">
        <p>
          On a scored analysis, privacy mode is on by default. It strips identifiers such as email,
          phone, and street address before extract, evaluate, and ingest. You can turn it off for
          that run.
        </p>
        <p>
          Interview generate, interview evaluate, and resume rewrites always redact those
          identifiers. An Evidence Agent workspace scan does not.
        </p>
      </LegalSection>

      <LegalSection title="Who processes data for us">
        <p>We use other companies to run the product. They see only what that job requires:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Supabase: sign-in and the database</li>
          <li>OpenAI: language-model and embedding calls</li>
          <li>Stripe: checkout and subscriptions</li>
          <li>Vercel: hosts the website</li>
          <li>Render: hosts the API</li>
          <li>Google or GitHub: only if you choose that sign-in</li>
        </ul>
        <p>We do not sell personal information.</p>
      </LegalSection>

      <LegalSection title="Browser storage">
        <p>
          We keep a sign-in session in your browser. We also keep a few short-lived flags, such as a
          pending checkout plan after sign up. We do not run advertising trackers on this site.
        </p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          We keep your account and content while the account exists. Delete account on the Account
          page removes the Auth user. Experience, analyses, interview runs, and Applied records
          tied to that user are removed with it.
        </p>
        <p>
          Deleting one analysis does not delete Experience. We do not currently offer a data export.
        </p>
      </LegalSection>

      <LegalSection title="Your choices">
        <p>You can turn privacy mode off for a scored run. You can edit or delete Experience yourself.</p>
        <p>
          You can delete the whole account from Account. For other questions, use{" "}
          <LegalLink page="contact" setPage={setPage}>
            Contact
          </LegalLink>
          .
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>DaResume is not directed at children under 13. We do not knowingly collect their data.</p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          We may update this policy when the product changes. The date at the top is the current
          version.
        </p>
        <p>
          Use of the product is also covered by the{" "}
          <LegalLink page="terms" setPage={setPage}>
            Terms of use
          </LegalLink>
          .
        </p>
      </LegalSection>
    </LegalDoc>
  );
}
