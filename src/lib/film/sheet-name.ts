/** A short name from a sheet description: its first meaningful line, without markdown marks or the sheet ID. */
export function sheetNameFromBody(body: string): string {
  for (const raw of String(body ?? "").split("\n")) {
    const line = raw.replace(/[#*_`>|]/g, "").replace(/\b[A-Z]{3}-\d{2}(?:-V\d+)?\b/g, "").replace(/^[\s:·\-–—]+|[\s:·\-–—]+$/g, "").trim();
    if (line.length >= 2) return line.slice(0, 40);
  }
  return "";
}
