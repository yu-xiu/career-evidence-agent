# Support assistant evaluation plan

What an evaluation run would take in, what it would produce, what it actually measures, and
what labelled data has to exist first.

Nothing here is built. This file is for reading before any of it lands, so the schema and the
bar are argued about while they are still cheap to change. The assistant itself is built and
described in [`support-spec.md`](./support-spec.md), drawn in
[`support-diagrams.md`](./support-diagrams.md). This is section 10 and 11 of
[the design note](../daresume_customer_support_assistant_design.md), the two sections that
spec calls "not built", which is why every threshold in it is still called a first guess.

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
| Narrow or wide retrieval | `retrieve`, on `SUPPORT_INTENT_FLOOR` | an embedding, 1 or 2 queries | given the label |
| Anything close enough | `strong_enough`, on `SUPPORT_SIMILARITY_FLOOR` | nothing | yes |
| Account facts | `account_facts`, reads `subscriptions` and `usage_events` | 2 queries | given the rows |
| Answer and `supported` | `_generate`, one model call | a call | no |
| Hand over | `_escalate` | nothing | yes |

That splits into three levels, and they are worth keeping separate because they do not cost
the same and cannot run in the same place.

**Level 1, the regex.** Input is a question string, output is a bool. No model, no database,
no key. This is the only level that belongs in `pytest`, and it is already there.

**Level 2, routing and retrieval.** Input is a question, output is the label, the confidence,
and the top chunks with their similarity scores. Needs a real embedding call and a real
`support_chunks` table with all 54 rows in it. This is the level the thresholds live at and
the one worth building first.

**Level 3, the whole route.** Input is a question plus optional history, output is what the
widget would render: `answer`, `escalate`, `intent`. Needs both model calls. This is where
groundedness and the handover rate are measured.

Level 2 and 3 need `OPENAI_API_KEY`, a populated table, and money. The existing suite stubs
`embed` and fakes the database precisely so it never needs any of those, so this runs as a
script next to `ingest_support.py` rather than as a test. It reads and writes nothing in the
product's tables.

## What goes in

| Input | Where from | Why it matters |
| --- | --- | --- |
| The labelled cases | the file described below | the only thing that is actually authored |
| `support_chunks`, 54 rows | `scripts/ingest_support.py` | a stale table scores the old documents |
| `OPENAI_API_KEY`, Supabase URL and service role key | `backend/.env` | two model calls and the retrieval query |
| `SUPPORT_TOP_K`, both floors, the model names | `config.py` at run time | a score is meaningless without them |

The settings have to be copied into the output file, not just read. Two runs a week apart
with a different `CHAT_MODEL` default are not comparable, and the only way to notice that
later is if the run said which model answered it.

The table has 54 chunks: 26 from `faq.md`, 13 from `terms.md`, 13 from `privacy.md`, and 2
from `contact.md`. That shape matters for reading the results. Contact questions retrieve out
of a pool of two, so they are nearly impossible to get wrong at the retrieval step and any
contact failure is a labelling failure.

## What comes out

Two files, and the split is the part I care about.

**One raw record per case.** Predicted intent, the confidence as a float, the top k as
`(source, heading, similarity)` with the raw scores kept, which pass they came from, the
answer text, the self reported `supported`, the final `escalate`, and the reason string
`_escalate` already logs.

**One metrics summary**, computed from that raw file rather than from the API.

Keeping the raw scores is what makes the run worth paying for more than once. Tuning
`SUPPORT_SIMILARITY_FLOOR` means asking what the answer rate and the wrong answer rate would
have been at 0.30, 0.35, 0.40, and 0.45. Every one of those is a comparison against numbers
already in the raw file, so the whole sweep is free and offline after one paid run. If the
runner only stored pass or fail, every candidate threshold would be another full run and
another bill.

## The metrics

| Metric | Correct when | Automatic |
| --- | --- | --- |
| Intent accuracy | predicted label equals `expected_intent` | yes |
| Retrieval hit@k | `expected_heading` is among the k retrieved | yes |
| Source accuracy | the answer's chunks came from `expected_source` | yes |
| Fallback recall | of cases where `should_fallback`, the share that escalated | yes |
| Fallback precision | of cases that escalated, the share that should have | yes |
| Answer rate | of answerable cases, the share that got an answer | yes |
| Groundedness | every claim in the answer is in the retrieved text | no, judged |
| Account correctness | the numbers quoted match the seeded account | yes, if seeded |

Two of these need an argument rather than a definition.

**Hit@k has to be scored on the heading, not the file.** The design note's example case labels
`expected_source: "privacy.md"`, and that measurement cannot fail: when the label is right,
narrow retrieval filters to that one category, so all four returned chunks are from the
expected file whether or not any of them answers the question. On `faq.md` it is 26 chunks
deep. Labelling the heading is a little more work per case and is the difference between
measuring retrieval and measuring nothing.

