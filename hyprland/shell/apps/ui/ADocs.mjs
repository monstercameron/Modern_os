// A document for a face: its written lines without the markup, under `title`
// or else the first of them.
export function forFace(text, title) {
  const lines = text.split('\n').map((l) => l.replace(/^#+\s*|\*\*/g, '').trim()).filter(Boolean);
  const head = title ?? lines[0] ?? '';
  if (lines[0] === head) lines.shift();
  return { title: head, tail: lines.slice(-12).join('\n') };
}
