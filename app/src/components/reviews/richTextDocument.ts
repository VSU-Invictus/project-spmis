import type { ReviewDocument, RichTextRun, ReviewBlock } from './ReviewDocumentView';

function parseInlineRuns(text: string): RichTextRun[] {
  if (!text) return [{ text: '' }];

  const runs: RichTextRun[] = [];
  // Match ***bold italic***, **bold**, or *italic*
  const tokenRegex = /(\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|\*([^*\n]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: text.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined) {
      runs.push({ text: match[2], bold: true, italic: true });
    } else if (match[3] !== undefined) {
      runs.push({ text: match[3], bold: true });
    } else if (match[4] !== undefined) {
      runs.push({ text: match[4], italic: true });
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex) });
  }

  return runs.length > 0 ? runs : [{ text }];
}

export function serializeEditorTextToDocument(rawText: string): ReviewDocument {
  const normalized = rawText.replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return {
      blocks: [
        {
          type: 'paragraph',
          content: [{ text: '' }],
        },
      ],
    };
  }

  const lines = normalized.split('\n');
  const blocks: ReviewBlock[] = [];
  let paragraphLines: string[] = [];
  let bulletItems: RichTextRun[][] = [];
  let orderedItems: RichTextRun[][] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      const joined = paragraphLines.join('\n');
      blocks.push({
        type: 'paragraph',
        content: parseInlineRuns(joined),
      });
      paragraphLines = [];
    }
  };

  const flushBullets = () => {
    if (bulletItems.length > 0) {
      blocks.push({
        type: 'bullet_list',
        items: bulletItems,
      });
      bulletItems = [];
    }
  };

  const flushOrdered = () => {
    if (orderedItems.length > 0) {
      blocks.push({
        type: 'ordered_list',
        items: orderedItems,
      });
      orderedItems = [];
    }
  };

  for (const line of lines) {
    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    const orderedMatch = line.match(/^\s*\d+\.\s+(.*)$/);

    if (bulletMatch) {
      flushParagraph();
      flushOrdered();
      bulletItems.push(parseInlineRuns(bulletMatch[1] || ' '));
    } else if (orderedMatch) {
      flushParagraph();
      flushBullets();
      orderedItems.push(parseInlineRuns(orderedMatch[1] || ' '));
    } else if (line.trim() === '') {
      flushParagraph();
      flushBullets();
      flushOrdered();
    } else {
      flushBullets();
      flushOrdered();
      paragraphLines.push(line);
    }
  }

  flushParagraph();
  flushBullets();
  flushOrdered();

  if (blocks.length === 0) {
    return {
      blocks: [
        {
          type: 'paragraph',
          content: [{ text: normalized.trim() }],
        },
      ],
    };
  }

  return { blocks };
}

function serializeRunsToText(runs: readonly RichTextRun[]): string {
  return runs
    .map((run) => {
      const text = run.text ?? '';
      if (!text) return '';
      if (run.bold && run.italic) return `***${text}***`;
      if (run.bold) return `**${text}**`;
      if (run.italic) return `*${text}*`;
      return text;
    })
    .join('');
}

export function deserializeDocumentToEditorText(
  document?: ReviewDocument | null,
  fallbackText?: string | null
): string {
  const blocks = document?.blocks ?? [];
  if (blocks.length === 0) {
    return fallbackText ?? '';
  }

  return blocks
    .map((block) => {
      if (block.type === 'paragraph') {
        return serializeRunsToText(block.content);
      }
      if (block.type === 'bullet_list') {
        return block.items.map((item) => `- ${serializeRunsToText(item)}`).join('\n');
      }
      if (block.type === 'ordered_list') {
        return block.items.map((item, idx) => `${idx + 1}. ${serializeRunsToText(item)}`).join('\n');
      }
      return '';
    })
    .filter(Boolean)
    .join('\n\n');
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c] ?? c
  );
}

