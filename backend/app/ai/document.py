"""Text extraction from uploaded resumes (PDF via PyMuPDF with pypdf fallback; DOCX via python-docx)."""

from __future__ import annotations

import io
import zipfile

PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


class UnsupportedDocument(ValueError):
    pass


def sniff_type(data: bytes, filename: str) -> str:
    """Determine the type from file content (magic bytes), not the client-supplied MIME type."""
    if data.startswith(b"%PDF-"):
        return PDF_MIME
    if data.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if "word/document.xml" in z.namelist():
                    return DOCX_MIME
        except zipfile.BadZipFile:
            pass
    raise UnsupportedDocument("Only PDF and DOCX files are accepted")


def extract_text(data: bytes, mime: str) -> str:
    if mime == PDF_MIME:
        return _pdf_text(data)
    if mime == DOCX_MIME:
        return _docx_text(data)
    raise UnsupportedDocument(mime)


def _pdf_text(data: bytes) -> str:
    try:
        import pymupdf

        with pymupdf.open(stream=data, filetype="pdf") as doc:
            if doc.is_encrypted:
                raise UnsupportedDocument("Encrypted PDFs are not supported")
            return "\n".join(page.get_text("text") for page in doc)
    except UnsupportedDocument:
        raise
    except Exception:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        return "\n".join((p.extract_text() or "") for p in reader.pages)


def _docx_text(data: bytes) -> str:
    import docx

    document = docx.Document(io.BytesIO(data))
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text for cell in row.cells))
    return "\n".join(parts)
