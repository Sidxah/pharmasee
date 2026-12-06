"""navkb: pipeline 1, the offline build of src/knowledge/knowledge.json.

Deterministic part (B1): PDF text extraction, cantonal Excel parsing, validation, conflict detection,
assembly. No language model, no network call. The data pack (docs/case/data/) is read-only.
"""
