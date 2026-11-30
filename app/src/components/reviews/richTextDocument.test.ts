// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { extractPlainText } from '../../lib/rules/review';
import { reviewSchema } from '../../lib/validation/review';
import { ReviewDocumentView } from './ReviewDocumentView';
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

    stripEditorDomColors(editor);

    for (const el of Array.from(editor.querySelectorAll<HTMLElement>('*'))) {
      expect(el.style.color).toBe('');
      expect(el.style.backgroundColor).toBe('');
      expect(el.getAttribute('color')).toBeNull();
    }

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
});

describe('non-list children inside lists (#273)', () => {
  const studentId = '00000000-0000-4000-8000-000000000001';

  it('preserves direct text before, between, and after list items', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ul>Before<li>First bullet</li>\n  Pasted text\n  <li>Second bullet</li>After</ul>';

    expect(Array.from(editor.firstElementChild!.childNodes, nodeSnapshot)).toEqual([
      ['text', 'Before'], ['li', ['text', 'First bullet']], ['text', '\n  Pasted text\n  '],
      ['li', ['text', 'Second bullet']], ['text', 'After'],
    ]);
    expect(serializeEditorDomToDocument(editor).blocks).toEqual([
      { type: 'paragraph', content: [{ text: 'Before' }] },
      { type: 'bullet_list', items: [[{ text: 'First bullet' }]] },
      { type: 'paragraph', content: [{ text: 'Pasted text' }] },
      { type: 'bullet_list', items: [[{ text: 'Second bullet' }]] },
      { type: 'paragraph', content: [{ text: 'After' }] },
    ]);
  });

  it('keeps an ordered-list note as a continuation of the preceding item through reopen and rendering', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ol><li>First item</li><p>Important <em>note</em></p><li>Second item</li></ol>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      {
        type: 'ordered_list',
        items: [[{ text: 'First item\nImportant ' }, { text: 'note', italic: true }], [{ text: 'Second item' }]],
      },
    ]);
    expect(extractPlainText(documentValue)).toBe('First item\nImportant note Second item');
    expect(reviewSchema.safeParse({ student_id: studentId, body_document: documentValue }).success).toBe(true);

    const reopened = document.createElement('div');
    reopened.innerHTML = deserializeDocumentToEditorHtml(documentValue);
    const expected = [
      ['ol', ['li', ['text', 'First item'], ['br'], ['text', 'Important '], ['em', ['text', 'note']]],
        ['li', ['text', 'Second item']]],
    ];
    expect(Array.from(reopened.childNodes, nodeSnapshot)).toEqual(expected);
    expect(serializeEditorDomToDocument(reopened)).toEqual(documentValue);
    const { container } = render(createElement(ReviewDocumentView, { document: documentValue }));
    expect(Array.from(container.querySelector('.review-body')!.childNodes, nodeSnapshot)).toEqual(expected);
  });

  it('preserves bold inline prose and escapes literal text outside li elements', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ul><li>First item</li><strong>- &lt;details&gt; &amp; A*</strong><li>Second item</li></ul>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      { type: 'bullet_list', items: [[{ text: 'First item' }]] },
      { type: 'paragraph', content: [{ text: '- <details> & A*', bold: true }] },
      { type: 'bullet_list', items: [[{ text: 'Second item' }]] },
    ]);
    expect(extractPlainText(documentValue)).toBe('First item - <details> & A* Second item');
    editor.innerHTML = deserializeDocumentToEditorHtml(documentValue);
    expect(editor.querySelector('details')).toBeNull();
    expect(editor.querySelector('p > strong')?.textContent).toBe('- <details> & A*');
    expect(serializeEditorDomToDocument(editor)).toEqual(documentValue);
  });

  it('keeps wrapped list items through blur cleanup', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ul><div><li>Wrapped first</li><li>Wrapped second</li></div></ul>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      { type: 'bullet_list', items: [[{ text: 'Wrapped first' }], [{ text: 'Wrapped second' }]] },
    ]);
    expect(removeEmptyListItemsFromEditorDom(editor)).toBe(false);
    expect(serializeEditorDomToDocument(editor)).toEqual(documentValue);
  });

  it('keeps standard ordered and bullet lists grouped across indentation and placeholders', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ol>\n <li>First</li> \u200B <li>Second</li>\n</ol><ul><li>One</li>\n<li>Two</li></ul>';

    expect(serializeEditorDomToDocument(editor).blocks).toEqual([
      { type: 'ordered_list', items: [[{ text: 'First' }], [{ text: 'Second' }]] },
      { type: 'bullet_list', items: [[{ text: 'One' }], [{ text: 'Two' }]] },
    ]);
  });

  it('walks mixed wrappers once and preserves prose, nested lists, and formatting in order', () => {
    const editor = document.createElement('div');
    const list = document.createElement('ul');
    const wrapper = document.createElement('b');
    wrapper.innerHTML = '<span>Before </span><font><em>nested</em></font><ol><li>Nested item</li></ol>' +
      '<div style="font-weight: normal">After<br>next line</div>';
    const firstItem = document.createElement('li');
    firstItem.textContent = 'First';
    const lastItem = document.createElement('li');
    lastItem.textContent = 'Last';
    list.append(firstItem, wrapper, lastItem);
    editor.append(list);

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      { type: 'bullet_list', items: [[{ text: 'First' }]] },
      { type: 'paragraph', content: [{ text: 'Before ', bold: true }, { text: 'nested', bold: true, italic: true }] },
      { type: 'ordered_list', items: [[{ text: 'Nested item', bold: true }]] },
      { type: 'paragraph', content: [{ text: 'After\nnext line' }] },
      { type: 'bullet_list', items: [[{ text: 'Last' }]] },
    ]);
    expect(extractPlainText(documentValue)).toBe('First Before nested Nested item After\nnext line Last');
  });

  it('removes empty rows and lists while preserving text-only lists and prose beside a placeholder row', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ul> \u200B <li><br></li></ul><ol></ol><ul>Only text<strong> bold</strong></ul>' +
      '<ol><li><br></li><div>Only note</div></ol>';

    expect(removeEmptyListItemsFromEditorDom(editor)).toBe(true);
    expect(Array.from(editor.children, (list) => list.textContent)).toEqual(['Only text bold', 'Only note']);
    expect(editor.querySelector('li')).toBeNull();
    expect(serializeEditorDomToDocument(editor).blocks).toEqual([
      { type: 'paragraph', content: [{ text: 'Only text' }, { text: ' bold', bold: true }] },
      { type: 'paragraph', content: [{ text: 'Only note' }] },
    ]);
  });

  it('preserves all recovered text when the resulting document exceeds the block limit', () => {
    const editor = document.createElement('div');
    editor.innerHTML = `<ul>${'<li>Item</li><p>Note</p>'.repeat(50)}<li>Last</li></ul>`;

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toHaveLength(101);
    expect(extractPlainText(documentValue)).toBe(`${'Item Note '.repeat(50)}Last`);
    const result = reviewSchema.safeParse({ student_id: studentId, body_document: documentValue });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ code: 'too_big', path: ['body_document', 'blocks'] }),
    ]);
  });
});
