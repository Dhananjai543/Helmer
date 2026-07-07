import { useRef, useEffect } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { yaml } from '@codemirror/lang-yaml'
import { indentUnit } from '@codemirror/language'
import { oneDark } from '@codemirror/theme-one-dark'
import { useTheme } from '@/context/ThemeContext'

interface CodeEditorProps {
  value: string
  onChange?: (value: string) => void
  readOnly?: boolean
  language?: 'yaml' | 'plain'
  className?: string
  style?: React.CSSProperties
}

const lightTheme = EditorView.theme({
  '&': {
    backgroundColor: 'hsl(var(--background))',
    color: 'hsl(var(--foreground))',
    height: '100%'
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: "'Cascadia Code', 'Fira Code', 'Consolas', monospace",
    fontSize: '13px',
    lineHeight: '1.6'
  },
  '.cm-gutters': {
    backgroundColor: 'hsl(var(--muted))',
    color: 'hsl(var(--muted-foreground))',
    borderRight: '1px solid hsl(var(--border))'
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'hsl(var(--accent))'
  },
  '.cm-activeLine': {
    backgroundColor: 'hsl(var(--accent) / 0.5)'
  },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'hsl(var(--primary) / 0.2) !important'
  },
  '.cm-cursor': {
    borderLeftColor: 'hsl(var(--foreground))'
  },
  '.cm-matchingBracket': {
    backgroundColor: 'hsl(var(--primary) / 0.3)',
    outline: 'none'
  },
  '&.cm-focused': {
    outline: 'none'
  },
  '.cm-panels': {
    backgroundColor: 'hsl(var(--secondary))',
    color: 'hsl(var(--foreground))',
    borderBottom: '2px solid hsl(var(--border))',
    padding: '4px 8px'
  },
  '.cm-panels input': {
    backgroundColor: 'hsl(var(--background))',
    color: 'hsl(var(--foreground))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '4px',
    padding: '2px 6px'
  },
  '.cm-panels button': {
    backgroundColor: 'hsl(var(--muted))',
    color: 'hsl(var(--foreground))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '4px',
    padding: '2px 8px'
  },
  '.cm-panels label': {
    fontSize: '13px'
  },
  '.cm-searchMatch': {
    backgroundColor: 'rgba(250, 204, 21, 0.4)'
  },
  '.cm-searchMatch-selected': {
    backgroundColor: 'rgba(249, 115, 22, 0.7)'
  }
})

const darkThemeOverrides = EditorView.theme({
  '&': {
    height: '100%'
  },
  '&.cm-focused': {
    outline: 'none'
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: "'Cascadia Code', 'Fira Code', 'Consolas', monospace",
    fontSize: '13px',
    lineHeight: '1.6'
  }
})

export function CodeEditor({
  value,
  onChange,
  readOnly,
  language = 'yaml',
  className,
  style
}: CodeEditorProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  const { theme } = useTheme()

  onChangeRef.current = onChange

  // Create editor on mount, recreate when theme changes
  useEffect(() => {
    if (!containerRef.current) return

    const extensions = [
      basicSetup,
      EditorView.lineWrapping,
      indentUnit.of('  '),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && onChangeRef.current) {
          onChangeRef.current(update.state.doc.toString())
        }
      })
    ]

    if (language === 'yaml') {
      extensions.push(yaml())
    }

    if (readOnly) {
      extensions.push(EditorState.readOnly.of(true))
      extensions.push(EditorView.editable.of(false))
    }

    if (theme === 'dark') {
      extensions.push(oneDark, darkThemeOverrides)
    } else {
      extensions.push(lightTheme)
    }

    const state = EditorState.create({
      doc: value,
      extensions
    })

    const view = new EditorView({
      state,
      parent: containerRef.current
    })

    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
    // Intentionally only re-create on theme/language/readOnly change, not on value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, language, readOnly])

  // Sync external value changes into the editor without recreating it
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const currentDoc = view.state.doc.toString()
    if (currentDoc !== value) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value }
      })
    }
  }, [value])

  return (
    <div
      ref={containerRef}
      className={`overflow-auto rounded-md border ${className || ''}`}
      style={{ ...style, position: 'relative' }}
    />
  )
}
