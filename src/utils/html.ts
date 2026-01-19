// HTML utility functions for sanitizing and formatting
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatBold(text: string): string {
  return `<b>${text}</b>`;
}

export function formatItalic(text: string): string {
  return `<i>${text}</i>`;
}

export function formatUnderline(text: string): string {
  return `<u>${text}</u>`;
}

export function formatFixed(text: string): string {
  return `<code>${text}</code>`;
}