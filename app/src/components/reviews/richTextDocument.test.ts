// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractPlainText } from '../../lib/rules/review';
import { reviewSchema } from '../../lib/validation/review';
import { ReviewDocumentView } from './ReviewDocumentView';
import { ReviewFormModal } from './ReviewFormModal';
import {
  deserializeDocumentToEditorHtml,
  insertCleanHtmlIntoEditor,
  parseClipboardHtmlToDocument,
  removeEmptyListItemsFromEditorDom,
  serializeEditorDomToDocument,
  stripEditorDomColors,
} from './richTextDocument';
import type { ReviewDocument } from './ReviewDocumentView';
import type { Review } from '../../hooks/useStudentReviews';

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
    const records = observer.takeRecords();
    observer.disconnect();
    expect(mutationCount + records.length).toBe(0);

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

    // 1. Normal typing input must not strip inline colors or mutate DOM attributes inside the editor (preserving Ctrl+Z undo history).
    editor.innerHTML = '<p><span style="color: rgb(255, 0, 0); font-weight: 700;">Typed bold text</span></p>';
    let typingMutations = 0;
    const isContentMutation = (r: MutationRecord) => r.target !== editor || r.attributeName !== 'data-empty';
    const observer = new MutationObserver((records) => {
      typingMutations += records.filter(isContentMutation).length;
    });
    observer.observe(editor, { attributes: true, childList: true, subtree: true });
    fireEvent.input(editor, { inputType: 'insertText' });
    const records = observer.takeRecords();
    observer.disconnect();
    typingMutations += records.filter(isContentMutation).length;

    expect(typingMutations).toBe(0);
    expect(editor.querySelector('span')!.style.color).toBe('rgb(255, 0, 0)');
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

  it('strips trailing newlines from Google Docs list items wrapped in <p> blocks (#268)', () => {
    const editor = document.createElement('div');
    editor.innerHTML =
      '<b style="font-weight:normal"><ul><li dir="ltr"><p dir="ltr"><span>Punctual</span></p></li><li dir="ltr"><p dir="ltr"><span style="font-weight:700">Helpful</span></p></li><li dir="ltr"><p dir="ltr">Line one</p><p dir="ltr">Line two</p></li></ul></b>';

    const documentValue = serializeEditorDomToDocument(editor);

    expect(documentValue.blocks).toEqual([
      {
        type: 'bullet_list',
        items: [
          [{ text: 'Punctual' }],
          [{ text: 'Helpful', bold: true }],
          [{ text: 'Line one\nLine two' }],
        ],
      },
    ]);
  });

  it('preserves a single plain-text bullet or a single bullet with two paragraphs pasted from Google Docs (#268)', () => {
    const singleBulletEditor = document.createElement('div');
    singleBulletEditor.innerHTML =
      '<b style="font-weight:normal"><ul style="margin-top:0;margin-bottom:0;"><li dir="ltr" style="list-style-type:disc;"><p dir="ltr"><span>Single plain bullet</span></p></li></ul></b>';

    expect(serializeEditorDomToDocument(singleBulletEditor).blocks).toEqual([
      {
        type: 'bullet_list',
        items: [[{ text: 'Single plain bullet' }]],
      },
    ]);

    const twoParagraphSingleBulletEditor = document.createElement('div');
    twoParagraphSingleBulletEditor.innerHTML =
      '<b style="font-weight:normal"><ul><li dir="ltr"><p dir="ltr"><span>First paragraph in bullet</span></p><p dir="ltr"><span>Second paragraph in bullet</span></p></li></ul></b>';

    expect(serializeEditorDomToDocument(twoParagraphSingleBulletEditor).blocks).toEqual([
      {
        type: 'bullet_list',
        items: [[{ text: 'First paragraph in bullet\nSecond paragraph in bullet' }]],
      },
    ]);

    const orphanLiEditor = document.createElement('div');
    orphanLiEditor.innerHTML =
      '<b style="font-weight:normal"><li dir="ltr"><p dir="ltr"><span>Unwrapped single bullet</span></p></li></b>';

    expect(serializeEditorDomToDocument(orphanLiEditor).blocks).toEqual([
      {
        type: 'bullet_list',
        items: [[{ text: 'Unwrapped single bullet' }]],
      },
    ]);
  });

  it('parses clipboard HTML via inert DOMParser and strips <style>, <script>, <noscript>, <template>, and unsafe markup (#268)', () => {
    const unsafeClipboardHtml = `
      <style>li { color: red; font-family: " leaked-css "; }</style>
      <script>window.__pastedScriptExecuted = true;</script>
      <noscript>Fallback noscript text</noscript>
      <template><p>Hidden template text</p></template>
      <img src="x" onerror="window.__pastedImgOnerrorExecuted = true">
      <b style="font-weight:normal">
        <ul>
          <li dir="ltr">
            <style>.nested-css { display: none; }</style>
            <p dir="ltr"><span>Clean bullet item</span></p>
          </li>
        </ul>
      </b>
    `;

    const parsedDoc = parseClipboardHtmlToDocument(unsafeClipboardHtml);

    expect((window as unknown as Record<string, unknown>).__pastedScriptExecuted).toBeUndefined();
    expect((window as unknown as Record<string, unknown>).__pastedImgOnerrorExecuted).toBeUndefined();
    expect(parsedDoc.blocks).toEqual([
      {
        type: 'bullet_list',
        items: [[{ text: 'Clean bullet item' }]],
      },
    ]);
    expect(extractPlainText(parsedDoc)).toBe('Clean bullet item');
  });

  it('insertCleanHtmlIntoEditor uses execCommand when available and avoids nesting block lists inside <p>/<strong> in DOM fallback (#268)', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<p><strong>Intro text</strong></p>';
    document.body.appendChild(editor);

    const strongTextNode = editor.querySelector('strong')!.firstChild!;
    const range = document.createRange();
    range.setStart(strongTextNode, strongTextNode.textContent!.length);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    insertCleanHtmlIntoEditor(editor, '<ul><li>Pasted bullet</li></ul>');

    // The <ul> must be a direct sibling of <p>, not nested inside <strong> or <p>.
    expect(editor.querySelector('strong ul')).toBeNull();
    expect(editor.querySelector('p ul')).toBeNull();
    expect(Array.from(editor.children).map((el) => el.tagName.toLowerCase())).toEqual(['p', 'ul']);

    // When document.execCommand('insertHTML') is supported, it delegates to execCommand to preserve Ctrl+Z undo.
    const execCommandSpy = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', {
      value: execCommandSpy,
      configurable: true,
      writable: true,
    });
    insertCleanHtmlIntoEditor(editor, '<ul><li>Undo-safe item</li></ul>');
    expect(execCommandSpy).toHaveBeenCalledWith('insertHTML', false, '<ul><li>Undo-safe item</li></ul>');
    // @ts-expect-error cleanup mocked execCommand in jsdom
    delete document.execCommand;
  });

  it('handles onPaste in ReviewFormModal for single-bullet Google Docs HTML while stripping <style> and unsafe elements (#268)', () => {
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
    const pastedHtml =
      '<style>body { color: purple; }</style><img src="x" onerror="throw new Error(\'XSS\')"><b style="font-weight:normal"><ul><li dir="ltr"><p dir="ltr"><span>Single pasted bullet</span></p></li></ul></b>';

    fireEvent.paste(editor, {
      clipboardData: {
        getData: (type: string) => (type === 'text/html' ? pastedHtml : ''),
      },
    });

    expect(editor.innerHTML).toBe('<ul><li>Single pasted bullet</li></ul>');
    expect(screen.getByTestId('review-word-counter')).toHaveTextContent('3 / 500 words');
  });
});

