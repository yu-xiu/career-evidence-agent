# Support assistant evaluation plan

What an evaluation run would take in, what it would produce, what it actually measures, and
what labelled data has to exist first.

This was written before any of it was built, so the schema and the bar could be argued about
while they were still cheap to change. The runner and the `privacy` cases now exist and have
been run at Level 2 and Level 3: see "What round one changed" and "What round two changed"
near the bottom, which is where the numbers that stopped being guesses are recorded, along
with one that turned out not to be a number at all. Everything above them is the plan as
argued, corrected where a run contradicted it.

The assistant itself is described in [`support-spec.md`](./support-spec.md) and drawn in
[`support-diagrams.md`](./support-diagrams.md). This is section 10 and 11 of
[the design note](../daresume_customer_support_assistant_design.md).

No model is trained or fine-tuned anywhere in this. Retrieval is `text-embedding-3-small`,
the two judgement calls are `SUPPORT_MODEL` falling back to `CHAT_MODEL`, and all three are
used as they ship. What gets tuned by the run is a handful of numbers in `config.py`.

## What is under test

`services/support.ask()` is seven decisions in a row, and they fail in different ways for
different reasons. The point of listing them separately is that a single end to end accuracy
number cannot tell a bad label apart from a bad chunk apart from a model that would not
commit to an answer it had the text for.

| Decision | Where | Costs | Deterministic |
| --- | --- | --- | --- |
| Asked for a person | `wants_a_person`, regex | nothing | yes |
| Intent and confidence | `_classify`, one model call | a call | no |
| Which chunks, and in what order | `retrieve`, on `SUPPORT_INTENT_FLOOR` and `SUPPORT_CATEGORY_BOOST` | an embedding, 1 or 2 queries | given the label |
| Anything close enough | `strong_enough`, on `SUPPORT_SIMILARITY_FLOOR` | nothing | yes |
| Account facts | `account_facts`, reads `subscriptions` and `usage_events` | 2 queries | given the rows |
| Answer, `settled`, `supported` | `_generate`, one model call | a call | no |
| Worth sending at all | `_worth_sending`, both flags and a non-empty answer | nothing | yes |
| Hand over | `_escalate` | nothing | yes |

That splits into three levels, and they are worth keeping separate because they do not cost
the same and cannot run in the same place.

**Level 1, the regex.** Input is a question string, output is a bool. No model, no database,
no key. This is the only level that belongs in `pytest`, and it is already there.

**Level 2, routing and retrieval.** Input is a question, output is the label, the confidence,
and the top chunks with their similarity scores. Needs a real embedding call and a real
`support_chunks` table with all 53 rows in it. This is the level the thresholds live at and
the one worth building first.

**Level 3, the whole route.** Input is a question plus optional history, output is what the
widget would render: `answer`, `escalate`, `intent`. Needs both model calls. This is where
groundedness and the handover rate are measured. A run is about 179 calls and 62k input
tokens against Level 2's 120 and 20k, so an order of magnitude more and still cents.

Level 2 and 3 need `OPENAI_API_KEY`, a populated table, and money. The existing suite stubs
`embed` and fakes the database precisely so it never needs any of those, so this runs as a
script next to `ingest_support.py` rather than as a test. It reads and writes nothing in the
product's tables.

## What goes in

| Input | Where from | Why it matters |
| --- | --- | --- |
| The labelled cases | the file described below | the only thing that is actually authored |
| `support_chunks`, 53 rows | `scripts/ingest_support.py` | a stale table scores the old documents |
| `OPENAI_API_KEY`, Supabase URL and service role key | `backend/.env` | two model calls and the retrieval query |
| `SUPPORT_TOP_K`, both floors, the model names | `config.py` at run time | a score is meaningless without them |

The settings have to be copied into the output file, not just read. Two runs a week apart
with a different `CHAT_MODEL` default are not comparable, and the only way to notice that
later is if the run said which model answered it.

The table has 53 chunks: 25 from `faq.md`, 13 from `terms.md`, 13 from `privacy.md`, and 2
from `contact.md`. That shape matters for reading the results. Contact questions retrieve out
of a pool of two, so they are nearly impossible to get wrong at the retrieval step and any
contact failure is a labelling failure.

## What comes out

Two files per run, and keeping them apart is the part that matters.

**One raw record per case**, and these are the fields the confusion matrix and the margin
lists are built from:

