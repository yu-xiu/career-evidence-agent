"""Resume upload parsing. Files are read in memory and never persisted."""

import io

from fastapi import HTTPException, UploadFile, status

MAX_BYTES = 5 * 1024 * 1024
ALLOWED = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
    "text/markdown": "txt",
}


async def extract_text(file: UploadFile) -> str:
    kind = ALLOWED.get(file.content_type or "")
    if kind is None:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Upload a PDF, DOCX, TXT, or MD file"
        )

    raw = await file.read()
    if len(raw) > MAX_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File is larger than 5 MB")

    if kind == "txt":
        text = raw.decode("utf-8", errors="ignore")
    elif kind == "pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(raw))
        text = "\n".join(page.extract_text() or "" for page in reader.pages)
    else:
        import docx

        document = docx.Document(io.BytesIO(raw))
        text = "\n".join(p.text for p in document.paragraphs)

    text = text.strip()
    if len(text) < 40:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Could not read enough text from that file. Try pasting it instead.",
        )
    return text
