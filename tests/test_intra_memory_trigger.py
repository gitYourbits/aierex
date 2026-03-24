from expertease.memory.detectors import detect_cross_chat_reference


def test_cross_chat_trigger_detects_explicit_reference() -> None:
    hit, reason = detect_cross_chat_reference("In my other chat you said something else")
    assert hit is True
    assert reason == "deterministic_cross_chat_reference"