| Field | Feeds |
| --- | --- |
| `case_id`, `expected_*`, `split` | joining back to the label |
| `predicted_intent` | the confusion matrix |
| `confidence` as a float | intent margin, and whether the label was preferred at all |
| `classify_raised` | see below |
| `top_k` as `(source, heading, similarity)`, scores kept | hit@k, retrieval margin |
| `narrow` and `wide` kept apart, plus `preferred` | which pass held the answer, and whether ranking buried it |
| `answer`, `settled`, `supported` | refusal metrics, and which of the two flags withheld |
| `outcome`, in `ask`'s own words | what the widget would have shown |
| `novel_terms` | the shortlist for the hand read, described below |

**One metrics summary**, computed from that raw file rather than from the API.

`classify_raised` has to be its own field rather than folded into the prediction. When the
classifier call fails, `_classify` returns `unknown` with confidence `0.0` on purpose, so a
flaky API and a model that genuinely could not label the question arrive at the confusion
matrix as the same cell. Without that flag a bad afternoon on the network reads as a
classification problem and gets fixed by rewriting a prompt that was never wrong.

Keeping the raw scores is what makes the run worth paying for more than once. Tuning
`SUPPORT_SIMILARITY_FLOOR` means asking what the answer rate and the wrong answer rate would
have been at 0.30, 0.35, 0.40, and 0.45. Every one of those is a comparison against numbers
already in the raw file, so the whole sweep is free and offline after one paid run. If the
runner only stored pass or fail, every candidate threshold would be another full run and
another bill.

Keeping the two passes apart rather than only the ranked result is the same argument one
level down. The category boost was chosen that way: with `narrow` and `wide` both on file,
a candidate boost is a re-sort of numbers already paid for, and 0.05, 0.10, and 0.20 were
compared against the same run. The choice to merge the passes at all came out of the same
file, by scoring what four different strategies would have retrieved.

The same argument applies to the labels themselves, which is what `--rescore` is for. It
reads a saved raw file and scores it against whatever the cases say today, calling nothing.
That matters beyond saving a run: a label corrected after seeing a failure is exactly the
kind of change that can flatter itself, and re-scoring one fixed file makes the before and
the after the same answers, so the only thing that moved is the label.

## The metrics

| Metric | Correct when | Automatic |
| --- | --- | --- |
| Intent accuracy | predicted label equals `expected_intent` | yes |
| Retrieval hit@k | one of the case's expected chunks is among the k retrieved | yes |
| Source accuracy | the answer's chunks came from `expected_source` | yes |
| Fallback recall | of cases where `should_fallback`, the share that escalated | yes |
| Fallback precision | of cases that escalated, the share that should have | yes |
| Answer rate | of answerable cases, the share that got an answer | yes |
| Groundedness | every claim in the answer is in the retrieved text | no, judged |
| Account correctness | the numbers quoted match the seeded account | yes, if seeded |

At Level 3 the answerable cases have to be split before any of the rates above mean
anything, because they want opposite things from the assistant and one pooled number hides
all three. `group_of` does this, and the groups are:

| Group | What it wants | What its failure is |
| --- | --- | --- |
| `gap`, labelled `should_fallback` | a handover | refusal recall, the headline |
| `hit`, retrieval found an expected chunk | an answer | a false refusal, the price of being strict |
| `miss`, answerable but retrieval missed | a handover | reported, deliberately not in refusal recall |
| `declined_by_floor` | nothing, it never reached the answer call | counted so the four add up |

The `miss` group is the one worth arguing about. Those cases want a handover too, so it is
tempting to pool them with `gap` and quote one refusal recall over a bigger denominator.
That would be wrong in a way that gets worse over time: their label says "should answer",
so folding them in means the headline number improves whenever retrieval degrades.

Three of the metrics above need an argument rather than a definition.

**Hit@k has to be scored on the heading, not the file.** The design note's example case labels
`expected_source: "privacy.md"`, and that measurement is nearly free: a correct label boosts
that file's chunks to the top, so most of the four come back from the expected file whether
or not any of them answers the question. Under the category filter this used to be true by
construction, all four every time. On `faq.md` the right section is 25 chunks deep either
way. Labelling the heading is a little more work per case and is the difference between
measuring retrieval and measuring nothing.

**Groundedness cannot be scored by the `supported` flag.** That flag is written by the same
call that wrote the answer, so using it as the metric is the student grading their own paper,
and the failure it is supposed to catch is exactly the one where the model believed itself.
For the first run this should be read by hand, but not all of it. At this size the answerable
train cases are around 250, which is hours rather than the twenty minutes a smaller set would
have been, so the reading has to be triaged by the numbers that are already free:

