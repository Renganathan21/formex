import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
type Editor = NonNullable<ReturnType<typeof useEditor>>;
import StarterKit from '@tiptap/starter-kit';
import { Image } from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import { TableKit } from '@tiptap/extension-table';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { IconPaths, IconRedo, IconUndo } from '../icons.js';
import { RICH_TEXT_CSS } from './richtext-styles.js';
import { HoistedStyle } from '../react-compat.js';

/**
 * The rich text editor (Textarea with editor "quill" / "ckeditor" / "tiptap", Form.io's
 * wysiwyg): headings, fonts and sizes, bold / italic / underline / strike, sub- and superscript,
 * text and highlight colours, alignment, lists, quotes, code, links, images (URL or upload),
 * tables (rows, columns, header, merge), horizontal rules, undo / redo and clear formatting.
 * Stores HTML, like Form.io's Quill editor. Loaded the first time a form shows one.
 */

/** Toolbar groups, in order. formx.richText.toolbar picks some (default: all). */
export const RICH_TEXT_GROUPS = ['history', 'block', 'font', 'marks', 'script', 'color', 'align', 'lists', 'insert', 'table', 'clear'] as const;
export type RichTextGroup = (typeof RICH_TEXT_GROUPS)[number];

export interface RichTextSettings {
  /** Toolbar groups shown: an array, or Form.io-style selectboxes { group: true }. */
  toolbar?: RichTextGroup[] | Partial<Record<RichTextGroup, boolean>>;
  /** Editor height before it grows, in px. Default 160. */
  minHeight?: number;
  /** Images can be uploaded (stored inline, or through options.uploadImage). Default true. */
  uploadImages?: boolean;
  /** Largest uploaded image stored inline, in KB. Default 1024. */
  maxImageKb?: number;
  /** Font families offered. */
  fonts?: string[];
  /** Show a word / character count under the editor. */
  showCount?: boolean;
}

export interface RichTextProps {
  value: string;
  onChange: (html: string) => void;
  onBlur?: () => void;
  settings: RichTextSettings;
  placeholder?: string;
  readOnly?: boolean;
  inputId?: string;
  describedBy?: string | undefined;
  invalid?: boolean;
  label: string;
  /** Host upload for images: returns the image's URL. Without it images are stored inline. */
  uploadImage?: ((file: File) => Promise<string>) | undefined;
  t: (s: string) => string;
}

