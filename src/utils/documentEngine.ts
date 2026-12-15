import mammoth from 'mammoth';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { DocBlock } from '../types/browser';
import { triggerBlobDownload } from './spreadsheetEngine';

function createBlockId(prefix: string, idx: number): string {
  return `${prefix}-${Date.now()}-${idx}`;
}

/**
 * Safely parses a real .docx binary file locally into structured DocBlock items
 * using DOMParser on mammoth HTML output so zero raw HTML is ever injected into React.
 */
export async function parseDocxFile(file: File): Promise<DocBlock[]> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const parser = new DOMParser();
  const parsed = parser.parseFromString(result.value, 'text/html');
  const blocks: DocBlock[] = [];

  const nodes = parsed.body.querySelectorAll('h1, h2, h3, h4, p, li, blockquote');
  nodes.forEach((node, idx) => {
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'h1') {
      blocks.push({ id: createBlockId('h1', idx), type: 'h1', text });
    } else if (tag === 'h2') {
      blocks.push({ id: createBlockId('h2', idx), type: 'h2', text });
    } else if (tag === 'h3' || tag === 'h4') {
      blocks.push({ id: createBlockId('h3', idx), type: 'h3', text });
    } else if (tag === 'li') {
      blocks.push({ id: createBlockId('li', idx), type: 'bullet', text });
    } else if (tag === 'blockquote') {
      blocks.push({ id: createBlockId('qt', idx), type: 'quote', text });
    } else {
      if (node.closest('li, blockquote')) return;
      blocks.push({ id: createBlockId('p', idx), type: 'p', text });
    }
  });

  if (blocks.length === 0) {
    const raw = await mammoth.extractRawText({ arrayBuffer });
    const lines = raw.value.split('\n').map((l) => l.trim()).filter(Boolean);
    lines.forEach((line, idx) => {
      blocks.push({
        id: createBlockId('p', idx),
        type: idx === 0 ? 'h1' : 'p',
        text: line,
      });
    });
  }

  return blocks.length
    ? blocks
    : [{ id: createBlockId('p', 0), type: 'p', text: '' }];
}

export function parseMarkdownOrText(content: string): DocBlock[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('### ')) {
      blocks.push({ id: createBlockId('h3', idx), type: 'h3', text: trimmed.slice(4) });
    } else if (trimmed.startsWith('## ')) {
      blocks.push({ id: createBlockId('h2', idx), type: 'h2', text: trimmed.slice(3) });
    } else if (trimmed.startsWith('# ')) {
      blocks.push({ id: createBlockId('h1', idx), type: 'h1', text: trimmed.slice(2) });
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      blocks.push({ id: createBlockId('li', idx), type: 'bullet', text: trimmed.slice(2) });
    } else if (trimmed.startsWith('> ')) {
      blocks.push({ id: createBlockId('qt', idx), type: 'quote', text: trimmed.slice(2) });
    } else {
      blocks.push({ id: createBlockId('p', idx), type: 'p', text: trimmed });
    }
  });
  return blocks.length ? blocks : [{ id: createBlockId('p', 0), type: 'p', text: '' }];
}

export async function exportBlocksToDocx(fileName: string, blocks: DocBlock[]): Promise<void> {
  const safeName = fileName.endsWith('.docx') ? fileName : `${fileName.replace(/\.[^.]+$/, '')}.docx`;

  const children = blocks.map((block) => {
    if (block.type === 'h1') {
      return new Paragraph({
        text: block.text,
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 200 },
      });
    }
    if (block.type === 'h2') {
      return new Paragraph({
        text: block.text,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 120 },
      });
    }
    if (block.type === 'h3') {
      return new Paragraph({
        text: block.text,
        heading: HeadingLevel.HEADING_3,
        spacing: { before: 160, after: 100 },
      });
    }
    if (block.type === 'bullet') {
      return new Paragraph({
        text: block.text,
        bullet: { level: 0 },
        spacing: { after: 80 },
      });
    }
    if (block.type === 'quote') {
      return new Paragraph({
        children: [new TextRun({ text: block.text, italics: true, color: '475569' })],
        indent: { left: 480 },
        spacing: { before: 100, after: 140 },
      });
    }
    return new Paragraph({
      children: [new TextRun({ text: block.text })],
      spacing: { after: 140 },
    });
  });

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, safeName);
}

export function exportBlocksToMarkdown(fileName: string, blocks: DocBlock[]): void {
  const safeName = fileName.endsWith('.md') ? fileName : `${fileName.replace(/\.[^.]+$/, '')}.md`;
  const text = blocks
    .map((b) => {
      if (b.type === 'h1') return `# ${b.text}`;
      if (b.type === 'h2') return `## ${b.text}`;
      if (b.type === 'h3') return `### ${b.text}`;
      if (b.type === 'bullet') return `- ${b.text}`;
      if (b.type === 'quote') return `> ${b.text}`;
      return b.text;
    })
    .join('\n\n');
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8;' });
  triggerBlobDownload(blob, safeName);
}