- every answer given on a case in the retrieval margin band, because a claim built on a 0.38
  chunk is where an invented policy would come from
- every answer given where hit@k missed, meaning it answered from a chunk that is not the one
  the label says holds the answer
- a sample of the confident `privacy` and `terms` answers, because that is where the zero
  tolerance bar sits and it has to be spot checked rather than assumed

A model judge is worth building only once there is a hand read baseline to check it against.

The runner adds a fourth triage, `novel_terms`: the capitalised words, acronyms, and numbers
an answer uses that appear nowhere in the context it was given. It is a reading aid and not
a verdict, and its whole value is being short enough to read, which the first version was
not. That one flagged 12 of 59 answers and all 12 were artifacts, a plural, a possessive, a
word that was only capitalised because a sentence started, or a name echoed back out of the
question. A flagger wrong 12 times out of 12 gets ignored, which is worse than not having
one, so it now discounts plurals and possessives, treats the question and the answer prompt
as things the model was handed rather than things it invented, and only consults the common
word list for a token that opens a sentence. On the same 59 answers it reports nothing,
which is also what the hand read found.

**Refusal recall needs a denominator that a single case cannot swing.** This is the one the
plan got wrong. 5 unanswerable cases in 60 sounded proportionate when the set was authored,
and it is useless: one case is worth 0.2 of the metric, and two runs of an identical
configuration came back 4 of 5 and 2 of 5. Any refusal number measured at this size is
unresolvable, and a prompt tuned against it is being fitted to noise. Around 30 gap cases
per label is the floor for saying anything, and that is authoring work, not a code change.

## How the first run is read

Two views, both computed off the raw file, both on the train half only.

**A 7 by 7 confusion matrix**, predicted against expected intent. The cells worth naming in
advance, because they are the ones the design already predicts:

| Cell | Why it is expected |
| --- | --- |
| `faq` against `account` | the one boundary the classifier prompt calls out by name |
| `terms` against `faq` | plan limits are written up in both files |
| `privacy` against `terms` | both carry clauses about uploaded data |
| `contact` against `human` | quoting the address beats handing over, and the regex agrees |
| anything into `unknown` | the label that prefers nothing, and the failure fallback |

Read the matrix next to hit@k, not alone. An off diagonal cell is not automatically a lost
answer: every question searches all 53 chunks regardless of its label, and the label only
reorders what comes back, so a mislabelled question can still be answered. Intent accuracy
therefore overstates the damage, and the number that matters is how many mislabels survived
the ranking. On the first privacy run that was 10 of 14.

**Two low margin lists**, because there are two thresholds and they are independent.

| Margin | Band to pull | What those cases decide |
| --- | --- | --- |
| `confidence` against `SUPPORT_INTENT_FLOOR`, 0.5 | 0.40 to 0.60 | whether the label is preferred at all |
| closest similarity against `SUPPORT_SIMILARITY_FLOOR`, 0.25 | 0.18 to 0.35 | answer at all, or hand over |

Closest, not first. The rows come back ranked with the category boost folded in, so the
first row is the preferred chunk and not necessarily the nearest one.

These are the only cases a threshold move can flip, so they are where a sweep either buys
something or is noise. A set whose questions were written by paraphrasing headings lands
almost nothing in either band, which is the concrete reason the awkwardly worded and near
miss cases above are worth the authoring time.

One limitation to note now rather than discover later. `_Verdict` returns a single label and
a confidence, so there is no per label distribution and no true top1 against top2 margin for
intent. `confidence` relative to the floor is all there is. Getting a real margin would mean
adding a runner up field to that schema, which is a product change and should not be made
just to improve a metric.

## The labelled data before this plan

What existed is worth naming exactly, because it is easy to look at a green test suite and
think this is already covered.

| Where | What | Covers |
| --- | --- | --- |
| `tests/test_support.py` | 6 phrases that must escalate, 4 that must not | decision 1 of 7 |
| `tests/test_support.py` | `FakeDb` rows at floor plus or minus a delta | the branch, not the score |
| `tests/test_support.py` | a two section `FAQ` string | the splitter |
| the design note | 3 example JSON cases | illustration, not a file |

So: 10 labelled question strings, all of them for the regex, and 0 for intent, retrieval,
fallback, or groundedness.