function serializeRunsToHtml(runs: readonly RichTextRun[]): string {
  return runs
    .map((run) => {
      const escaped = escapeHtml(run.text ?? '').replace(/\n/g, '<br>');
      if (!escaped) return '';
      if (run.bold && run.italic) return `<strong><em>${escaped}</em></strong>`;
      if (run.bold) return `<strong>${escaped}</strong>`;
      if (run.italic) return `<em>${escaped}</em>`;
      return escaped;
    })
    .join('');
}

export function deserializeDocumentToEditorHtml(
  document?: ReviewDocument | null,
  fallbackText?: string | null
): string {
  const blocks = document?.blocks ?? [];
  if (blocks.length === 0) {
    if (!fallbackText) return '';
    return escapeHtml(fallbackText).replace(/\n/g, '<br>');
  }

  const parts = blocks
    .map((block) => {
      if (block.type === 'paragraph') {
        const inner = serializeRunsToHtml(block.content);
        return inner ? `<p>${inner}</p>` : '';
      }
      if (block.type === 'bullet_list') {
        const items = block.items
          .map((item) => `<li>${serializeRunsToHtml(item)}</li>`)
          .join('');
        return items ? `<ul>${items}</ul>` : '';
      }
      if (block.type === 'ordered_list') {
        const items = block.items
          .map((item) => `<li>${serializeRunsToHtml(item)}</li>`)
          .join('');
        return items ? `<ol>${items}</ol>` : '';
      }
      return '';
    })
    .filter(Boolean);

  return parts.join('');
}

interface InlineFormat {
  bold?: boolean;
  italic?: boolean;
}

function parseExplicitBoldStyle(element: HTMLElement): boolean | undefined {
  const weight = element.style?.fontWeight?.trim().toLowerCase() ?? '';
  if (!weight) return undefined;
  if (weight === 'normal' || weight === 'lighter') return false;
  if (weight === 'bold' || weight === 'bolder') return true;
  const numeric = Number(weight);
  if (Number.isFinite(numeric)) return numeric >= 600;
  return undefined;
}

function parseExplicitItalicStyle(element: HTMLElement): boolean | undefined {
  const style = element.style?.fontStyle?.trim().toLowerCase() ?? '';
  if (!style) return undefined;
  if (style === 'normal') return false;
  if (style === 'italic' || style === 'oblique') return true;
  return undefined;
}

function resolveElementInlineFormat(element: HTMLElement, parentFormat: InlineFormat): InlineFormat {
  const tag = element.tagName.toLowerCase();
  const explicitBold = parseExplicitBoldStyle(element);
  const explicitItalic = parseExplicitItalicStyle(element);

  const bold =
    explicitBold !== undefined
      ? explicitBold
      : Boolean(parentFormat.bold || tag === 'strong' || tag === 'b');
  const italic =
    explicitItalic !== undefined
      ? explicitItalic
      : Boolean(parentFormat.italic || tag === 'em' || tag === 'i');

  return { bold, italic };
}

function appendTextRun(runs: RichTextRun[], rawText: string, format: InlineFormat): void {
  const text = rawText.replace(/\u200B/g, '');
  if (!text) return;

  const bold = format.bold || undefined;
  const italic = format.italic || undefined;
  const previous = runs[runs.length - 1];
  if (previous && Boolean(previous.bold) === Boolean(bold) && Boolean(previous.italic) === Boolean(italic)) {
    previous.text = `${previous.text ?? ''}${text}`;
    return;
  }
  runs.push({ text, ...(bold ? { bold: true } : {}), ...(italic ? { italic: true } : {}) });
}

const IGNORED_NON_CONTENT_TAGS = new Set([
  'style',
  'script',
  'noscript',
  'template',
  'head',
  'meta',
  'title',
  'link',
  'svg',
]);

