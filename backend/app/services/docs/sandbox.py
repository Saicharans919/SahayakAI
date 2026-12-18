"""Prompt-injection-isolated untrusted document wrapper (A08)."""

from dataclasses import dataclass

from app.prompts.loader import render_prompt

_, UNTRUSTED_SYSTEM_INSTRUCTION = render_prompt(
    "document_sandbox",
    "untrusted_system_instruction",
)


@dataclass(frozen=True, slots=True)
class UntrustedDocumentWrapper:
    system_instruction: str
    user_payload: str
    tool_calling_enabled: bool = False


def wrap_untrusted_ocr_text(redacted_ocr_text: str) -> UntrustedDocumentWrapper:
    """Wrap redacted scanned text inside an isolated zero-tool-privilege envelope."""
    safe_text = redacted_ocr_text.replace("</UNTRUSTED_DOCUMENT_DATA>", "[TAG_ESCAPED]")
    payload = f"<UNTRUSTED_DOCUMENT_DATA>\n{safe_text}\n</UNTRUSTED_DOCUMENT_DATA>"
    return UntrustedDocumentWrapper(
        system_instruction=UNTRUSTED_SYSTEM_INSTRUCTION.strip(),
        user_payload=payload,
        tool_calling_enabled=False,
    )
