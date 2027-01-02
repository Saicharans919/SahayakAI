// Never forward government identifiers into prompt history, local previews or a PDF.
export function redactFounderText(value: string): string {
  return value.normalize("NFKC").replace(/(?<![\p{L}\p{N}])[A-Z]{5}[\p{Nd}]{4}[A-Z](?![\p{L}\p{N}])/giu,"••••")
    .replace(/(?<!\p{Nd})\p{Nd}{4}[ -]?\p{Nd}{4}[ -]?\p{Nd}{4}(?!\p{Nd})/gu,"••••");
}