function appendInlineNode(node: Node, runs: RichTextRun[], format: InlineFormat): void {
  if (node.nodeType === Node.TEXT_NODE) {
    appendTextRun(runs, node.nodeValue ?? '', format);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;

  const element = node as HTMLElement;
  const tag = element.tagName.toLowerCase();
  if (IGNORED_NON_CONTENT_TAGS.has(tag)) return;
  if (tag === 'br') {
    appendTextRun(runs, '\n', format);
    return;
  }

  const childFormat = resolveElementInlineFormat(element, format);
  for (const child of Array.from(element.childNodes)) {
    appendInlineNode(child, runs, childFormat);
  }

  if ((tag === 'p' || tag === 'div' || tag === 'li') && runs.length > 0 && !runs[runs.length - 1].text?.endsWith('\n')) {
    appendTextRun(runs, '\n', format);
  }
}

function serializeInlineNodes(nodes: Iterable<Node>, initialFormat: InlineFormat = {}): RichTextRun[] {
  const runs: RichTextRun[] = [];
  for (const node of nodes) appendInlineNode(node, runs, initialFormat);
  return runs.length > 0 ? runs : [{ text: '' }];
}

function trimTrailingListItemNewlines(runs: readonly RichTextRun[]): RichTextRun[] {
  const result = runs.map((run) => ({ ...run }));
  while (result.length > 0) {
    const last = result[result.length - 1];
    const trimmedText = (last.text ?? '').replace(/\n+$/u, '');
    if (trimmedText.length > 0) {
      last.text = trimmedText;
      break;
    }
    result.pop();
  }
  return result.length > 0 ? result : [{ text: '' }];
}

function runsHaveContent(runs: readonly RichTextRun[]): boolean {
  return runs.some((run) => Boolean(run.text?.trim()));
}

function hasStructuralDescendant(element: HTMLElement): boolean {
  return element.querySelector('p, div, ul, ol, li') !== null;
}

/** Build the review contract document from editor nodes without parsing user text as markup. */
export function serializeEditorDomToDocument(root: HTMLElement): ReviewDocument {
  const blocks: ReviewBlock[] = [];

  const appendListBlock = (element: HTMLElement, inheritedFormat: InlineFormat) => {
    const rawTag = element.tagName.toLowerCase();
    const listTag = rawTag === 'ol' ? 'ol' : 'ul';
    const listType = listTag === 'ul' ? 'bullet_list' : 'ordered_list';
    let items: RichTextRun[][] = [];
    let prose: RichTextRun[][] = [];
    let inlineProse: RichTextRun[] = [];
    let canContinueItem = false;

    const mergeIntoPreviousBulletList = rawTag === 'li';
    const flushItems = () => {
      if (items.length === 0) return;
      const previousBlock = blocks[blocks.length - 1];
      if (mergeIntoPreviousBulletList && previousBlock && previousBlock.type === 'bullet_list') {
        previousBlock.items.push(...items);
      } else {
        blocks.push({ type: listType, items });
      }
      items = [];
    };

    const finishParagraph = () => {
      const content = inlineProse;
      inlineProse = [];
      if (!runsHaveContent(content)) return;

      // Discard indentation around the prose while keeping whitespace between its runs.
      while (!content[0].text.trim()) content.shift();
      while (!content[content.length - 1].text.trim()) content.pop();
      content[0].text = content[0].text.trimStart();
      const lastRun = content[content.length - 1];
      lastRun.text = lastRun.text.trimEnd();
      prose.push(content);
    };

    const flushProse = () => {
      finishParagraph();
      if (prose.length === 0) return;
      flushItems();
      for (const content of prose) blocks.push({ type: 'paragraph', content });
      prose = [];
    };

    const appendItem = (runs: RichTextRun[]) => {
      if (!runsHaveContent(runs)) return;
      finishParagraph();

      const previousItem = items[items.length - 1];
      if (listTag === 'ol' && canContinueItem && previousItem) {
        // Keep the two real rows in one ordered block so the second row keeps its number.
        for (const paragraph of prose) {
          if (!previousItem[previousItem.length - 1].text.endsWith('\n')) {
            appendTextRun(previousItem, '\n', {});
          }
          for (const run of paragraph) appendTextRun(previousItem, run.text, run);
        }
        prose = [];
      } else {
        flushProse();
      }

      items.push(runs);
      canContinueItem = true;
    };

    const appendNestedList = (list: HTMLElement, tag: string, format: InlineFormat) => {
      flushProse();
      if (tag === listTag) {
        // Keep prose from borrowing a row across two separate DOM lists.
        canContinueItem = false;
        collectFromListContainer(list, format);
        flushProse();
        canContinueItem = false;
      } else {
        flushItems();
        appendListBlock(list, format);
      }
    };

    const collectFromListContainer = (container: HTMLElement, format: InlineFormat) => {
      for (const child of Array.from(container.childNodes)) {
        if (child.nodeType !== Node.ELEMENT_NODE) {
          appendInlineNode(child, inlineProse, format);
          continue;
        }
        const childEl = child as HTMLElement;
        const childTag = childEl.tagName.toLowerCase();
        if (IGNORED_NON_CONTENT_TAGS.has(childTag)) continue;
        const childFormat = resolveElementInlineFormat(childEl, format);

        if (childTag === 'li') {
          collectListItem(childEl, childFormat);
        } else if (childTag === 'ul' || childTag === 'ol') {
          appendNestedList(childEl, childTag, childFormat);
        } else if (childTag === 'p' || childTag === 'div') {
          finishParagraph();
          collectFromListContainer(childEl, childFormat);
          finishParagraph();
        } else if (childEl.querySelector('p, div, li, ul, ol')) {
          collectFromListContainer(childEl, childFormat);
        } else {
          appendInlineNode(child, inlineProse, format);
        }
      }
    };

    const collectListItem = (liElement: HTMLElement, liFormat: InlineFormat) => {
      const hasBlockChild = liElement.querySelector('p, div, ul, ol') !== null;
      const filterBlockIndentation = (nodes: readonly Node[]) =>
        hasBlockChild
          ? nodes.filter(
              (node) => node.nodeType !== Node.TEXT_NODE || /\S/.test(node.nodeValue ?? '')
            )
          : nodes;

      if (!liElement.querySelector('ul, ol')) {
        const runs = trimTrailingListItemNewlines(
          serializeInlineNodes(filterBlockIndentation(Array.from(liElement.childNodes)), liFormat)
        );
        appendItem(runs);
        return;
      }

      let inlineSegment: Node[] = [];
      const flushInlineSegment = () => {
        if (inlineSegment.length === 0) return;
        const runs = trimTrailingListItemNewlines(
          serializeInlineNodes(filterBlockIndentation(inlineSegment), liFormat)
        );
        inlineSegment = [];
        appendItem(runs);
      };

      const walkItemChildren = (nodes: readonly Node[], currentFormat: InlineFormat) => {
        for (const child of nodes) {
          if (child.nodeType !== Node.ELEMENT_NODE) {
            inlineSegment.push(child);
            continue;
          }
          const childEl = child as HTMLElement;
          const childTag = childEl.tagName.toLowerCase();
          if (IGNORED_NON_CONTENT_TAGS.has(childTag)) continue;
          const nextFormat = resolveElementInlineFormat(childEl, currentFormat);
          if (childTag === 'ul' || childTag === 'ol') {
            flushInlineSegment();
            appendNestedList(childEl, childTag, nextFormat);
          } else if (childEl.querySelector('ul, ol')) {
            flushInlineSegment();
            walkItemChildren(Array.from(childEl.childNodes), nextFormat);
          } else {
            inlineSegment.push(child);
          }
        }
      };

      walkItemChildren(Array.from(liElement.childNodes), liFormat);
      flushInlineSegment();
    };

    if (rawTag === 'li') {
      collectListItem(element, inheritedFormat);
    } else {
      collectFromListContainer(element, inheritedFormat);
    }
    flushProse();
    flushItems();
  };

  const appendNodes = (nodes: readonly Node[], inheritedFormat: InlineFormat = {}) => {
    let inlineNodes: Node[] = [];
    const flushInlineParagraph = () => {
      if (inlineNodes.length === 0) return;
      const content = serializeInlineNodes(inlineNodes, inheritedFormat);
      inlineNodes = [];
      if (runsHaveContent(content)) blocks.push({ type: 'paragraph', content });
    };

    for (const node of nodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) {
        inlineNodes.push(node);
        continue;
      }

      const element = node as HTMLElement;
      const tag = element.tagName.toLowerCase();
      if (IGNORED_NON_CONTENT_TAGS.has(tag)) continue;
      const nextFormat = resolveElementInlineFormat(element, inheritedFormat);
      if (tag === 'ul' || tag === 'ol' || tag === 'li') {
        flushInlineParagraph();
        appendListBlock(element, nextFormat);
      } else if (tag === 'p' || tag === 'div') {
        flushInlineParagraph();
        const children = Array.from(element.childNodes);
        if (hasStructuralDescendant(element)) {
          appendNodes(children, nextFormat);
        } else {
          blocks.push({ type: 'paragraph', content: serializeInlineNodes(children, nextFormat) });
        }
      } else if (hasStructuralDescendant(element)) {
        flushInlineParagraph();
        appendNodes(Array.from(element.childNodes), nextFormat);
      } else {
        inlineNodes.push(node);
      }
    }
    flushInlineParagraph();
  };

  appendNodes(Array.from(root.childNodes));

  return blocks.length > 0
    ? { blocks }
    : { blocks: [{ type: 'paragraph', content: [{ text: '' }] }] };
}

