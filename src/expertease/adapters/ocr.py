from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
import base64
import json
from typing import Dict, Optional, Protocol
from urllib import request as urllib_request


class OcrProvider(Protocol):
    def extract_text(self, *, content: bytes, filename: Optional[str], content_type: Optional[str]) -> str:
        ...


@dataclass(frozen=True)
class HttpOcrProvider:
    endpoint: str
    api_key: Optional[str] = None
    timeout_s: int = 30

    def extract_text(self, *, content: bytes, filename: Optional[str], content_type: Optional[str]) -> str:
        payload = json.dumps(
            {
                "filename": filename or "",
                "content_type": content_type or "",
                "content_b64": base64.b64encode(content).decode("ascii"),
            }
        ).encode("utf-8")
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        req = urllib_request.Request(self.endpoint, data=payload, headers=headers, method="POST")
        with urllib_request.urlopen(req, timeout=self.timeout_s) as resp:
            body = resp.read().decode("utf-8")
        data = json.loads(body)
        return str(data.get("text", "") or "").strip()


@dataclass(frozen=True)
class LocalTesseractOcrProvider:
    language: str = "eng"

    def extract_text(self, *, content: bytes, filename: Optional[str], content_type: Optional[str]) -> str:
        try:
            import pytesseract  # type: ignore
            from PIL import Image  # type: ignore
        except Exception:
            return ""
        try:
            with Image.open(BytesIO(content)) as image:
                # PyMuPDF PNG pixmaps are often RGBA; Tesseract is more reliable on RGB.
                image = image.convert("RGB")
                text = pytesseract.image_to_string(image, lang=self.language)
                return str(text or "").strip()
        except Exception:
            return ""


@dataclass(frozen=True)
class LocalPaddleOcrProvider:
    language: str = "en"

    def extract_text(self, *, content: bytes, filename: Optional[str], content_type: Optional[str]) -> str:
        try:
            import numpy as np  # type: ignore
            from PIL import Image  # type: ignore
            from paddleocr import PaddleOCR  # type: ignore
        except Exception:
            return ""
        try:
            with Image.open(BytesIO(content)) as image:
                arr = np.array(image.convert("RGB"))
            ocr = PaddleOCR(use_angle_cls=True, lang=self.language, show_log=False)
            result = ocr.ocr(arr, cls=True)
            lines = []
            for item in result or []:
                for _, text_info in item:
                    if isinstance(text_info, (list, tuple)) and text_info:
                        lines.append(str(text_info[0]))
            return "\n".join(line for line in lines if line.strip()).strip()
        except Exception:
            return ""
