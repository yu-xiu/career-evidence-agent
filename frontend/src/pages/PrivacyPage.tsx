import { LegalDoc, LegalLink, LegalSection } from "../components/LegalDoc";
import type { Page } from "../types";

export function PrivacyPage({ setPage }: { setPage: (p: Page) => void }) {
  return (
    <LegalDoc eyebrow="LEGAL" title="Privacy policy" updated="Last updated 13 September 2026">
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
        <p>Billing: we store plan and subscription status, not your full card number.</p>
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
          Features that need a language model send the relevant text to a third-party provider.
          That is how scores, rewrites, interview questions, and similar output are produced. The
          provider&apos;s own terms also apply to that processing.
        </p>
      </LegalSection>

      <LegalSection title="The support assistant">
        <p>
          A question you type into Ask Dar Bot is sent to the same language-model provider, along
          with the parts of our documentation that look relevant to it. When you ask about your own
          plan or usage, your plan name and your counts for the current period go with it.
        </p>
        <p>
          We do not store the conversation. The question and the answer exist for as long as it
          takes to reply, and the conversation lives in your open browser tab. Closing the tab ends
          it.
        </p>
        <p>
          If you ask the assistant to send your question to a person, it opens the comment form, and
          that note is emailed to the support team like any other comment.
        </p>
      </LegalSection>

      <LegalSection title="Privacy mode">
        <p>
          On a scored analysis, privacy mode is on by default. It strips email, phone, SSN-like
          strings, street address, and LinkedIn URLs before extract, evaluate, and ingest. Name,
          company, and school stay. You can turn it off for that run.
        </p>
        <p>
          Interview generate, interview evaluate, resume rewrites, and the Applied prep plan always
          redact those identifiers. There is no toggle on those paths. An Evidence Agent workspace
          scan does not redact: it sends resume and Experience text as stored.
        </p>
      </LegalSection>

      <LegalSection title="Who processes data for us">
        <p>We use other companies to run the product. They see only what that job requires:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            A cloud database and authentication provider: sign-in and the stored product data
            (accounts, Experience, analyses, interview runs, and Applied records)
          </li>
          <li>A language-model provider: scores, rewrites, interview text, and embeddings</li>
          <li>A payments provider: checkout and subscriptions</li>
          <li>Website and API hosts</li>
          <li>Google or GitHub: only if you choose that sign-in</li>
        </ul>
        <p>
          Account and content data are stored with that cloud database and authentication provider.
          We do not run the database ourselves. We do not sell personal information.
        </p>
      </LegalSection>

      <LegalSection title="Unauthorized access">
        <p>
          No host can promise that stored data will never be accessed without authorization. If we
          learn of such access to data we hold, or a provider reports it to us, we will notify
          affected accounts at the email on the account when we have a reliable way to reach them.
        </p>
        <p>
          We cannot control a provider&apos;s own incident response, how long they keep logs, or
          access that happens only on their systems. Privacy mode and deleting the account are
          described in the sections above.
        </p>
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
          You can delete the whole account from Account. Questions go to{" "}
          <LegalLink page="contact" setPage={setPage}>
            Contact
          </LegalLink>
          . Use of the product is also covered by the{" "}
          <LegalLink page="terms" setPage={setPage}>
            Terms of use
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
      </LegalSection>
    </LegalDoc>
  );
}
