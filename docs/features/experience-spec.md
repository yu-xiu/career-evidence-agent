# Experience spec

Experience is the store of what the person has done. The evidence agent and interview tools read it on request. Analysis writes to it after the score is fixed. Path: `/experience`. Public story: `/features/experience`.

Related: [`resume-analysis-spec.md`](./resume-analysis-spec.md), [`evidence-spec.md`](./evidence-spec.md), [`interview-spec.md`](./interview-spec.md).

## Cards

Each card is one resume entry: a heading and its bullets, as written. Roles and projects sit in one list. The person can add, edit, or delete an entry. Add by hand when ingest missed something.

Nothing here raises a match score until it is also on the resume and the person analyzes that job again.

Create and update also embed text into `memory_chunks`. Search uses `match_memory_chunks`.

## From a screenshot

The person can paste, drop, or browse to a screenshot of their own work: a resume, a profile page, a review, an internal wiki. Up to 4 images per read. A vision model transcribes each heading and its bullets into draft entries.

Drafts are not saved. Each one opens in the ordinary entry form, and the person corrects it and saves, or discards it. A screenshot crops a line and a metric can be misread, so the person files it, not the machine. The images are read in memory and never stored.

The read is a model call, counted as `screenshot_read` and capped. Free gets 8 a month and the paid plans include it. `POST /memory/screenshots` runs `entitlements.require` before the model call, so a refused read costs nothing, and the importer shows the upgrade card in place of the drop zone. It also reads `GET /account` when it opens, so a plan already at zero says so before anyone picks four images.

## Ingest from analysis

Ingest runs after the verdict. It tries not to double file.

1. The same employer with overlapping dates is treated as the same role. A promotion with touching dates stays two entries.
2. A project whose embedding is at or above `duplicate_similarity` (0.86) is parked in `memory_duplicates`, not merged.
3. If this exact resume hash is already in Experience, ingest skips the model call.

The person then chooses merge, keep both, or discard. The machine does not merge on its own. A wrong merge would delete real work.

Deleting an analysis does not delete Experience.

## Evidence Agent

Scan searches these entries when the person clicks Scan on an analysis. It names the closest item, says what it covers, and lists up to three steps to turn it into proof. It does not write those steps onto the resume.

## What is not built

Supabase Storage for raw resume files or screenshots. Experience holds text entries, not the original upload.