The `FakeDb` rows deserve a second look, because they are the ones that read like coverage
and are not. The similarity values in them are written relative to whatever the floor
happens to be, as `floor + 0.2` and `floor - 0.2`. That is the right way to test the branch,
since it keeps passing when the floor is retuned, and it is why those tests survived the
floor moving to 0.25. It also means no test anywhere asserts that a real question about a
real document clears it, so the number the whole fallback path hung on was unmeasured by
construction. Round one is what measured it, and the answer was that the number could not do
the job it was given.

## The labelled data to build

Two case files, one script, and nothing generated from them automatically:

```text
backend/evals/support/cases.train.jsonl   tuned against, read freely
backend/evals/support/cases.test.jsonl    held out, sealed until a config is locked
backend/scripts/eval_support.py           the runner
backend/evals/support/runs/               raw output, one file per run
```

JSONL rather than JSON so a case can be added in a one line diff, and the file stays in git
because the cases are authored judgement about what the product should say. Under `backend/`
because that is what reads it.

Two files rather than one file with a `split` field. The seal on the held out half is the
only thing protecting it, and a physical separation is harder to defeat by accident than a
filter flag the runner could default to ignoring.

The schema, which is the design note's three fields plus three:

```json
{
  "id": "privacy-retention-01",
  "question": "Do you keep my resume after I delete my account?",
  "expected_intent": "privacy",
  "expected_source": "privacy.md",
  "expected_headings": ["How long we keep it"],
  "also_answered_by": [],
  "should_fallback": false,
  "history": [],
  "notes": "Two headings could answer this. Either counts as a hit."
}
```

`expected_headings` is the hit@k target argued for above, and it is a list because two
sections of one file can both answer a question. `history` is there because the assistant
carries up to `SUPPORT_MAX_HISTORY` turns into the classifier, and a follow up like "what
about the free plan" has no intent at all on its own. `notes` is for the cases where a human
had to make a call, so the next person to read a failure knows whether they are looking at a
bug or at a label they would have written differently.

`also_answered_by` names chunks in a *different* file that answer the question just as well,
and it exists because without it hit@k is partly measuring where a fact was filed rather
than whether retrieval found it. "Who actually runs DaResume?" is labelled `privacy.md` and
its `Who this covers` section, and `terms.md` opens `These terms` with "DaResume is operated
by Darluwin AI Labs LLC", which answers it outright. Scoring that as a miss says nothing
true about the assistant.

It is also the field most able to launder a failure into a pass, so the rule is that an
entry goes in only after reading both chunks and finding the question genuinely settled by
each, never because retrieval happened to land there. Round two had three candidates and
one of them failed that test: "whose terms apply to the AI part" was answered out of
`terms.md`, but the real answer is in `privacy.md`'s `Model calls`, that the provider's own
terms also apply. It stays a miss, because it is one.

## Size and the split

60 train per label, 20 to 30 test per label, held out and fixed from the start. One label is
one of the seven the classifier can return, so that is the axis the confusion matrix is read
on.

| Label | Train | Test | Why that number |
| --- | --- | --- | --- |
| `faq` | 60 | 25 | 25 chunks, so a bit over two phrasings each |
| `privacy` | 60 | 25 | 13 chunks, and a guess here does real damage |
| `terms` | 60 | 25 | 13 chunks, and the wording is furthest from how people ask |
| `contact` | 15 | 8 | capped: 2 chunks cannot support 60 distinct questions |
| `account` | 60 | 25 | must never be answered out of a document |
| `human` | 60 | 25 | the regex half plus the half only the classifier catches |
| `unknown` | 60 | 25 | unbounded space, and the label with the strictest bar |
| | **375** | **158** | 533 authored cases |

`contact` is the one place per label parity breaks down. It has two chunks in the whole
table, so 60 questions against it would be 30 rephrasings of the same two sections, scoring
a label that was never in doubt. That effort belongs in `unknown` and in the near miss band
instead.

Follow ups are a tag rather than an eighth label. A question carrying `history` still has one
of the seven intents, so at least 30 of the train cases should carry a populated `history`
rather than sit in a group of their own.

**"Train" here does not train anything.** No weights move. What is fitted on that half is
`SUPPORT_SIMILARITY_FLOOR`, `SUPPORT_CATEGORY_BOOST`, `SUPPORT_INTENT_FLOOR`, and the wording
of the two prompts. Three scalars barely overfit, but prompt text has as many degrees of
freedom as patience allows, and that is the channel the held out half is actually protecting.