/**
 * Parse untrusted clipboard HTML in an inert DOMParser document (never via live element.innerHTML)
 * so inline event handlers like `<img src=x onerror=...>` or `<script>` cannot execute, and strip
 * non-content elements (`style`, `script`, `noscript`, `template`) before serializing.
 */
export function parseClipboardHtmlToDocument(pastedHtml: string): ReviewDocument {
  // DOMParser always parses with scripting disabled, which causes HTML5 to close <head><noscript>
  // on text content and spill <noscript> inner text into <body>. Remove <noscript> blocks first.
  const withoutNoscript = pastedHtml.replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '');
  const parsedDoc = new DOMParser().parseFromString(withoutNoscript, 'text/html');
  const body = parsedDoc.body;
  for (const ignored of Array.from(
    body.querySelectorAll('style, script, noscript, template, head, meta, title, link, svg')
  )) {
    ignored.remove();
  }
  return serializeEditorDomToDocument(body);
}

function placeCaretAtEnd(element: HTMLElement): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const selection = window.getSelection?.();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function buildFragmentFromCleanHtml(ownerDocument: Document, cleanHtml: string): {
  fragment: DocumentFragment;
  lastNode: Node | null;
} {
  const parsed = new DOMParser().parseFromString(cleanHtml, 'text/html');
  const fragment = ownerDocument.createDocumentFragment();
  let lastNode: Node | null = null;
  for (const child of Array.from(parsed.body.childNodes)) {
    lastNode = fragment.appendChild(ownerDocument.importNode(child, true));
  }
  return { fragment, lastNode };
}