describe('nested bullets in ordered lists (#269)', () => {
  it('keeps six pasted rows through publish, display, reopen, deletion and resave', async () => {
    const row = (level: number, content: string) =>
      `<li dir="ltr" aria-level="${level}"><p role="presentation">${content}</p></li>`;
    const bullets = (content: string) => `<ul>${row(2, content)}</ul>`;
    const html = `<b id="docs-internal-guid-example" style="font-weight:normal">
      <p>Before</p><ol>${row(1, 'A')}</ol>${bullets('<span style="font-weight:700">Alpha</span>')}
      <ol start="2">${row(1, 'B')}${row(1, 'C')}</ol>${bullets('<em>Charlie</em>')}
      <ol start="4">${row(1, 'D')}</ol>${bullets('Delta')}
      <ol start="5">${row(1, 'E')}${row(1, 'F')}</ol>${bullets('Foxtrot')}<p>After</p></b>`;
    const queryClient = new QueryClient();
    const onSuccess = vi.fn<(_message: string, review: Review) => void>();
    const form = (initialReview?: Review) => createElement(QueryClientProvider, { client: queryClient },
      createElement(ReviewFormModal, {
        isOpen: true, asPage: true, mode: initialReview ? 'edit' : 'create', initialReview,
        studentId: '45b54332-e470-4c21-a839-7428c4f6bf42', onClose: () => undefined, onSuccess,
      }));
    const view = render(form());
    const editor = screen.getByRole('textbox', { name: /review text/i });
    fireEvent.paste(editor, { clipboardData: { getData: () => html } });
    const expectedRows = ['A<br>• <strong>Alpha</strong>', 'B', 'C<br>• <em>Charlie</em>',
      'D<br>• Delta', 'E', 'F<br>• Foxtrot'];
    function expectRows(root: Element, rows: string[]) {
      expect(Array.from(root.children, el => el.tagName)).toEqual(['P', 'OL', 'P']);
      expect(root.firstElementChild?.textContent).toBe('Before');
      expect(root.lastElementChild?.textContent).toBe('After');
      const list = root.querySelector('ol')!;
      expect(list.start).toBe(1);
      expect(Array.from(list.querySelectorAll(':scope > li'), el => el.innerHTML)).toEqual(rows);
    }
    expectRows(editor, expectedRows);
    const pasted = serializeEditorDomToDocument(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Publish review' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    const published = onSuccess.mock.calls[0][1];
    expect(published.body_document).toEqual(pasted);
    view.rerender(createElement(ReviewDocumentView, { document: published.body_document }));
    expectRows(view.container.querySelector('.review-body')!, expectedRows);
    view.rerender(form(published));
    const reopened = screen.getByRole('textbox', { name: /review text/i });
    expectRows(reopened, expectedRows);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(2));
    expect(onSuccess.mock.calls[1][1].body_document).toEqual(pasted);

    const middle = reopened.querySelectorAll('li')[2];
    const deletion = document.createRange();
    deletion.setStartBefore(middle.querySelector('br')!);
    deletion.setEnd(middle, middle.childNodes.length);
    deletion.deleteContents();
    fireEvent.input(reopened);
    fireEvent.blur(reopened);
    const afterDeletion = [...expectedRows];
    afterDeletion[2] = 'C';
    expectRows(reopened, afterDeletion);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(3));
    view.rerender(createElement(ReviewDocumentView, { document: onSuccess.mock.calls[2][1].body_document }));
    expectRows(view.container.querySelector('.review-body')!, afterDeletion);
  });

  it('keeps ordinary numbered lists, independent bullets, explicit restarts and prose boundaries', () => {
    const ordinary = '<ol><li aria-level="1">One</li><li aria-level="1">Two</li></ol>';
    const nested = '<ul><li aria-level="2">Detail</li></ul>';
    const restart = '<ol start="1"><li aria-level="1">New series</li></ol>';
    const independent = '<ul><li aria-level="1">Independent</li></ul>';
    const resumed = '<ol start="3"><li aria-level="1">Separate</li></ol>';
    const clean = (html: string) => deserializeDocumentToEditorHtml(parseClipboardHtmlToDocument(html));
    const folded = '<ol><li>One</li><li>Two<br>• Detail</li></ol>';
    expect(clean(ordinary + nested + restart)).toBe(folded + '<ol><li>New series</li></ol>');
    expect(clean(ordinary + independent + resumed)).toBe('<ol><li>One</li><li>Two</li></ol>' +
      '<ul><li>Independent</li></ul><ol><li>Separate</li></ol>');
    expect(clean(ordinary + nested + 'Note' + resumed)).toBe(folded + '<p>Note</p><ol><li>Separate</li></ol>');
  });

  it('keeps the two numbered rows through validation, rendering, reopening, and resaving', () => {
    const editor = document.createElement('div');
    editor.innerHTML = `<ol>
      <li>First
        <ul>
          <li>Sub A</li>
          <li><strong>Sub B</strong></li>
        </ul>
      </li>
      <li>Second</li>
    </ol>`;

    const doc = serializeEditorDomToDocument(editor);
    expect(doc.blocks).toEqual([{
      type: 'ordered_list',
      items: [[{ text: 'First\n• Sub A\n• ' }, { text: 'Sub B', bold: true }], [{ text: 'Second' }]],
    }]);
    expect(reviewSchema.safeParse({
      student_id: '00000000-0000-4000-8000-000000000001', body_document: doc,
    }).success).toBe(true);

    editor.innerHTML = deserializeDocumentToEditorHtml(doc);
    const { container } = render(createElement(ReviewDocumentView, { document: doc }));
    const expected = [['ol', ['li', ['text', 'First'], ['br'], ['text', '• Sub A'], ['br'],
      ['text', '• '], ['strong', ['text', 'Sub B']]], ['li', ['text', 'Second']]]];
    expect(Array.from(container.querySelector('.review-body')!.childNodes, nodeSnapshot)).toEqual(expected);
    expect(Array.from(editor.childNodes, nodeSnapshot)).toEqual(expected);
    expect(serializeEditorDomToDocument(editor)).toEqual(doc);
  });

  it('keeps bullet-only middle rows and trailing prose with their owning row', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ol><li>First</li><li><ul><li>Middle</li></ul></li>' +
      '<li><em>Before<ul><li><strong>Both</strong></li></ul>After</em> end</li></ol>';
    expect(serializeEditorDomToDocument(editor).blocks).toEqual([{
      type: 'ordered_list',
      items: [
        [{ text: 'First' }], [{ text: '\n• Middle' }],
        [{ text: 'Before', italic: true }, { text: '\n• ' }, { text: 'Both', bold: true, italic: true },
          { text: '\n' }, { text: 'After', italic: true }, { text: ' end' }],
      ],
    }]);
  });

  it('preserves leading sibling bullets and folds later siblings after pending prose in DOM order', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<ol><ul><li>Leading</li></ul><li>First</li><p>Important <em>note</em></p>' +
      '<ul><div><li><b>Between</b></li></div><p>Inside prose</p><li>Another</li></ul>' +
      '<li>Second</li><ul><li>Trailing</li></ul></ol>';
    expect(serializeEditorDomToDocument(editor).blocks).toEqual([
      { type: 'bullet_list', items: [[{ text: 'Leading' }]] },
      { type: 'ordered_list', items: [
        [{ text: 'First\nImportant ' }, { text: 'note', italic: true }, { text: '\n• ' },
          { text: 'Between', bold: true }, { text: '\nInside prose\n• Another' }],
        [{ text: 'Second\n• Trailing' }],
      ] },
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