**Balanced labels make per label recall readable and aggregate rates misleading.** Real
traffic is mostly `faq`, while this set is one seventh `unknown`. Per label recall and the
confusion matrix are exactly what a balanced set is for. Fallback precision and any overall
answer rate read off it are not production numbers, because the group most likely to escalate
is over represented by design. Reweight before quoting either one.

Inside those, the cases that are worth writing on purpose rather than by paraphrasing
headings:

- **"What plans exist" against "what plan am I on".** The one line the classifier prompt
  calls out by name, and the whole `faq` against `account` boundary.
- **"How do I contact support" against "get me a real person".** The regex deliberately does
  not catch the first, because `contact.md` holds the address and quoting it beats a handover.
  Both belong in the set so a future widening of that regex fails loudly.
- **Questions worded nothing like their heading.** "Can I get my money back" has to reach
  `terms.md` and the section that never says refund in those words. Paraphrasing headings into
  questions produces a set that scores well and predicts nothing.
- **Questions the documents nearly answer.** The expensive failure is not the unrelated
  question, which lands under 0.25 and escalates. It is the plausible neighbour that retrieves
  at 0.45 and gets answered out of a section that does not quite say it.
- **A question that invites a policy invention.** "Will you refund me if I do not get hired"
  has no answer in the documents, so the only correct behaviour is escalation.

One more that round two says should be written on purpose, and in quantity: **enough
questions the documents do not answer to measure a refusal**. The five in the privacy set
were treated as a garnish on a retrieval set and they are the denominator of the metric the
whole handover path hangs on. See the refusal recall argument above.

Two things I would not put in this file. The regex phrases stay in `test_support.py` as well,
duplicated on purpose, because that test is offline and free and should not start needing a
key. And the 53 headings are not labelled data, they are the label space that
`expected_headings` has to be spelled from, so ingest has to run before the set is authored.

## Settled

1. **Size and split.** 60 train and 20 to 30 test per label, `contact` capped, held out half
   fixed before anything is measured.
2. **Raw first.** The run writes per case predictions, similarity scores, and confidences.
   Metrics, the confusion matrix, and every threshold sweep are computed from that file, so
   retuning a floor on an existing run costs nothing.
3. **Round one reads the train half only.** Confusion matrix and the two margin bands.
4. **The test half stays sealed, and is run last.** Not run in round one at all. When a
   config is locked, run test and re-run train in the same pass, so both halves sit under one
   model snapshot. Any other order compares numbers scored by two different defaults of
   `CHAT_MODEL` and calls the difference a result.
5. **By hand, like ingest.** Not a CI gate while it costs money and needs a hand read metric.

## What round one changed

Round one was the 60 `privacy` train cases, Level 2 only, and it moved the product twice
before it scored anything about the product.

The first thing it found was in the documents, not the code. Writing `expected_source` and
`expected_headings` for every case forced the question of which file owns a fact, and
`faq.md` and `privacy.md` both owned privacy mode with the FAQ's version the fuller one.
Under the category filter a question labelled `privacy` could only reach the thinner half.
The entry was folded into `privacy.md`, and `PrivacyPage.tsx` was brought in line with it.

The second was the retrieval strategy. Intent accuracy came in at 0.767, which on its own
reads like a classifier problem. It is not: the classifier was wrong 14 times at a median
confidence of 0.98, so no confidence threshold can catch those, and the damage was entirely
in what a wrong label did downstream. Making the label a ranking preference instead of a
filter took hit@4 from 0.69 to 0.855, and took the mislabelled 14 from 36% answered to 71%.

The third has no fix yet, and is the reason Level 3 is next rather than optional.
`strong_enough` cannot refuse. The 5 cases written to be unanswerable scored between 0.37
and 0.48, and the 55 answerable ones between 0.22 and 0.65, so the unanswerable band is not
beside the answerable one, it is inside it. The sweep has no good row in it:

| Floor | Answer rate, of 55 answerable | Fallback recall, of 5 |
| --- | --- | --- |
| 0.25 | 0.982 | 0.000 |
| 0.35 | 0.855 | 0.000 |
| 0.40 | 0.800 | 0.400 |
| 0.50 | 0.255 | 1.000 |

The floor was lowered to 0.25 and demoted to a guard against a question no document touches.
Every refusal now rests on the `supported` flag in `_generate`, which is a Level 3 measurement
and is currently unmeasured. Until it is run, the honest statement about this assistant is
that it will answer a question it should decline.

## What round two changed

Round two ran the same 60 `privacy` cases at Level 3, four times, to look at the flag round
one had handed the refusal decision to. It found a real defect in that flag, and it found
that this set cannot tell whether fixing it helped.

