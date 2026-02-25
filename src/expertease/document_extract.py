from __future__ import annotations

from io import BytesIO
import html
import re
import zipfile
from typing import Optional


def extract_upload_text(filename: Optional[str], raw: bytes) -> str:
    name = (filename or "uploaded").lower()
    if name.endswith(".txt") or name.endswith(".md") or name.endswith(".csv"):
        return _decode_text(raw)
    if name.endswith(".docx"):
        return _extract_docx(raw)
    if name.endswith(".pdf"):
        return _extract_pdf(raw)
    return _decode_text(raw)


def _decode_text(raw: bytes) -> str:
    if not raw:
        return ""
    for encoding in ("utf-8", "utf-16", "latin-1"):
        try:
            text = raw.decode(encoding)
            if text.strip():
                return text
        except UnicodeDecodeError:
            continue
    return ""


def _extract_docx(raw: bytes) -> str:
    if not raw:
        return ""
    try:
        with zipfile.ZipFile(BytesIO(raw)) as archive:
            xml_data = archive.read("word/document.xml").decode("utf-8", errors="ignore")
    except Exception:
        return ""
    xml_data = xml_data.replace("</w:p>", "\n")
    xml_data = re.sub(r"<[^>]+>", "", xml_data)
    text = html.unescape(xml_data)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _extract_pdf(raw: bytes) -> str:
    if not raw:
        return ""
    try:
        from pypdf import PdfReader  # type: ignore
    except Exception:
        return ""
    try:
        reader = PdfReader(BytesIO(raw))
        parts = []
        for page in reader.pages:
            parts.append(page.extract_text() or "")
        return "\n\n".join(part.strip() for part in parts if part.strip()).strip()
    except Exception:
        return ""
