from typing import Optional

from expertease.document_extract import extract_upload_text


class _FakeOcr:
    def extract_text(self, *, content: bytes, filename: Optional[str], content_type: Optional[str]) -> str:
        return "OCR extracted text"


def test_extract_pptx_graceful_on_invalid_file() -> None:
    text = extract_upload_text("deck.pptx", b"not-a-pptx")
    assert text == ""


def test_extract_image_uses_ocr_provider() -> None:
    png_like = b"\x89PNG\r\n\x1a\nrest"
    text = extract_upload_text("scan.png", png_like, content_type="image/png", ocr_provider=_FakeOcr())
    assert "OCR extracted text" in text