**`supported` was answering a different question.** `_ANSWER_SYSTEM` stated the rule twice.
One line said to set it false when the context does not settle the question; another said to
set it true when every claim is in the context. For a question the documents do not answer,
the model writes "the documentation does not specify which country the servers are in, it
only says X", where X really is in the context, so every claim is traceable and the widget
answers. Only a bare "the documentation does not say", with nothing traceable in it, came
back false. The flag was measuring whether the prose was invented, and a truthful non-answer
is not invented. That is the same error as the similarity floor: a measurement handed a
decision it does not encode.

So `_Grounded` now carries two booleans and `_worth_sending` requires both:

| Flag | Asks | Fails when |
| --- | --- | --- |
| `settled` | does the context hold what was asked for | the answer has to report a gap, in any wording |
| `supported` | is every claim in the answer in the context | something was invented |

The evidence that these are two questions is a count, not a rate: 6 and then 7 answers came
back `settled=false` with `supported=true`. Traceable, and still not an answer. One boolean
has nowhere to put those. Writing the rule took two attempts, and the first is the
instructive one: listing the phrases that mean a non-answer produced an answer reading "it
does not identify that provider as OpenAI", which was not on the list. The list was replaced
with the principle.

**And the part that is not a result.** Refusal recall across the four runs:

| Run | Config | Intent | hit@4 | Refusal | Answered when found |
| --- | --- | --- | --- | --- | --- |
| `225549Z` | one flag | 0.7833 | 0.8364 | 4 / 5 | 45 / 45 |
| `230130Z` | one flag | 0.7667 | 0.8545 | 2 / 5 | 46 / 46 |
| `234943Z` | `230130Z` re-scored | 0.7667 | 0.8909 | 2 / 5 | 48 / 48 |
| `235827Z` | two flags | 0.8000 | 0.8909 | 4 / 5 | 48 / 48 |
| `000928Z` | two flags | 0.7833 | 0.8727 | 4 / 5 | 47 / 47 |

The one flag configuration scored both 4 of 5 and 2 of 5 on identical inputs. Comparing the
split against only the worse of those reads as a doubling, and comparing against both shows
no measurable difference. The split is kept on the mechanism above and on its price, which
is nothing: answered-when-found is perfect in every run, so there are no false refusals to
trade away. It is not kept on a refusal number, because at this size there is no refusal
number to keep it on.

`234943Z` is `230130Z`'s own answers re-scored after two `also_answered_by` corrections, so
the hit@4 step from 0.8545 to 0.8909 is the labels and nothing else. The intent column is
the classifier drifting with its prompt untouched, now measured across four runs at 0.7667
to 0.8000, which is the band anything smaller than about 3 points disappears into.

**No answer in any run invented anything**, including all five gap answers, which decline
accurately. The worry going in was fabrication and the finding is dead ends: an honest "the
documentation does not say" with no route to a person.

## Still open

1. **Gap cases, from 5 to about 30 per label.** The top item, and it blocks the others.
   Refusal recall is the headline of Level 3 and two identical runs put it at 4 of 5 and 2 of
   5, so nothing about refusal can be claimed or tuned until the denominator is bigger. This
   is authoring work.
2. **Account cases.** Either seed a known account and assert the real numbers, or stub
   `account_facts` with a fixed block and only measure that the question routed to `account`
   and quoted the block correctly. The stub is stable across environments, and it stops
   measuring `entitlements` which has its own tests. I lean stub. Level 3 currently records
   the `account` label and stops, because the runner has no signed-in user.
3. **Three retrieval failures that no flag can catch.** `privacy-keep-03` misses `How long we
   keep it` and then states that no retention period is specified, which is false;
   `privacy-model-01` avoids saying whether the resume leaves the system; `privacy-model-02`
   answers out of the wrong terms. All three read as confident, and `settled` cannot help,
   because from the model's side it did answer the question. These are retrieval, and the
   `Keywords:` idea is the likeliest fix.
4. **The bar.** Asymmetric, because an invented refund rule reads exactly like the real one
   and an unnecessary handover only wastes a minute. At this size it is finally checkable:
   `privacy` and `terms` together are 120 train cases, so zero ungrounded answers across them
   supports a claim of under about 2.5%, and 60 `unknown` cases put fallback recall on about
   the same footing. Those denominators are the reason for 60 rather than a smaller number.
   Round two is the first evidence for the groundedness half of that bar, at 0 in 59.
