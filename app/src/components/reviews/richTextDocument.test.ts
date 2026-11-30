// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { extractPlainText } from '../../lib/rules/review';
import { ReviewDocumentView } from './ReviewDocumentView';
import { ReviewFormModal } from './ReviewFormModal';
import {
  deserializeDocumentToEditorHtml,
  removeEmptyListItemsFromEditorDom,
  serializeEditorDomToDocument,
  stripEditorDomColors,
} from './richTextDocument';
import type { ReviewDocument } from './ReviewDocumentView';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

function nodeSnapshot(node: Node): unknown {
  if (node.nodeType === Node.TEXT_NODE) return ['text', node.nodeValue];
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const element = node as Element;
  return [element.tagName.toLowerCase(), ...Array.from(element.childNodes).map(nodeSnapshot)];
}

describe('serializeEditorDomToDocument', () => {
  it('preserves literal asterisks in text and plain search text', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<p>5*4*3</p><p>Earned A* in Calculus and A* in Physics</p>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      { type: 'paragraph', content: [{ text: '5*4*3' }] },
      { type: 'paragraph', content: [{ text: 'Earned A* in Calculus and A* in Physics' }] },
    ]);
    expect(extractPlainText(documentValue)).toBe('5*4*3 Earned A* in Calculus and A* in Physics');
  });

  it('does not reinterpret paragraph text that starts with list markers', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<p>2026. Graduated top of class</p><p>- literal dash</p>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      { type: 'paragraph', content: [{ text: '2026. Graduated top of class' }] },
      { type: 'paragraph', content: [{ text: '- literal dash' }] },
    ]);
    expect(extractPlainText(documentValue)).toBe('2026. Graduated top of class - literal dash');
  });

  it('preserves actual formatting and list structure from editor nodes', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<p><strong>Bold</strong> and <em>italic</em></p><ul><li>One</li><li><b>Two</b></li></ul><ol><li>First</li></ol>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      {
        type: 'paragraph',
        content: [
          { text: 'Bold', bold: true },
          { text: ' and ' },
          { text: 'italic', italic: true },
        ],
      },
      { type: 'bullet_list', items: [[{ text: 'One' }], [{ text: 'Two', bold: true }]] },
      { type: 'ordered_list', items: [[{ text: 'First' }]] },
    ]);
  });

  it('preserves lists nested in browser-generated div and paragraph wrappers', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<div><p>Lead text</p><div><ul><li><strong>Bullet One</strong></li><li>Bullet Two</li></ul></div><div><ol><li><em>Number One</em></li><li>Number Two</li></ol></div></div>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      { type: 'paragraph', content: [{ text: 'Lead text' }] },
      {
        type: 'bullet_list',
        items: [[{ text: 'Bullet One', bold: true }], [{ text: 'Bullet Two' }]],
      },
      {
        type: 'ordered_list',
        items: [[{ text: 'Number One', italic: true }], [{ text: 'Number Two' }]],
      },
    ]);
  });

  it('removes empty list rows on blur and excludes them from the saved document', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ul><li>Bullet</li><li><br></li></ul><ol><li><br></li><li>Numbered</li></ol><ul><li></li></ul>';

    expect(serializeEditorDomToDocument(editor).blocks).toEqual([
      { type: 'bullet_list', items: [[{ text: 'Bullet' }]] },
      { type: 'ordered_list', items: [[{ text: 'Numbered' }]] },
    ]);

    expect(removeEmptyListItemsFromEditorDom(editor)).toBe(true);
    expect(Array.from(editor.querySelectorAll('li')).map((item) => item.textContent)).toEqual([
      'Bullet',
      'Numbered',
    ]);
    expect(editor.querySelectorAll('ul, ol')).toHaveLength(2);
  });

  it('renders saved documents identically in the editor and ReviewDocumentView', () => {
    const savedDocument: ReviewDocument = {
      blocks: [
        {
          type: 'paragraph',
          content: [
            { text: 'Rating 5*4*3 & <details>. ' },
            { text: 'Earned A* in Calculus', italic: true },
            { text: ' and A*', bold: true, italic: true },
            { text: '\nContinued line.' },
          ],
        },
        { type: 'bullet_list', items: [[{ text: 'First' }], [{ text: 'Second', bold: true }]] },
        { type: 'ordered_list', items: [[{ text: 'Third', italic: true }]] },
      ],
    };

    const editorRoot = document.createElement('div');
    editorRoot.innerHTML = deserializeDocumentToEditorHtml(savedDocument);
    const { container } = render(createElement(ReviewDocumentView, { document: savedDocument }));
    const viewRoot = container.querySelector('.review-body');

    expect(viewRoot).not.toBeNull();
    expect(Array.from(viewRoot!.childNodes).map(nodeSnapshot)).toEqual(
      Array.from(editorRoot.childNodes).map(nodeSnapshot)
    );
  });

  it('preserves Google Docs-style pasted lists wrapped in <b style="font-weight:normal"> without forcing bold (#259)', () => {
    const editor = document.createElement('div');
    editor.innerHTML =
      '<b style="font-weight:normal" id="docs-internal-guid-1"><ul><li>Punctual</li><li>Helpful</li></ul></b>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      {
        type: 'bullet_list',
        items: [[{ text: 'Punctual' }], [{ text: 'Helpful' }]],
      },
    ]);
  });

  it('preserves lists wrapped in inline span/font tags and lists nested inside <li> items (#259)', () => {
    const editor = document.createElement('div');
    editor.innerHTML =
      '<span><font><ul><li>Main Point<ul><li>Sub Point A</li><li><strong style="font-weight: 400">Sub Point B</strong></li></ul></li><li><span style="font-weight: 700">Bold Point</span></li></ul></font></span>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      {
        type: 'bullet_list',
        items: [
          [{ text: 'Main Point' }],
          [{ text: 'Sub Point A' }],
          [{ text: 'Sub Point B' }],
          [{ text: 'Bold Point', bold: true }],
        ],
      },
    ]);
  });

  it('strips pasted foreground and background colors while preserving list and text formatting (#259)', () => {
    const editor = document.createElement('div');
    editor.innerHTML =
      '<b style="font-weight:normal"><ul><li style="color: #000000;"><span style="color: rgb(255, 255, 255); background-color: #000; font-weight: 700;">White</span></li><li><font color="#000000" style="font-style: italic; color: black;">Black</font></li></ul></b>';

    expect( stripEditorDomColors(editor) ).toBe(true);

    for (const el of Array.from(editor.querySelectorAll<HTMLElement>('*'))) {
      expect(el.style.color).toBe('');
      expect(el.style.backgroundColor).toBe('');
      expect(el.getAttribute('color')).toBeNull();
    }

    // Calling stripEditorDomColors again when no color styles remain must not mutate the DOM.
    let mutationCount = 0;
    const observer = new MutationObserver((records) => {
      mutationCount += records.length;
    });
    observer.observe(editor, { attributes: true, childList: true, subtree: true });
    expect(stripEditorDomColors(editor)).toBe(false);
    observer.disconnect();
    expect(mutationCount).toBe(0);

    expect(serializeEditorDomToDocument(editor).blocks).toEqual([
      {
        type: 'bullet_list',
        items: [
          [{ text: 'White', bold: true }],
          [{ text: 'Black', italic: true }],
        ],
      },
    ]);
  });

  it('sanitizes inline colors on paste in ReviewFormModal without mutating the editor DOM during normal typing (#271)', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(ReviewFormModal, {
          isOpen: true,
          onClose: () => undefined,
          mode: 'create',
          asPage: true,
          studentId: '45b54332-e470-4c21-a839-7428c4f6bf42',
          studentName: 'Maria Santos',
        }),
      ),
    );

    const editor = screen.getByRole('textbox', { name: /Review text/i });

    // 1. Normal typing input must not strip or mutate DOM attributes inside the editor (preserving Ctrl+Z undo history).
    editor.innerHTML = '<p><span style="font-weight: 700;">Typed bold text</span></p>';
    let typingMutations = 0;
    const observer = new MutationObserver((records) => {
      typingMutations += records.filter((r) => r.target !== editor || r.attributeName !== 'data-empty').length;
    });
    observer.observe(editor, { attributes: true, childList: true, subtree: true });
    fireEvent.input(editor, { inputType: 'insertText' });
    observer.disconnect();

    expect(typingMutations).toBe(0);
    expect(screen.getByTestId('review-word-counter')).toHaveTextContent('3 / 500 words');

    // 2. Paste event followed by input strips inline colors while preserving list and bold/italic formatting.
    editor.innerHTML =
      '<b style="font-weight:normal"><ul><li style="color: #ffffff;"><span style="color: #000000; background-color: #ffffff; font-weight: 700;">Pasted item</span></li></ul></b>';
    fireEvent.paste(editor);
    fireEvent.input(editor, { inputType: 'insertFromPaste' });

    const pastedItem = editor.querySelector('span')!;
    expect(pastedItem.style.color).toBe('');
    expect(pastedItem.style.backgroundColor).toBe('');
    expect(pastedItem.style.fontWeight).toBe('700');
    expect(screen.getByTestId('review-word-counter')).toHaveTextContent('2 / 500 words');
  });
});