/**
 * Insert sanitized editor HTML at the current selection so browsers do not unwrap
 * single-item pasted lists (`<ul><li><p>...</p></li></ul>`).
 * Prefers `document.execCommand('insertHTML')` to preserve native `Ctrl+Z` undo history
 * and avoid nesting block lists inside `<p>` or `<strong>` tags, with a block-aware
 * DOM fallback for environments where `execCommand` is unavailable (e.g., jsdom).
 */
export function insertCleanHtmlIntoEditor(editor: HTMLElement, cleanHtml: string): void {
  if (!cleanHtml) return;
  const ownerDocument = editor.ownerDocument ?? document;

  if (typeof ownerDocument.execCommand === 'function') {
    try {
      editor.focus();
      if (ownerDocument.execCommand('insertHTML', false, cleanHtml)) {
        return;
      }
    } catch {
      // Fall through to DOM insertion in environments like jsdom where execCommand is unimplemented.
    }
  }

  const isEmpty =
    !(editor.textContent ?? '').replace(/[\n\r\t\u200B-\u200D\uFEFF]/g, '').trim() &&
    !editor.querySelector('ul, ol, li');
  if (isEmpty) {
    const { fragment } = buildFragmentFromCleanHtml(ownerDocument, cleanHtml);
    editor.replaceChildren(fragment);
    placeCaretAtEnd(editor);
    return;
  }

  const selection = typeof window !== 'undefined' ? window.getSelection?.() : null;
  if (selection && selection.rangeCount > 0 && editor.contains(selection.anchorNode)) {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const { fragment, lastNode } = buildFragmentFromCleanHtml(ownerDocument, cleanHtml);
    const hasBlockNodes = /<(ul|ol|p|div)\b/i.test(cleanHtml);

    let topLevelAnchorChild: Node | null = range.startContainer;
    while (topLevelAnchorChild && topLevelAnchorChild.parentNode !== editor) {
      topLevelAnchorChild = topLevelAnchorChild.parentNode;
    }

    if (
      hasBlockNodes &&
      topLevelAnchorChild &&
      topLevelAnchorChild !== editor &&
      topLevelAnchorChild.nodeType === Node.ELEMENT_NODE
    ) {
      topLevelAnchorChild.parentNode?.insertBefore(fragment, topLevelAnchorChild.nextSibling);
    } else {
      range.insertNode(fragment);
    }

    if (lastNode && lastNode.parentNode) {
      const nextRange = ownerDocument.createRange();
      nextRange.setStartAfter(lastNode);
      nextRange.collapse(true);
      selection.removeAllRanges();
      selection.addRange(nextRange);
    }
    return;
  }

  const { fragment } = buildFragmentFromCleanHtml(ownerDocument, cleanHtml);
  editor.appendChild(fragment);
  placeCaretAtEnd(editor);
}

