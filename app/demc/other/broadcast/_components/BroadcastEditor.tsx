'use client';

import CustomSelect from '@/components/custom/CustomSelect';
import {
  Code as CodeIcon,
  FormatBold as FormatBoldIcon,
  FormatItalic as FormatItalicIcon,
  FormatUnderlined as FormatUnderlinedIcon
} from '@mui/icons-material';
import {
  Box,
  Divider,
  MenuItem,
  SelectChangeEvent,
  ToggleButton,
  ToggleButtonGroup
} from '@mui/material';
import { FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { ChangeEvent, ReactElement, useEffect, useRef, useState } from 'react';

const FONT_FAMILIES: string[] = [
  'Arial',
  'Calibri',
  'Courier New',
  'Georgia',
  'Tahoma',
  'Times New Roman',
  'Verdana'
];

const FONT_SIZES: number[] = [10, 12, 13, 14, 16, 18, 24, 32];

const DEFAULT_FONT_FAMILY: string = 'Arial';
const DEFAULT_FONT_SIZE: number = 13;

type EditorFormat = 'bold' | 'italic' | 'underline';

const FORMATS: readonly EditorFormat[] = ['bold', 'italic', 'underline'];

type EditorMode = 'text' | 'html';

const RAW_HTML_PLACEHOLDER: string =
  '<table><tr><td>Paste your HTML template here</td></tr></table>';

interface BroadcastEditorProps {
  value: string;
  isReadOnly?: boolean;
  handleChange: (html: string) => void;
}

export default function BroadcastEditor({
  value,
  isReadOnly = false,
  handleChange
}: BroadcastEditorProps): ReactElement {
  const [mode, setMode] = useState<EditorMode>('text');
  const [textHtml, setTextHtml] = useState<string>(value);
  const [rawHtml, setRawHtml] = useState<string>('');

  const isSourceMode: boolean = mode === 'html';

  // Remembers what this component last pushed upward, so the reset effect can
  // tell an external clear apart from the echo of our own update.
  const publishedRef = useRef<string>(value);

  const publish = (html: string): void => {
    publishedRef.current = html;
    handleChange(html);
  };

  const editor = useEditor({
    immediatelyRender: false,
    editable: !isReadOnly,
    extensions: [StarterKit, TextStyle, FontFamily, FontSize],
    content: value,
    editorProps: {
      attributes: { class: 'broadcast-editor-content' }
    },
    onUpdate: ({ editor: updatedEditor }): void => {
      const html: string = updatedEditor.getHTML();
      setTextHtml(html);
      publish(html);
    }
  });

  const editorState = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => ({
      activeFormats: FORMATS.filter((format: EditorFormat): boolean =>
        currentEditor ? currentEditor.isActive(format) : false
      ),
      fontFamily:
        (currentEditor?.getAttributes('textStyle').fontFamily as
          string | undefined) ?? DEFAULT_FONT_FAMILY,
      fontSize: Number(
        String(
          currentEditor?.getAttributes('textStyle').fontSize ??
            `${DEFAULT_FONT_SIZE}px`
        ).replace('px', '')
      )
    })
  });

  // The two modes are independent buffers: switching only changes which buffer
  // is published to the parent, never rewrites the other one.
  const handleToggleSourceMode = (): void => {
    if (isReadOnly) return;

    const nextMode: EditorMode = isSourceMode ? 'text' : 'html';
    setMode(nextMode);
    publish(nextMode === 'html' ? rawHtml : textHtml);
  };

  const handleChangeSource = (
    event: ChangeEvent<HTMLTextAreaElement>
  ): void => {
    setRawHtml(event.target.value);
    publish(event.target.value);
  };

  useEffect((): void => {
    editor?.setEditable(!isReadOnly);
  }, [editor, isReadOnly]);

  // Only reacts to an external reset (parent clearing the form after a send).
  useEffect((): void => {
    if (value === publishedRef.current) return;
    if ((value ?? '').trim().length > 0) return;
    publishedRef.current = '';
    setTextHtml('');
    setRawHtml('');
    editor?.commands.setContent('', { emitUpdate: false });
  }, [editor, value]);

  const handleToggleFormat = (
    _: unknown,
    nextFormats: EditorFormat[]
  ): void => {
    if (!editor || isReadOnly) return;

    const activeFormats: EditorFormat[] = editorState?.activeFormats ?? [];
    const changed: EditorFormat | undefined = FORMATS.find(
      (format: EditorFormat): boolean =>
        activeFormats.includes(format) !== nextFormats.includes(format)
    );
    if (!changed) return;

    if (changed === 'bold') editor.chain().focus().toggleBold().run();
    if (changed === 'italic') editor.chain().focus().toggleItalic().run();
    if (changed === 'underline') editor.chain().focus().toggleUnderline().run();
  };

  const handleChangeFontFamily = (event: SelectChangeEvent): void => {
    if (!editor || isReadOnly) return;
    editor.chain().focus().setFontFamily(event.target.value).run();
  };

  const handleChangeFontSize = (event: SelectChangeEvent): void => {
    if (!editor || isReadOnly) return;
    editor
      .chain()
      .focus()
      .setFontSize(`${Number(event.target.value)}px`)
      .run();
  };

  return (
    <Box
      className="rounded-md border"
      sx={{ borderColor: 'divider', opacity: isReadOnly ? 0.6 : 1 }}
    >
      <Box className="flex flex-row flex-wrap items-center gap-2 p-2">
        <ToggleButtonGroup
          size="small"
          value={editorState?.activeFormats ?? []}
          disabled={isReadOnly || isSourceMode}
          onChange={handleToggleFormat}
        >
          <ToggleButton value="bold" aria-label="Bold">
            <FormatBoldIcon fontSize="small" />
          </ToggleButton>
          <ToggleButton value="italic" aria-label="Italic">
            <FormatItalicIcon fontSize="small" />
          </ToggleButton>
          <ToggleButton value="underline" aria-label="Underline">
            <FormatUnderlinedIcon fontSize="small" />
          </ToggleButton>
        </ToggleButtonGroup>

        <Divider flexItem orientation="vertical" />

        <Box className="w-44">
          <CustomSelect
            label="Font"
            name="fontFamily"
            size="small"
            isSort={false}
            value={editorState?.fontFamily ?? DEFAULT_FONT_FAMILY}
            isLoading={isReadOnly || isSourceMode}
            handleAction={handleChangeFontFamily}
            items={FONT_FAMILIES.map((family: string): ReactElement => (
              <MenuItem key={family} value={family} sx={{ fontFamily: family }}>
                {family}
              </MenuItem>
            ))}
          />
        </Box>

        <Box className="w-24">
          <CustomSelect
            label="Size"
            name="fontSize"
            size="small"
            isSort={false}
            value={String(editorState?.fontSize ?? DEFAULT_FONT_SIZE)}
            isLoading={isReadOnly || isSourceMode}
            handleAction={handleChangeFontSize}
            items={FONT_SIZES.map((size: number): ReactElement => (
              <MenuItem key={size} value={String(size)}>
                {size}
              </MenuItem>
            ))}
          />
        </Box>

        <Divider flexItem orientation="vertical" />

        <ToggleButton
          size="small"
          value="source"
          aria-label="HTML source"
          selected={isSourceMode}
          disabled={isReadOnly}
          onChange={handleToggleSourceMode}
        >
          <CodeIcon fontSize="small" />
        </ToggleButton>
      </Box>

      <Divider />

      <Box
        sx={{
          '& .broadcast-editor-content': {
            minHeight: 240,
            maxHeight: 480,
            overflowY: 'auto',
            outline: 'none',
            padding: '12px',
            fontFamily: DEFAULT_FONT_FAMILY,
            fontSize: `${DEFAULT_FONT_SIZE}px`
          }
        }}
      >
        {isSourceMode ? (
          <Box
            component="textarea"
            value={rawHtml}
            disabled={isReadOnly}
            spellCheck={false}
            placeholder={RAW_HTML_PLACEHOLDER}
            onChange={handleChangeSource}
            sx={{
              width: '100%',
              minHeight: 240,
              maxHeight: 480,
              padding: '12px',
              border: 0,
              outline: 'none',
              resize: 'vertical',
              fontFamily: 'monospace',
              fontSize: '13px',
              backgroundColor: 'transparent',
              color: 'text.primary'
            }}
          />
        ) : (
          <EditorContent editor={editor} />
        )}
      </Box>
    </Box>
  );
}
