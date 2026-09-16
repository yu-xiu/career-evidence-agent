# DaResume AI Customer Support Assistant

## Overview

The DaResume AI Customer Support Assistant is designed to answer product and policy questions using a grounded RAG workflow, while routing account-specific questions to tools and falling back to human support when confidence is low.

The initial knowledge base contains four Markdown files:

1. `terms.md`: Terms of service, user responsibilities, usage restrictions, and acceptable use policies
2. `privacy.md`: Data collection, storage, privacy practices, and third-party services
3. `contact.md`: Contact information, support channels, and human escalation
4. `faq.md`: Product usage, frequently asked questions, and feature explanations

---

## High-Level Architecture

```text
User Question
      ↓
Intent / Query Classification
      ↓
Retrieve relevant chunks
      ↓
faq.md / privacy.md / terms.md / contact.md
      ↓
LLM generates grounded answer
      ↓
Confidence / retrieval check
      ↓
Low confidence → fallback / contact support
```

A more complete version can also route account-specific questions to tools:

```text
User Question
      ↓
Intent Classification
      ↓
 ┌───────────────┬──────────────┬──────────────┐
 Docs / RAG      Account Tool   Unknown
 ↓               ↓              ↓
 Retrieve        Tool Call      Fallback
 ↓               ↓
 Grounded Answer Structured Answer
```

---

## 1. Knowledge Base Ingestion

Load the four Markdown files and split them into retrievable chunks.

Each chunk should contain metadata describing where it came from.

Example:

```python
{
    "text": "...",
    "source": "privacy.md",
    "category": "privacy"
}
```

Suggested categories:

```text
faq
privacy
terms
contact
```

### Ingestion Workflow

```text
Markdown Files
      ↓
Parse Content
      ↓
Chunk by Heading / Token Size
      ↓
Attach Metadata
      ↓
Generate Embeddings
      ↓
Store in pgvector
```

Recommended stack:

```text
Python
FastAPI
OpenAI Embeddings
PostgreSQL
pgvector
```

---

## 2. Intent Classification

Before retrieval, classify the user's question into a support category.

Example intents:

```text
faq
privacy
terms
contact
account
unknown
```

Example questions:

```text
"Do you store my resume?"
→ privacy

"Why is my match score low?"
→ faq

"How can I contact support?"
→ contact

"What plan am I on?"
→ account
```

Use structured output instead of free-form text.

Example:

```python
from pydantic import BaseModel
from typing import Literal

class IntentResult(BaseModel):
    intent: Literal[
        "faq",
        "privacy",
        "terms",
        "contact",
        "account",
        "unknown"
    ]
    confidence: float
```

---

## 3. Retrieval

Use the classified intent to narrow retrieval.

Example:

```python
retrieve(
    query=user_question,
    filter={"category": intent},
    top_k=4
)
```

If the user asks:

```text
"Do you store my resume?"
```

the system should first search chunks from:

```text
privacy.md
```

### Retrieval Fallback

The router may occasionally classify a question incorrectly.

To reduce failures:

```text
Intent-Specific Retrieval
        ↓
Good Results?
   ↓           ↓
 Yes          No
 ↓             ↓
Answer     Search All Documents
```

Example logic:

```python
results = retrieve_by_intent(question, intent)

if retrieval_quality(results) < threshold:
    results = retrieve_all_documents(question)
```

---

## 4. Grounded Answer Generation

The LLM should answer only from retrieved context.

Example system prompt:

```text
You are DaResume's customer support assistant.

Answer the user's question using only the provided context.

Do not invent product behavior, policies, pricing, privacy rules,
or account information.

If the context does not contain enough information to answer the
question reliably, say that you do not have enough information and
direct the user to support.

Context:
{retrieved_chunks}

Question:
{user_question}
```

This reduces hallucination and keeps policy answers aligned with the official documentation.

---

## 5. Confidence and Retrieval Quality

Do not rely only on an LLM-generated confidence score.

Use several signals.

Possible signals:

```text
Retrieval similarity score
Intent classification confidence
Answer support / groundedness check
Number of relevant retrieved chunks
Source agreement
```

A simple first version can use retrieval similarity:

```python
if top_similarity < 0.65:
    fallback()
```

A more advanced version could combine signals:

```python
confidence = (
    0.5 * retrieval_score
    + 0.3 * intent_confidence
    + 0.2 * answer_support_score
)
```

The exact thresholds should be tuned using evaluation data rather than chosen permanently by intuition.

---

## 6. Answer Support Check

After generating an answer, verify whether the retrieved context actually supports it.

Example evaluation prompt:

```text
Does the retrieved context contain enough evidence
to support the generated answer?

Return:
- yes
- no
```

Possible logic:

```python
if (
    intent_confidence < 0.6
    or top_retrieval_score < 0.65
    or support_check == "no"
):
    fallback()
```