const INLINE_COLOR_PROPERTIES = [
  'color',
  '-webkit-text-fill-color',
  'background-color',
  'background',
] as const;

/**
 * Strip pasted inline foreground/background colors so editor text always uses readable theme colors.
 * Only mutates elements that actually carry foreign color attributes or inline color properties so
 * unaffected DOM nodes and the browser's undo stack are not disturbed.
 */
export function stripEditorDomColors(root: HTMLElement): boolean {
  let mutated = false;
  for (const nonContentTag of Array.from(root.querySelectorAll('style, script, noscript, template'))) {
    nonContentTag.remove();
    mutated = true;
  }
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('[style], [color], [bgcolor]'))) {
    if (element.hasAttribute('color')) {
      element.removeAttribute('color');
      mutated = true;
    }
    if (element.hasAttribute('bgcolor')) {
      element.removeAttribute('bgcolor');
      mutated = true;
    }
    if (element.style) {
      let removedStyleProperty = false;
      for (const prop of INLINE_COLOR_PROPERTIES) {
        if (element.style.getPropertyValue(prop)) {
          element.style.removeProperty(prop);
          removedStyleProperty = true;
          mutated = true;
        }
      }
      if (removedStyleProperty && !element.getAttribute('style')?.trim()) {
        element.removeAttribute('style');
      }
    }
  }
  return mutated;
}

/** Remove empty list rows when the editor loses focus, but keep empty paragraphs editable. */
export function removeEmptyListItemsFromEditorDom(root: HTMLElement): boolean {
  let removedAny = false;
  const listElements = Array.from(root.querySelectorAll('ul, ol, li')).reverse();

  for (const element of listElements) {
    if (element.matches('li') && !element.parentElement?.closest('ul, ol')) continue;
    if (element.textContent?.replace(/\u200B/g, '').trim()) continue;

    element.remove();
    removedAny = true;
  }

  return removedAny;
}
