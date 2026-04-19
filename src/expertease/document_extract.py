from __future__ import annotations

from io import BytesIO
import html
import imghdr
import logging
import re
import zipfile
from typing import Optional

from expertease.adapters.ocr import OcrProvider

_log = logging.getLogger("expertease.document_extract")


def extract_upload_text(
    filename: Optional[str],
    raw: bytes,
    *,
    content_type: Optional[str] = None,
    ocr_provider: Optional[OcrProvider] = None,
) -> str:
    name = (filename or "uploaded").lower()
    if name.endswith(".txt") or name.endswith(".md") or name.endswith(".csv"):
        return _decode_text(raw)
    if name.endswith(".docx"):
        return _extract_docx(raw)
    if name.endswith(".pptx"):
        return _extract_pptx(raw)
    if name.endswith(".pdf"):
        return _extract_pdf(raw, ocr_provider=ocr_provider, filename=filename, content_type=content_type)
    if _looks_like_image(name, raw, content_type=content_type):
        return _extract_image_ocr(raw, ocr_provider=ocr_provider, filename=filename, content_type=content_type)
    text = _decode_text(raw)
    if text.strip():
        return text
    if ocr_provider:
        return _extract_image_ocr(raw, ocr_provider=ocr_provider, filename=filename, content_type=content_type)
    return ""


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


def _extract_pptx(raw: bytes) -> str:
    if not raw:
        return ""
    try:
        with zipfile.ZipFile(BytesIO(raw)) as archive:
            names = [n for n in archive.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")]
            names.sort()
            parts: list[str] = []
            for slide_name in names:
                xml_data = archive.read(slide_name).decode("utf-8", errors="ignore")
                xml_data = re.sub(r"<a:br\\s*/>", "\n", xml_data)
                xml_data = re.sub(r"<[^>]+>", " ", xml_data)
                clean = html.unescape(xml_data)
                clean = re.sub(r"\\s+", " ", clean).strip()
                if clean:
                    parts.append(clean)
        return "\n\n".join(parts).strip()
    except Exception:
        return ""


def _extract_pdf(
    raw: bytes,
    *,
    ocr_provider: Optional[OcrProvider],
    filename: Optional[str],
    content_type: Optional[str],
) -> str:
    if not raw:
        return ""
    try:
        from pypdf import PdfReader  # type: ignore
    except Exception:
        return _extract_pdf_via_ocr(raw, ocr_provider=ocr_provider, filename=filename, content_type=content_type)
    try:
        reader = PdfReader(BytesIO(raw))
        parts = []
        for page in reader.pages:
            parts.append(page.extract_text() or "")
        text = "\n\n".join(part.strip() for part in parts if part.strip()).strip()
        if text:
            return text
        return _extract_pdf_via_ocr(raw, ocr_provider=ocr_provider, filename=filename, content_type=content_type)
    except Exception:
        return _extract_pdf_via_ocr(raw, ocr_provider=ocr_provider, filename=filename, content_type=content_type)


def _extract_pdf_via_ocr(
    raw: bytes,
    *,
    ocr_provider: Optional[OcrProvider],
    filename: Optional[str],
    content_type: Optional[str],
) -> str:
    if not ocr_provider:
        return ""
    try:
        import fitz  # type: ignore
    except Exception:
        return ""
    try:
        pdf = fitz.open(stream=raw, filetype="pdf")
        pages = []
        for idx, page in enumerate(pdf):
            pix = page.get_pixmap(dpi=220, alpha=False)
            # Prefer PNG; some PyMuPDF builds differ—fall back if needed.
            try:
                img_bytes = pix.tobytes("png")
            except Exception:
                img_bytes = pix.tobytes("ppm")
            text = ocr_provider.extract_text(
                content=img_bytes,
                filename=f"{filename or 'document'}.page{idx+1}.png",
                content_type="image/png",
            )
            if text.strip():
                pages.append(text.strip())
        return "\n\n".join(pages).strip()
    except Exception as exc:
        _log.warning("PDF raster OCR failed for %s: %s", filename or "document", exc)
        return ""


def _extract_image_ocr(
    raw: bytes,
    *,
    ocr_provider: Optional[OcrProvider],
    filename: Optional[str],
    content_type: Optional[str],
) -> str:
    if not ocr_provider:
        return ""
    try:
        return ocr_provider.extract_text(content=raw, filename=filename, content_type=content_type)
    except Exception:
        return ""


def _looks_like_image(name: str, raw: bytes, *, content_type: Optional[str]) -> bool:
    if content_type and content_type.startswith("image/"):
        return True
    if any(name.endswith(ext) for ext in (".png", ".jpg", ".jpeg", ".bmp", ".gif", ".tif", ".tiff", ".webp")):
        return True
    detected = imghdr.what(None, h=raw[:64])
    return detected is not None