const I = (d: string[]) => <IconPaths d={d} />;
const ICON: Record<string, ReactNode> = {
  bold: I(['M7 5h6a3.5 3.5 0 0 1 0 7H7z', 'M7 12h7a3.5 3.5 0 0 1 0 7H7z']),
  italic: I(['M15 5h-5', 'M14 19H9', 'M14 5l-4 14']),
  underline: I(['M7 4v7a5 5 0 0 0 10 0V4', 'M5 20h14']),
  strike: I(['M5 12h14', 'M16 7a4 3 0 0 0-4-2c-2.5 0-4 1.3-4 3 0 1.2.8 2 2 2.6', 'M8 17a4 3 0 0 0 4 2c2.5 0 4-1.3 4-3 0-.5-.1-.9-.3-1.3']),
  code: I(['m8 8-4 4 4 4', 'm16 8 4 4-4 4']),
  sub: I(['m4 6 7 9', 'm11 6-7 9', 'M15 19h5', 'M17.5 21v-4l-2 1']),
  sup: I(['m4 9 7 9', 'm11 9-7 9', 'M15 4h5', 'M17.5 9V5l-2 1']),
  color: I(['M6 16 11 4h2l5 12', 'M8 12h8', 'M4 20h16']),
  highlight: I(['m9 11-5 5v3h3l5-5', 'm13 7 4 4', 'M9 11l6-6 4 4-6 6z', 'M14 20h6']),
  alignLeft: I(['M4 6h16', 'M4 10h10', 'M4 14h16', 'M4 18h10']),
  alignCenter: I(['M4 6h16', 'M7 10h10', 'M4 14h16', 'M7 18h10']),
  alignRight: I(['M4 6h16', 'M10 10h10', 'M4 14h16', 'M10 18h10']),
  alignJustify: I(['M4 6h16', 'M4 10h16', 'M4 14h16', 'M4 18h16']),
  bullet: I(['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01']),
  ordered: I(['M10 6h10', 'M10 12h10', 'M10 18h10', 'M4 5h1v4', 'M4 9h2', 'M4 14.5a1 1 0 0 1 2 .3L4 18h2']),
  indent: I(['M4 6h16', 'M10 10h10', 'M10 14h10', 'M4 18h16', 'm4 9 3 3-3 3']),
  outdent: I(['M4 6h16', 'M10 10h10', 'M10 14h10', 'M4 18h16', 'm7 9-3 3 3 3']),
  quote: I(['M6 17h3l2-4V7H5v6h3', 'M14 17h3l2-4V7h-6v6h3']),
  codeBlock: I(['M4 5h16v14H4z', 'm9 10-2 2 2 2', 'm15 10 2 2-2 2']),
  link: I(['M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7', 'M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17']),
  image: I(['M4 5h16v14H4z', 'M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'm20 15-4-4-9 8']),
  table: I(['M4 4h16v16H4z', 'M4 10h16', 'M4 15h16', 'M10 4v16']),
  hr: I(['M4 12h16', 'M4 6h.01', 'M4 18h.01', 'M20 6h.01', 'M20 18h.01']),
  clear: I(['M6 5h12', 'M12 5 9 19', 'm15 15 5 5', 'm20 15-5 5']),
  rowBefore: I(['M4 10h16v10H4z', 'M12 2v6', 'M9 5h6']),
  rowAfter: I(['M4 4h16v10H4z', 'M12 16v6', 'M9 19h6']),
  colBefore: I(['M10 4h10v16H10z', 'M2 12h6', 'M5 9v6']),
  colAfter: I(['M4 4h10v16H4z', 'M16 12h6', 'M19 9v6']),
  delRow: I(['M4 9h16v6H4z', 'm9 4 6 0', 'm10 18 4 4', 'm14 18-4 4']),
  delCol: I(['M9 4h6v16H9z', 'm3 10 4 4', 'm7 10-4 4']),
  merge: I(['M4 6h16v12H4z', 'm8 12 3-3v6z', 'm16 12-3-3v6z']),
  headerRow: I(['M4 4h16v16H4z', 'M4 9h16', 'M4 4h16v5H4z']),
  delTable: I(['M4 4h16v16H4z', 'm9 9 6 6', 'm15 9-6 6']),
};

const SIZES = ['12px', '14px', '16px', '18px', '24px', '32px'];
const FONTS = ['Inter, system-ui, sans-serif', 'Georgia, serif', '"Times New Roman", serif', 'Arial, sans-serif', '"Courier New", monospace'];

const groupsOf = (s: RichTextSettings): Set<RichTextGroup> => {
  const tb = s.toolbar;
  if (!tb) return new Set(RICH_TEXT_GROUPS);
  if (Array.isArray(tb)) return new Set(tb);
  const on = RICH_TEXT_GROUPS.filter((g) => tb[g]);
  return new Set(on.length ? on : RICH_TEXT_GROUPS);
};

/** Only http(s), mailto, tel and relative links; javascript: and the like are refused. */
const safeUrl = (u: string) => {
  const v = u.trim();
  if (!v) return '';
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return '';
  return `https://${v}`;
};
const safeImage = (u: string) => {
  const v = u.trim();
  return /^(https?:|\/|data:image\/(png|jpe?g|gif|webp|svg\+xml);)/i.test(v) ? v : '';
};

function Btn({ label, on, disabled, onClick, children }: { label: string; on?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`vf-rt-btn${on ? ' vf-rt-on' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={on === undefined ? undefined : on}
      disabled={disabled}
      // Keep the editor's selection while clicking the toolbar.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

type Pop = null | 'link' | 'image' | 'table';

function Toolbar({ editor, settings, groups, uploadImage, t }: { editor: Editor; settings: RichTextSettings; groups: Set<RichTextGroup>; uploadImage: RichTextProps['uploadImage']; t: (s: string) => string }) {
  const [pop, setPop] = useState<Pop>(null);
  const [url, setUrl] = useState('');
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [problem, setProblem] = useState('');
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      sub: e.isActive('subscript'),
      sup: e.isActive('superscript'),
      link: e.isActive('link'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      table: e.isActive('table'),
      align: (['left', 'center', 'right', 'justify'] as const).find((a) => e.isActive({ textAlign: a })) ?? 'left',
      block: e.isActive('heading', { level: 1 }) ? 'h1' : e.isActive('heading', { level: 2 }) ? 'h2' : e.isActive('heading', { level: 3 }) ? 'h3' : e.isActive('heading', { level: 4 }) ? 'h4' : 'p',
      size: String(e.getAttributes('textStyle').fontSize ?? ''),
      font: String(e.getAttributes('textStyle').fontFamily ?? ''),
      color: String(e.getAttributes('textStyle').color ?? '#1f2328'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      canIndent: e.can().sinkListItem('listItem'),
      canOutdent: e.can().liftListItem('listItem'),
    }),
  });
  const c = () => editor.chain().focus();
  const open = (p: Pop) => {
    setProblem('');
    setUrl(p === 'link' ? String(editor.getAttributes('link').href ?? '') : '');
    setPop((cur) => (cur === p ? null : p));
  };
  const upload = async (file: File) => {
    setProblem('');
    try {
      let src: string;
      if (uploadImage) src = await uploadImage(file);
      else {
        const max = (settings.maxImageKb ?? 1024) * 1024;
        if (file.size > max) return setProblem(t(`The image is larger than ${Math.round(max / 1024)} KB.`));
        src = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = () => rej(r.error);
          r.readAsDataURL(file);
        });
      }
      c().setImage({ src, alt: file.name }).run();
      setPop(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : t('The image could not be uploaded.'));
    }
  };
  const apply = () => {
    if (pop === 'link') {
      const href = safeUrl(url);
      if (!href) c().extendMarkRange('link').unsetLink().run();
      else c().extendMarkRange('link').setLink({ href }).run();
    } else if (pop === 'image') {
      const src = safeImage(url);
      if (!src) return setProblem(t('Enter an image address starting with https://'));
      c().setImage({ src }).run();
    } else {
      c().insertTable({ rows: Math.min(Math.max(rows, 1), 50), cols: Math.min(Math.max(cols, 1), 20), withHeaderRow: true }).run();
    }
    setPop(null);
  };
  const sep = <span className="vf-rt-sep" aria-hidden="true" />;
  return (
    <div className="vf-rt-toolbar" role="toolbar" aria-label={t('Formatting')}>
      {groups.has('history') && (
        <>
          <Btn label={t('Undo')} disabled={!s.canUndo} onClick={() => c().undo().run()}>
            <IconUndo />
          </Btn>
          <Btn label={t('Redo')} disabled={!s.canRedo} onClick={() => c().redo().run()}>
            <IconRedo />
          </Btn>
          {sep}
        </>
      )}
      {groups.has('block') && (
        <select
          className="vf-rt-select"
          aria-label={t('Text style')}
          value={s.block}
          onChange={(e) => {
            const v = e.target.value;
            if (v === 'p') c().setParagraph().run();
            else c().setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 | 4 }).run();
          }}
        >
          <option value="p">{t('Normal text')}</option>
          <option value="h1">{t('Heading 1')}</option>
          <option value="h2">{t('Heading 2')}</option>
          <option value="h3">{t('Heading 3')}</option>
          <option value="h4">{t('Heading 4')}</option>
        </select>
      )}
      {groups.has('font') && (
        <>
          <select className="vf-rt-select" aria-label={t('Font')} value={s.font} onChange={(e) => (e.target.value ? c().setFontFamily(e.target.value).run() : c().unsetFontFamily().run())}>
            <option value="">{t('Default font')}</option>
            {(settings.fonts ?? FONTS).map((f) => (
              <option key={f} value={f}>
                {f.split(',')[0]!.replace(/"/g, '')}
              </option>
            ))}
          </select>
          <select className="vf-rt-select vf-rt-narrow" aria-label={t('Font size')} value={s.size} onChange={(e) => (e.target.value ? c().setFontSize(e.target.value).run() : c().unsetFontSize().run())}>
            <option value="">{t('Size')}</option>
            {SIZES.map((z) => (
              <option key={z} value={z}>
                {z.replace('px', '')}
              </option>
            ))}
          </select>
        </>
      )}
      {(groups.has('block') || groups.has('font')) && sep}
      {groups.has('marks') && (
        <>
          <Btn label={t('Bold')} on={s.bold} onClick={() => c().toggleBold().run()}>{ICON.bold}</Btn>
          <Btn label={t('Italic')} on={s.italic} onClick={() => c().toggleItalic().run()}>{ICON.italic}</Btn>
          <Btn label={t('Underline')} on={s.underline} onClick={() => c().toggleUnderline().run()}>{ICON.underline}</Btn>
          <Btn label={t('Strikethrough')} on={s.strike} onClick={() => c().toggleStrike().run()}>{ICON.strike}</Btn>
          <Btn label={t('Inline code')} on={s.code} onClick={() => c().toggleCode().run()}>{ICON.code}</Btn>
        </>
      )}
      {groups.has('script') && (
        <>
          <Btn label={t('Subscript')} on={s.sub} onClick={() => c().toggleSubscript().run()}>{ICON.sub}</Btn>
          <Btn label={t('Superscript')} on={s.sup} onClick={() => c().toggleSuperscript().run()}>{ICON.sup}</Btn>
        </>
      )}
      {groups.has('color') && (
        <>
          <label className="vf-rt-btn vf-rt-color" title={t('Text colour')}>
            {ICON.color}
            <span className="vf-rt-swatch" style={{ background: s.color }} />
            <input type="color" aria-label={t('Text colour')} value={/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#1f2328'} onChange={(e) => c().setColor(e.target.value).run()} />
          </label>
          <label className="vf-rt-btn vf-rt-color" title={t('Highlight')}>
            {ICON.highlight}
            <input type="color" aria-label={t('Highlight')} defaultValue="#fff59d" onChange={(e) => c().setHighlight({ color: e.target.value }).run()} />
          </label>
        </>
      )}
      {(groups.has('marks') || groups.has('script') || groups.has('color')) && sep}
      {groups.has('align') && (
        <>
          <Btn label={t('Align left')} on={s.align === 'left'} onClick={() => c().setTextAlign('left').run()}>{ICON.alignLeft}</Btn>
          <Btn label={t('Align centre')} on={s.align === 'center'} onClick={() => c().setTextAlign('center').run()}>{ICON.alignCenter}</Btn>
          <Btn label={t('Align right')} on={s.align === 'right'} onClick={() => c().setTextAlign('right').run()}>{ICON.alignRight}</Btn>
          <Btn label={t('Justify')} on={s.align === 'justify'} onClick={() => c().setTextAlign('justify').run()}>{ICON.alignJustify}</Btn>
          {sep}
        </>
      )}
      {groups.has('lists') && (
        <>
          <Btn label={t('Bulleted list')} on={s.bullet} onClick={() => c().toggleBulletList().run()}>{ICON.bullet}</Btn>
          <Btn label={t('Numbered list')} on={s.ordered} onClick={() => c().toggleOrderedList().run()}>{ICON.ordered}</Btn>
          <Btn label={t('Decrease indent')} disabled={!s.canOutdent} onClick={() => c().liftListItem('listItem').run()}>{ICON.outdent}</Btn>
          <Btn label={t('Increase indent')} disabled={!s.canIndent} onClick={() => c().sinkListItem('listItem').run()}>{ICON.indent}</Btn>
          <Btn label={t('Quote')} on={s.quote} onClick={() => c().toggleBlockquote().run()}>{ICON.quote}</Btn>
          <Btn label={t('Code block')} on={s.codeBlock} onClick={() => c().toggleCodeBlock().run()}>{ICON.codeBlock}</Btn>
          {sep}
        </>
      )}
      {groups.has('insert') && (
        <>
          <Btn label={t('Link')} on={s.link || pop === 'link'} onClick={() => open('link')}>{ICON.link}</Btn>
          <Btn label={t('Image')} on={pop === 'image'} onClick={() => open('image')}>{ICON.image}</Btn>
          <Btn label={t('Table')} on={pop === 'table'} onClick={() => open('table')}>{ICON.table}</Btn>
          <Btn label={t('Horizontal line')} onClick={() => c().setHorizontalRule().run()}>{ICON.hr}</Btn>
        </>
      )}
      {groups.has('clear') && (
        <Btn label={t('Clear formatting')} onClick={() => c().unsetAllMarks().clearNodes().run()}>{ICON.clear}</Btn>
      )}
      {groups.has('table') && s.table && (
        <div className="vf-rt-tablebar" role="group" aria-label={t('Table')}>
          <Btn label={t('Insert row above')} onClick={() => c().addRowBefore().run()}>{ICON.rowBefore}</Btn>
          <Btn label={t('Insert row below')} onClick={() => c().addRowAfter().run()}>{ICON.rowAfter}</Btn>
          <Btn label={t('Insert column left')} onClick={() => c().addColumnBefore().run()}>{ICON.colBefore}</Btn>
          <Btn label={t('Insert column right')} onClick={() => c().addColumnAfter().run()}>{ICON.colAfter}</Btn>
          <Btn label={t('Delete row')} onClick={() => c().deleteRow().run()}>{ICON.delRow}</Btn>
          <Btn label={t('Delete column')} onClick={() => c().deleteColumn().run()}>{ICON.delCol}</Btn>
          <Btn label={t('Merge or split cells')} onClick={() => c().mergeOrSplit().run()}>{ICON.merge}</Btn>
          <Btn label={t('Header row')} onClick={() => c().toggleHeaderRow().run()}>{ICON.headerRow}</Btn>
          <Btn label={t('Delete table')} onClick={() => c().deleteTable().run()}>{ICON.delTable}</Btn>
        </div>
      )}
      {pop && (
        <div
          className="vf-rt-pop"
          role="group"
          aria-label={pop === 'link' ? t('Link') : pop === 'image' ? t('Image') : t('Table')}
          onKeyDown={(e) => {
            // Enter applies here and must not submit the form around the editor.
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'file') {
              e.preventDefault();
              apply();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setPop(null);
              editor.commands.focus();
            }
          }}
        >
          {pop === 'table' ? (
            <>
              <label>
                {t('Rows')}
                <input className="vf-input" type="number" min={1} max={50} value={rows} onChange={(e) => setRows(Number(e.target.value) || 1)} />
              </label>
              <label>
                {t('Columns')}
                <input className="vf-input" type="number" min={1} max={20} value={cols} onChange={(e) => setCols(Number(e.target.value) || 1)} />
              </label>
            </>
          ) : (
            <label className="vf-rt-url">
              {pop === 'link' ? t('Link address') : t('Image address')}
              <input className="vf-input" type="url" autoFocus placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
          )}
          {pop === 'image' && settings.uploadImages !== false && (
            <label className="vf-btn vf-rt-upload">
              {t('Upload…')}
              <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
            </label>
          )}
          <button type="button" className="vf-btn btn-primary" onClick={apply}>
            {pop === 'table' ? t('Insert') : pop === 'link' && !url ? t('Remove link') : t('Apply')}
          </button>
          <button type="button" className="vf-btn" onClick={() => setPop(null)}>
            {t('Cancel')}
          </button>
          {problem && (
            <span className="vf-error" role="alert">
              {problem}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

const EMPTY_HTML = /^(<p>\s*<\/p>)*$/;

export function RichText(p: RichTextProps) {
  const groups = groupsOf(p.settings);
  // The latest onChange, read from the editor's callbacks.
  const changed = useRef(p.onChange);
  useEffect(() => {
    changed.current = p.onChange;
  });
  const editor = useEditor({
    extensions: [
      // No trailing empty paragraph: it would be stored with every value.
      StarterKit.configure({ trailingNode: false, link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } } }),
      Image.configure({ allowBase64: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TableKit.configure({ table: { resizable: true } }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      Subscript,
      Superscript,
      Placeholder.configure({ placeholder: p.placeholder ?? '' }),
      CharacterCount,
    ],
    content: p.value || '',
    editable: !p.readOnly,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        class: 'vf-rt-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': p.label,
        ...(p.inputId ? { id: p.inputId } : {}),
        ...(p.describedBy ? { 'aria-describedby': p.describedBy } : {}),
        ...(p.invalid ? { 'aria-invalid': 'true' } : {}),
      },
    },
    onUpdate: ({ editor: e }: { editor: Editor }) => {
      const html = e.getHTML();
      changed.current(EMPTY_HTML.test(html) ? '' : html);
    },
    onBlur: () => p.onBlur?.(),
  });

  // A value written from outside (logic, a reset, a loaded submission) replaces the content.
  useEffect(() => {
    // StrictMode and remounts destroy editors: a destroyed one has no document to compare.
    if (!editor || editor.isDestroyed) return;
    const now = editor.getHTML();
    const next = p.value || '';
    if (next !== now && !(next === '' && EMPTY_HTML.test(now))) editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, p.value]);
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!p.readOnly);
  }, [editor, p.readOnly]);

  const count = useEditorState({ editor, selector: ({ editor: e }) => (e && !e.isDestroyed ? { words: e.storage.characterCount.words() as number, chars: e.storage.characterCount.characters() as number } : { words: 0, chars: 0 }) });

  return (
    <div className={`vf-rt${p.readOnly ? ' vf-rt-readonly' : ''}${p.invalid ? ' vf-rt-invalid' : ''}`} style={{ ['--vf-rt-min' as string]: `${p.settings.minHeight ?? 160}px` }}>
      <HoistedStyle id="formx-richtext" css={RICH_TEXT_CSS} />
      {editor && !p.readOnly && <Toolbar editor={editor} settings={p.settings} groups={groups} uploadImage={p.uploadImage} t={p.t} />}
      <EditorContent editor={editor} />
      {p.settings.showCount && (
        <div className="vf-rt-count" aria-live="polite">
          {count?.words ?? 0} {p.t('words')} · {count?.chars ?? 0} {p.t('characters')}
        </div>
      )}
    </div>
  );
}

export default RichText;