---

## 7. Fallback and Human Escalation

If the system cannot confidently answer the question, it should not guess.

Example fallback:

```text
I couldn't find enough information in DaResume's support
documentation to answer this reliably.

Please contact DaResume support for help.
```

The assistant can then retrieve current support information from:

```text
contact.md
```

This makes human escalation part of the support workflow instead of an error state.

---

## 8. Tool Calling for Account-Specific Questions

Some questions should not be answered from static Markdown files.

Examples:

```text
"What plan am I on?"

"How many analyses do I have left?"

"What's the status of my subscription?"

"When does my plan renew?"
```

These questions should route to tools.

Possible tool functions:

```python
get_user_plan(user_id)

get_usage_remaining(user_id)

get_subscription_status(user_id)
```

Routing example:

```text
User Question
      ↓
Intent Classification
      ↓
 ┌────────────────┬─────────────────┬─────────────┐
 Documentation    Account Data      Unknown
 ↓                ↓                 ↓
 RAG Retrieval    Tool Call         Fallback
 ↓                ↓
 Grounded Answer  Structured Answer
```

This allows the project to demonstrate both RAG and agent/tool-calling behavior.

---

## 9. End-to-End Workflow

```text
User Question
      ↓
classify_intent()
      ↓
Is it account-specific?
      ↓
 ┌───────────────┐
 │ Yes           │
 ↓               │
call_tool()       │
 ↓               │
return result     │
                 │
No ──────────────┘
      ↓
retrieve_by_intent()
      ↓
Retrieval quality check
      ↓
 ┌───────────────────────────┐
 │ Good                      │ Poor
 ↓                           ↓
generate_grounded_answer()   global_retrieval()
 ↓                           ↓
support_check()              Still poor?
 ↓                           ↓
Supported?                   Yes → fallback()
 ↓
Yes → return answer
No  → fallback()
```

---

## 10. Evaluation Dataset

Create a small labeled dataset to evaluate the system.

Example:

```json
{
  "question": "Do you store my resume?",
  "expected_intent": "privacy",
  "expected_source": "privacy.md",
  "should_fallback": false
}
```

Another example:

```json
{
  "question": "Can you guarantee that I will get hired?",
  "expected_intent": "faq",
  "expected_source": "faq.md",
  "should_fallback": false
}
```

Unknown question example:

```json
{
  "question": "Can you tell me the status of a job application I submitted outside DaResume?",
  "expected_intent": "unknown",
  "expected_source": null,
  "should_fallback": true
}
```

---

## 11. Evaluation Metrics

Useful metrics include:

```text
Intent Accuracy
Retrieval Hit@K
Source Accuracy
Fallback Precision
Fallback Recall
Answer Groundedness
Tool Selection Accuracy
Response Relevance
```

### Intent Accuracy

Measures whether the router selected the correct intent.

```text
Predicted: privacy
Expected: privacy
→ correct
```

### Retrieval Hit@K

Checks whether the correct source appears in the top K retrieved chunks.

### Source Accuracy

Checks whether the answer relied on the correct documentation source.

### Fallback Precision / Recall

Measures whether the system falls back when it should and avoids unnecessary fallback when the answer exists.

### Groundedness

Checks whether generated claims are supported by retrieved context.

### Tool Selection Accuracy

Checks whether account-specific questions call the correct tool instead of using RAG.

---

## 12. Suggested Implementation Order

### Phase 1 — Basic RAG

Implement:

```text
Markdown ingestion
Chunking
Embeddings
pgvector storage
Semantic retrieval
Grounded answer generation
```

### Phase 2 — Routing

Add:

```text
Intent classification
Metadata filtering
Intent-specific retrieval
Global retrieval fallback
```

### Phase 3 — Reliability

Add:

```text
Retrieval confidence
Support checks
Fallback behavior
Human escalation
```

### Phase 4 — Tool Calling

Add:

```text
Account information tools
Tool routing
Structured tool responses
```

### Phase 5 — Evaluation

Add:

```text
Labeled evaluation dataset
Intent accuracy
Retrieval metrics
Fallback metrics
Groundedness checks
Tool-selection evaluation
```

---

## 13. Resume-Relevant Engineering Capabilities

This project can demonstrate:

```text
RAG
Embedding-based retrieval
pgvector
Intent routing
Metadata filtering
Structured LLM output
Tool calling
Fallback handling
Grounded generation
Evaluation pipelines
Confidence-based routing
Human escalation
FastAPI backend integration
```

A corresponding resume bullet could eventually be written around the actual implemented functionality, for example:

```text
Built an AI customer support assistant using FastAPI, OpenAI,
and pgvector, implementing intent-based routing, RAG over product
and policy documentation, confidence-based fallback, tool calling,
and evaluation for retrieval and response quality.
```

Only include features in the final resume bullet after they have actually been implemented.
