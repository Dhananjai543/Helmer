import { useState, useCallback, useRef, useEffect, forwardRef, useImperativeHandle, useMemo } from 'react'
import { Search, ChevronUp, ChevronDown, X } from 'lucide-react'

interface SearchableTextareaProps {
  value: string
  onChange?: (value: string) => void
  readOnly?: boolean
  className?: string
  style?: React.CSSProperties
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
}

export interface SearchableTextareaRef {
  focus: () => void
}

export const SearchableTextarea = forwardRef<SearchableTextareaRef, SearchableTextareaProps>(
  ({ value, onChange, readOnly, className, style, onKeyDown }, ref) => {
    const [searchOpen, setSearchOpen] = useState(false)
    const [searchTerm, setSearchTerm] = useState('')
    const [matches, setMatches] = useState<number[]>([])
    const [currentMatch, setCurrentMatch] = useState(0)
    const textareaRef = useRef<HTMLTextAreaElement>(null)
    const backdropRef = useRef<HTMLDivElement>(null)
    const searchInputRef = useRef<HTMLInputElement>(null)

    useImperativeHandle(ref, () => ({
      focus: () => textareaRef.current?.focus()
    }))

    useEffect(() => {
      if (!searchTerm) {
        setMatches([])
        setCurrentMatch(0)
        return
      }
      const term = searchTerm.toLowerCase()
      const text = value.toLowerCase()
      const positions: number[] = []
      let idx = 0
      while ((idx = text.indexOf(term, idx)) !== -1) {
        positions.push(idx)
        idx += 1
      }
      setMatches(positions)
      setCurrentMatch((prev) => (positions.length > 0 ? Math.min(prev, positions.length - 1) : 0))
    }, [searchTerm, value])

    // Build highlighted HTML for the backdrop
    const highlightedHtml = useMemo(() => {
      if (!searchTerm || matches.length === 0) {
        return escapeHtml(value) + '\n'
      }

      const parts: string[] = []
      let lastIndex = 0

      for (let i = 0; i < matches.length; i++) {
        const pos = matches[i]
        if (pos > lastIndex) {
          parts.push(escapeHtml(value.substring(lastIndex, pos)))
        }
        const matchText = value.substring(pos, pos + searchTerm.length)
        const isCurrent = i === currentMatch
        parts.push(
          `<mark class="${isCurrent ? 'search-current' : 'search-match'}">${escapeHtml(matchText)}</mark>`
        )
        lastIndex = pos + searchTerm.length
      }

      if (lastIndex < value.length) {
        parts.push(escapeHtml(value.substring(lastIndex)))
      }

      return parts.join('') + '\n'
    }, [value, searchTerm, matches, currentMatch])

    // Sync scroll between textarea and backdrop
    const handleScroll = useCallback(() => {
      if (textareaRef.current && backdropRef.current) {
        backdropRef.current.scrollTop = textareaRef.current.scrollTop
        backdropRef.current.scrollLeft = textareaRef.current.scrollLeft
      }
    }, [])

    const jumpToMatch = useCallback(
      (position: number) => {
        const textarea = textareaRef.current
        if (!textarea || !searchTerm) return

        // Create a mirror div to measure the pixel height of text up to the match
        const computed = getComputedStyle(textarea)
        const mirror = document.createElement('div')
        mirror.style.position = 'absolute'
        mirror.style.left = '-9999px'
        mirror.style.top = '0'
        mirror.style.visibility = 'hidden'
        mirror.style.whiteSpace = 'pre-wrap'
        mirror.style.wordWrap = 'break-word'
        mirror.style.overflow = 'hidden'
        mirror.style.width = textarea.clientWidth + 'px'
        mirror.style.fontFamily = computed.fontFamily
        mirror.style.fontSize = computed.fontSize
        mirror.style.lineHeight = computed.lineHeight
        mirror.style.letterSpacing = computed.letterSpacing
        mirror.style.padding = computed.padding
        mirror.style.border = computed.border
        mirror.style.boxSizing = computed.boxSizing
        mirror.textContent = value.substring(0, position)
        document.body.appendChild(mirror)
        const matchTop = mirror.scrollHeight
        document.body.removeChild(mirror)

        // Scroll so the match is roughly centered vertically
        textarea.scrollTop = Math.max(0, matchTop - textarea.clientHeight / 2)
        textarea.focus()
        textarea.setSelectionRange(position, position + searchTerm.length)

        // Sync backdrop
        requestAnimationFrame(() => {
          if (backdropRef.current) {
            backdropRef.current.scrollTop = textarea.scrollTop
            backdropRef.current.scrollLeft = textarea.scrollLeft
          }
          searchInputRef.current?.focus()
        })
      },
      [searchTerm, value]
    )

    const goToMatch = useCallback(
      (direction: 'next' | 'prev') => {
        if (matches.length === 0) return
        let next: number
        if (direction === 'next') {
          next = (currentMatch + 1) % matches.length
        } else {
          next = (currentMatch - 1 + matches.length) % matches.length
        }
        setCurrentMatch(next)
        jumpToMatch(matches[next])
      },
      [matches, currentMatch, jumpToMatch]
    )

    const handleTextareaKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
          e.preventDefault()
          setSearchOpen(true)
          setTimeout(() => searchInputRef.current?.focus(), 50)
          return
        }
        if (e.key === 'Escape' && searchOpen) {
          setSearchOpen(false)
          setSearchTerm('')
          return
        }
        onKeyDown?.(e)
      },
      [searchOpen, onKeyDown]
    )

    const handleSearchKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          goToMatch(e.shiftKey ? 'prev' : 'next')
        }
        if (e.key === 'Escape') {
          setSearchOpen(false)
          setSearchTerm('')
          textareaRef.current?.focus()
        }
      },
      [goToMatch]
    )

    const closeSearch = useCallback(() => {
      setSearchOpen(false)
      setSearchTerm('')
      textareaRef.current?.focus()
    }, [])

    const hasHighlights = searchOpen && searchTerm && matches.length > 0

    return (
      <div className="relative flex flex-1 flex-col">
        {searchOpen && (
          <div className="flex items-center gap-2 rounded-t-md border border-b-0 bg-background px-3 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search... (Enter to jump, Esc to close)"
              className="h-7 flex-1 bg-transparent text-sm focus:outline-none"
              autoFocus
            />
            {searchTerm && (
              <span className="text-xs text-muted-foreground">
                {matches.length > 0 ? `${currentMatch + 1} of ${matches.length}` : 'No results'}
              </span>
            )}
            <button
              onClick={() => goToMatch('prev')}
              disabled={matches.length === 0}
              className="rounded p-0.5 hover:bg-accent disabled:opacity-30"
              tabIndex={-1}
            >
              <ChevronUp className="h-4 w-4" />
            </button>
            <button
              onClick={() => goToMatch('next')}
              disabled={matches.length === 0}
              className="rounded p-0.5 hover:bg-accent disabled:opacity-30"
              tabIndex={-1}
            >
              <ChevronDown className="h-4 w-4" />
            </button>
            <button onClick={closeSearch} className="rounded p-0.5 hover:bg-accent" tabIndex={-1}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="relative" style={style}>
          {/* Highlight backdrop */}
          {hasHighlights && (
            <div
              ref={backdropRef}
              className={`pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words ${searchOpen ? 'rounded-b-md rounded-t-none' : 'rounded-md'} border border-transparent p-4 font-mono text-sm leading-relaxed`}
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          )}

          <textarea
            ref={textareaRef}
            value={value}
            onChange={onChange ? (e) => onChange(e.target.value) : undefined}
            readOnly={readOnly}
            spellCheck={false}
            onKeyDown={handleTextareaKeyDown}
            onScroll={handleScroll}
            className={`relative h-full w-full ${hasHighlights ? 'caret-white text-transparent' : ''} ${searchOpen ? 'rounded-b-md rounded-t-none' : 'rounded-md'} border bg-secondary/30 p-4 font-mono text-sm leading-relaxed focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary ${className || ''}`}
            style={hasHighlights ? { background: 'transparent' } : undefined}
          />
        </div>

        <style>{`
          .search-match {
            background-color: rgba(250, 204, 21, 0.4);
            color: inherit;
            border-radius: 2px;
          }
          .search-current {
            background-color: rgba(249, 115, 22, 0.7);
            color: white;
            border-radius: 2px;
          }
        `}</style>
      </div>
    )
  }
)

SearchableTextarea.displayName = 'SearchableTextarea'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