**Groundedness cannot be scored by the `supported` flag.** That flag is written by the same
call that wrote the answer, so using it as the metric is the student grading their own paper,
and the failure it is supposed to catch is exactly the one where the model believed itself.
For the first run this should be read by hand. Forty answers is twenty minutes, it is the
only way to see what the failures actually look like, and a model judge would add an error
rate that nobody has measured yet either. A judge call is worth building once there is a
hand read baseline to check it against.

## The labelled data today

There is no evaluation set. What exists is worth naming exactly, because it is easy to look at
a green test suite and think this is already covered.

| Where | What | Covers |
| --- | --- | --- |
| `tests/test_support.py` | 6 phrases that must escalate, 4 that must not | decision 1 of 7 |
| `tests/test_support.py` | `FakeDb` rows at floor plus or minus a delta | the branch, not the score |
| `tests/test_support.py` | a two section `FAQ` string | the splitter |
| the design note | 3 example JSON cases | illustration, not a file |

So: 10 labelled question strings, all of them for the regex, and 0 for intent, retrieval,
fallback, or groundedness.

The `FakeDb` rows deserve a second look, because they are the ones that read like coverage
and are not. The similarity values in them are written as `floor + 0.2` and `floor - 0.2`,
relative to whatever the floor happens to be. That is the right way to test the branch, since
it keeps passing when the floor is retuned. It also means no test anywhere asserts that a real
question about a real document clears 0.35, so the number the whole fallback path hangs on is
currently unmeasured by construction.

## The labelled data to build

One file, read by one script, with nothing generated from it automatically:

```text
backend/evals/support/cases.jsonl     the cases, one JSON object per line
backend/scripts/eval_support.py       the runner
backend/evals/support/runs/           raw output, one file per run
```

JSONL rather than JSON so a case can be added in a one line diff, and the file stays in git
because the cases are authored judgement about what the product should say. Under `backend/`
because that is what reads it.

The schema, which is the design note's three fields plus three:

```json
{
  "id": "privacy-retention-01",
  "question": "Do you keep my resume after I delete my account?",
  "expected_intent": "privacy",
  "expected_source": "privacy.md",
  "expected_heading": "How long we keep it",
  "should_fallback": false,
  "history": [],
  "notes": "Two headings could answer this. Either counts as a hit."
}
```

`expected_heading` is the hit@k target argued for above. `history` is there because the
assistant carries up to `SUPPORT_MAX_HISTORY` turns into the classifier, and a follow up like
"what about the free plan" has no intent at all on its own. `notes` is for the cases where a
human had to make a call, so the next person to read a failure knows whether they are looking
at a bug or at a label they would have written differently.

Proposed coverage, about 60 cases:

| Group | Cases | The point |
| --- | --- | --- |
| `faq` | 14 | the biggest file and the one people actually ask about |
| `privacy` | 8 | the answers where a guess does real damage |
| `terms` | 8 | same, and the wording is furthest from how people ask |
| `contact` | 4 | tiny pool, so this is an intent test wearing a retrieval hat |
| `account` | 8 | must not be answered from documents |
| `human` | 6 | 4 the regex catches, 2 only the classifier can |
| `unknown` | 8 | out of scope, and must escalate |
| follow ups | 4 | carry `history`, no intent standing alone |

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

Two things I would not put in this file. The regex phrases stay in `test_support.py` as well,
duplicated on purpose, because that test is offline and free and should not start needing a
key. And the 54 headings are not labelled data, they are the label space that
`expected_heading` has to be spelled from, so ingest has to run before the set is authored.

## Decisions to make before any of this is written

1. **Account cases.** Either seed a known account and assert the real numbers, or stub
   `account_facts` with a fixed block and only measure that the question routed to `account`
   and quoted the block correctly. The stub is stable across environments, and it stops
   measuring `entitlements` which has its own tests. I lean stub.
2. **Whether Level 3 runs at all in the first pass.** Level 2 is cheap, deterministic given
   the label, and is where the thresholds get tuned. Level 3 costs a second call per case and
   its headline metric needs hand reading. Doing Level 2 first is defensible.
3. **The bar.** Asymmetric, because an invented refund rule reads exactly like the real one
   and an unnecessary handover only wastes a minute. Something like: no ungrounded answer on
   any `privacy` or `terms` case, fallback recall at 1.0 on the `unknown` group, and answer
   rate on the answerable groups as the number to push up under those constraints.
4. **Set size.** At 60 cases one case is 1.7 points, so only large moves are real and a
   threshold sweep that shifts a metric by 2 points is noise. That is worth saying out loud
   before anyone reports a number to three decimals.
5. **When it runs.** By hand, like ingest, is the honest answer while it costs money and needs
   a hand read metric. It is not a CI gate.
