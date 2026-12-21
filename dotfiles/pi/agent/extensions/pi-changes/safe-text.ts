/** File contents and names are data, never terminal escape sequences. */
export function safeText(text: string): string {
  return text.replace(/\t/g, "  ").replace(/\r/g, "").replace(/\n/g, "↵")
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "�");
}
