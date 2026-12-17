/**
 * Extract plain text from Jira ADF (Atlassian Document Format) or string bodies.
 */
export function adfToPlainText(node: unknown): string {
  if (node == null) return "";
  if (typeof node === "string") return node.trim();

  if (Array.isArray(node)) {
    return node.map(adfToPlainText).filter(Boolean).join("\n").trim();
  }

  if (typeof node !== "object") return String(node);

  const obj = node as Record<string, unknown>;

  if (typeof obj.text === "string") {
    return obj.text;
  }

  const type = obj.type as string | undefined;
  const content = obj.content;

  if (!content) {
    if (type === "hardBreak") return "\n";
    return "";
  }

  const inner = adfToPlainText(content);

  if (type === "paragraph" || type === "heading" || type === "blockquote") {
    return `${inner}\n`;
  }
  if (type === "listItem") {
    return `• ${inner.replace(/\n+/g, " ").trim()}\n`;
  }
  if (type === "codeBlock") {
    return `${inner}\n`;
  }

  return inner;
}
