'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { FiSend, FiCalendar, FiClock, FiUser, FiCheck, FiMessageSquare, FiLoader, FiAlertCircle, FiZap } from 'react-icons/fi'

const AGENT_ID = '698b13f9539fe9e46a62432e'
const AGENT_NAME = 'Calendar Assistant Agent'

const THEME_VARS = {
  '--background': '0 0% 100%',
  '--foreground': '0 0% 9%',
  '--card': '0 0% 99%',
  '--card-foreground': '0 0% 9%',
  '--popover': '0 0% 99%',
  '--popover-foreground': '0 0% 9%',
  '--primary': '0 0% 9%',
  '--primary-foreground': '0 0% 98%',
  '--secondary': '0 0% 96%',
  '--secondary-foreground': '0 0% 9%',
  '--muted': '0 0% 94%',
  '--muted-foreground': '0 0% 45%',
  '--accent': '0 0% 92%',
  '--accent-foreground': '0 0% 9%',
  '--destructive': '0 84% 60%',
  '--destructive-foreground': '0 0% 98%',
  '--border': '0 0% 90%',
  '--input': '0 0% 85%',
  '--ring': '0 0% 9%',
  '--radius': '0.875rem',
} as React.CSSProperties

interface CalendarEvent {
  title?: string
  summary?: string
  start?: string
  end?: string
  start_time?: string
  end_time?: string
  date?: string
  attendees?: string[]
  location?: string
  description?: string
}

interface AgentData {
  action_type?: string
  events?: CalendarEvent[]
  created_event?: CalendarEvent | null
  free_slots?: Array<{ start?: string; end?: string; time?: string; date?: string }>
  insights?: Record<string, unknown> | null
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: string
  data?: AgentData
  error?: boolean
}

const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'user',
    text: 'What meetings do I have today?',
    timestamp: '10:00 AM',
  },
  {
    id: 'sample-2',
    role: 'assistant',
    text: 'You have 3 meetings scheduled for today. Here is your schedule:',
    timestamp: '10:01 AM',
    data: {
      action_type: 'view_schedule',
      events: [
        { title: 'Sprint Planning', start_time: '9:00 AM', end_time: '10:00 AM', attendees: ['Alice', 'Bob', 'Carol'], location: 'Conference Room A' },
        { title: 'Design Review', start_time: '11:30 AM', end_time: '12:00 PM', attendees: ['Diana', 'Eve'], location: 'Zoom' },
        { title: '1:1 with Manager', start_time: '3:00 PM', end_time: '3:30 PM', attendees: ['Frank'], location: 'Office 204' },
      ],
    },
  },
  {
    id: 'sample-3',
    role: 'user',
    text: 'What free slots do I have tomorrow?',
    timestamp: '10:02 AM',
  },
  {
    id: 'sample-4',
    role: 'assistant',
    text: 'You have several free slots tomorrow. Here are your available times:',
    timestamp: '10:03 AM',
    data: {
      action_type: 'check_availability',
      events: [],
      free_slots: [
        { time: '8:00 AM - 9:30 AM' },
        { time: '12:00 PM - 1:00 PM' },
        { time: '2:30 PM - 4:00 PM' },
        { time: '4:30 PM - 5:00 PM' },
      ],
    },
  },
  {
    id: 'sample-5',
    role: 'user',
    text: 'Schedule a team sync at 2:30 PM tomorrow for 30 minutes.',
    timestamp: '10:04 AM',
  },
  {
    id: 'sample-6',
    role: 'assistant',
    text: 'I have created the "Team Sync" event on your calendar for tomorrow at 2:30 PM - 3:00 PM.',
    timestamp: '10:05 AM',
    data: {
      action_type: 'create_event',
      events: [],
      created_event: { title: 'Team Sync', start_time: '2:30 PM', end_time: '3:00 PM', location: 'Main Conference Room' },
    },
  },
]

const QUICK_ACTIONS = [
  { label: "Today's meetings", query: 'What meetings do I have today?' },
  { label: 'This week', query: "What's on my calendar this week?" },
  { label: 'Free slots tomorrow', query: 'What free slots do I have tomorrow?' },
]

function generateId(): string {
  return 'id-' + Array.from(crypto.getRandomValues(new Uint8Array(8))).map(b => b.toString(16).padStart(2, '0')).join('')
}

function formatMarkdown(text: string): React.ReactNode[] {
  if (!text || typeof text !== 'string') return []
  const lines = text.split('\n')
  return lines.map((line, i) => {
    if (line.startsWith('### ')) {
      return <h3 key={i} className="text-sm font-semibold mt-3 mb-1">{line.slice(4)}</h3>
    }
    if (line.startsWith('## ')) {
      return <h2 key={i} className="text-base font-semibold mt-3 mb-1">{line.slice(3)}</h2>
    }
    if (line.startsWith('# ')) {
      return <h1 key={i} className="text-lg font-semibold mt-3 mb-1">{line.slice(2)}</h1>
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      return <div key={i} className="flex items-start gap-2 ml-2 my-0.5"><span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-current opacity-50 shrink-0" /><span>{formatInline(line.slice(2))}</span></div>
    }
    if (/^\d+\.\s/.test(line)) {
      const match = line.match(/^(\d+)\.\s(.*)/)
      if (match) {
        return <div key={i} className="flex items-start gap-2 ml-2 my-0.5"><span className="text-muted-foreground font-medium shrink-0">{match[1]}.</span><span>{formatInline(match[2])}</span></div>
      }
    }
    if (line.trim() === '') {
      return <div key={i} className="h-2" />
    }
    return <p key={i} className="my-0.5">{formatInline(line)}</p>
  })
}

function formatInline(text: string): React.ReactNode {
  const parts: React.ReactNode[] = []
  const remaining = text
  let keyIndex = 0
  const regex = /\*\*(.+?)\*\*/g
  let match
  let lastIndex = 0
  while ((match = regex.exec(remaining)) !== null) {
    if (match.index > lastIndex) {
      parts.push(remaining.slice(lastIndex, match.index))
    }
    parts.push(<strong key={keyIndex++} className="font-semibold">{match[1]}</strong>)
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < remaining.length) {
    parts.push(remaining.slice(lastIndex))
  }
  return parts.length > 0 ? <>{parts}</> : text
}

function EventCard({ event }: { event: CalendarEvent }) {
  const title = event?.title ?? event?.summary ?? 'Untitled Event'
  const startTime = event?.start_time ?? event?.start ?? ''
  const endTime = event?.end_time ?? event?.end ?? ''
  const attendees = Array.isArray(event?.attendees) ? event.attendees : []
  const location = event?.location ?? ''

  return (
    <div className="bg-background/80 backdrop-blur-md border border-border/60 rounded-xl p-3 mt-2 transition-all duration-200 hover:shadow-md hover:border-border">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-primary/5 flex items-center justify-center shrink-0 mt-0.5">
          <FiCalendar className="w-4 h-4 text-foreground/70" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-sm text-card-foreground truncate">{title}</p>
          {(startTime || endTime) && (
            <div className="flex items-center gap-1.5 mt-1 text-muted-foreground">
              <FiClock className="w-3.5 h-3.5" />
              <span className="text-xs">{startTime}{endTime ? ` - ${endTime}` : ''}</span>
            </div>
          )}
          {location && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{location}</p>
          )}
          {attendees.length > 0 && (
            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              <FiUser className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              {attendees.slice(0, 4).map((a, idx) => (
                <span key={idx} className="text-xs bg-secondary rounded-md px-1.5 py-0.5 text-secondary-foreground">{typeof a === 'string' ? a : String(a)}</span>
              ))}
              {attendees.length > 4 && <span className="text-xs text-muted-foreground">+{attendees.length - 4} more</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function CreatedEventCard({ event }: { event: CalendarEvent }) {
  const title = event?.title ?? event?.summary ?? 'New Event'
  const startTime = event?.start_time ?? event?.start ?? ''
  const endTime = event?.end_time ?? event?.end ?? ''
  const location = event?.location ?? ''

  return (
    <div className="bg-background/80 backdrop-blur-md border border-border/60 rounded-xl p-3 mt-2 transition-all duration-200 hover:shadow-md">
      <div className="flex items-center gap-2 mb-1.5">
        <div className="w-5 h-5 rounded-full bg-emerald-100 flex items-center justify-center">
          <FiCheck className="w-3 h-3 text-emerald-600" />
        </div>
        <span className="text-xs font-medium text-emerald-600">Event Created</span>
      </div>
      <p className="font-medium text-sm text-card-foreground">{title}</p>
      {(startTime || endTime) && (
        <div className="flex items-center gap-1.5 mt-1 text-muted-foreground">
          <FiClock className="w-3.5 h-3.5" />
          <span className="text-xs">{startTime}{endTime ? ` - ${endTime}` : ''}</span>
        </div>
      )}
      {location && (
        <p className="text-xs text-muted-foreground mt-0.5">{location}</p>
      )}
    </div>
  )
}

function FreeSlotCard({ slot }: { slot: { start?: string; end?: string; time?: string; date?: string } }) {
  const display = slot?.time ?? ((slot?.start ?? '') + (slot?.end ? ` - ${slot.end}` : ''))
  const date = slot?.date ?? ''
  return (
    <div className="flex items-center gap-2.5 bg-background/80 backdrop-blur-md border border-border/60 rounded-lg px-3 py-2 mt-1.5">
      <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
      <span className="text-xs text-card-foreground">{display}{date ? ` (${date})` : ''}</span>
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2.5 max-w-[85%]">
      <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center shrink-0">
        <FiCalendar className="w-3.5 h-3.5 text-foreground/60" />
      </div>
      <div className="bg-card border border-border/50 rounded-2xl rounded-bl-md px-4 py-3">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '0ms' }} />
          <span className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '150ms' }} />
          <span className="w-2 h-2 rounded-full bg-muted-foreground/40 animate-bounce" style={{ animationDelay: '300ms' }} />
        </div>
      </div>
    </div>
  )
}

function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user'
  const events = Array.isArray(message?.data?.events) ? message.data.events : []
  const freeSlots = Array.isArray(message?.data?.free_slots) ? message.data.free_slots : []
  const createdEvent = message?.data?.created_event ?? null

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] flex flex-col items-end">
          <div className="bg-primary text-primary-foreground rounded-2xl rounded-br-md px-4 py-2.5">
            <p className="text-sm leading-relaxed">{message.text}</p>
          </div>
          <span className="text-[10px] text-muted-foreground mt-1 mr-1">{message.timestamp}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-start gap-2.5 max-w-[85%]">
      <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center shrink-0 mt-0.5">
        <FiCalendar className="w-3.5 h-3.5 text-foreground/60" />
      </div>
      <div className="flex flex-col">
        <div className="bg-card border border-border/50 rounded-2xl rounded-bl-md px-4 py-2.5 shadow-sm">
          {message.error ? (
            <div className="flex items-center gap-2 text-destructive">
              <FiAlertCircle className="w-4 h-4 shrink-0" />
              <p className="text-sm">{message.text}</p>
            </div>
          ) : (
            <div className="text-sm text-card-foreground leading-relaxed tracking-[-0.01em]">
              {formatMarkdown(message.text)}
            </div>
          )}
          {events.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {events.map((evt, idx) => (
                <EventCard key={idx} event={evt} />
              ))}
            </div>
          )}
          {createdEvent && <CreatedEventCard event={createdEvent} />}
          {freeSlots.length > 0 && (
            <div className="mt-2">
              {freeSlots.map((slot, idx) => (
                <FreeSlotCard key={idx} slot={slot} />
              ))}
            </div>
          )}
        </div>
        <span className="text-[10px] text-muted-foreground mt-1 ml-1">{message.timestamp}</span>
      </div>
    </div>
  )
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [showSampleData, setShowSampleData] = useState(false)
  const [userId, setUserId] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setUserId(generateId())
    setSessionId(generateId())
  }, [])

  const displayMessages = showSampleData && messages.length === 0 ? SAMPLE_MESSAGES : messages

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [displayMessages, isLoading, scrollToBottom])

  const extractResponseText = useCallback((response: Record<string, unknown>): { text: string; data?: AgentData } => {
    const result = response?.result as Record<string, unknown> | undefined
    const resultData = result?.data as AgentData | undefined

    let text = ''
    if (typeof response?.message === 'string' && response.message) {
      text = response.message
    } else if (typeof result?.summary === 'string' && result.summary) {
      text = result.summary
    } else if (typeof result?.text === 'string' && result.text) {
      text = result.text as string
    } else if (typeof result?.message === 'string' && result.message) {
      text = result.message as string
    } else if (typeof result === 'string') {
      text = result
    } else {
      text = JSON.stringify(result ?? response, null, 2)
    }

    const data: AgentData = {
      action_type: typeof resultData?.action_type === 'string' ? resultData.action_type : undefined,
      events: Array.isArray(resultData?.events) ? resultData.events : [],
      created_event: resultData?.created_event ?? null,
      free_slots: Array.isArray(resultData?.free_slots) ? resultData.free_slots : [],
      insights: (resultData?.insights as Record<string, unknown>) ?? null,
    }

    return { text, data }
  }, [])

  const getTimestamp = useCallback((): string => {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }, [])

  const sendMessage = useCallback(async (messageText: string) => {
    if (!messageText.trim() || isLoading) return

    const userMessage: ChatMessage = {
      id: generateId(),
      role: 'user',
      text: messageText.trim(),
      timestamp: getTimestamp(),
    }

    setMessages(prev => [...prev, userMessage])
    setInput('')
    setIsLoading(true)
    setActiveAgentId(AGENT_ID)

    try {
      const result = await callAIAgent(messageText.trim(), AGENT_ID, {
        user_id: userId,
        session_id: sessionId,
      })

      if (result.success && result.response) {
        const { text, data } = extractResponseText(result.response as unknown as Record<string, unknown>)
        const assistantMessage: ChatMessage = {
          id: generateId(),
          role: 'assistant',
          text,
          timestamp: getTimestamp(),
          data,
        }
        setMessages(prev => [...prev, assistantMessage])
      } else {
        const errorText = result?.error ?? result?.response?.message ?? 'Something went wrong. Please try again.'
        const assistantMessage: ChatMessage = {
          id: generateId(),
          role: 'assistant',
          text: errorText,
          timestamp: getTimestamp(),
          error: true,
        }
        setMessages(prev => [...prev, assistantMessage])
      }
    } catch {
      const assistantMessage: ChatMessage = {
        id: generateId(),
        role: 'assistant',
        text: 'A network error occurred. Please check your connection and try again.',
        timestamp: getTimestamp(),
        error: true,
      }
      setMessages(prev => [...prev, assistantMessage])
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
      inputRef.current?.focus()
    }
  }, [isLoading, userId, sessionId, extractResponseText, getTimestamp])

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault()
    sendMessage(input)
  }, [input, sendMessage])

  const handleQuickAction = useCallback((query: string) => {
    if (showSampleData) {
      setShowSampleData(false)
    }
    sendMessage(query)
  }, [sendMessage, showSampleData])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(input)
    }
  }, [input, sendMessage])

  return (
    <div style={THEME_VARS} className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-background/75 backdrop-blur-2xl border-b border-border/50">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center">
              <FiCalendar className="w-4 h-4 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight leading-none">Calendar Assistant</h1>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-[11px] text-muted-foreground">Calendar Connected</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer select-none">Sample Data</label>
            <button
              id="sample-toggle"
              role="switch"
              aria-checked={showSampleData}
              onClick={() => setShowSampleData(!showSampleData)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${showSampleData ? 'bg-primary' : 'bg-muted'}`}
            >
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-200 ${showSampleData ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
            </button>
          </div>
        </div>
      </header>

      {/* Chat Area */}
      <main className="flex-1 overflow-hidden flex flex-col">
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
            {displayMessages.length === 0 && !isLoading && (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-16 h-16 rounded-2xl bg-secondary flex items-center justify-center mb-5">
                  <FiMessageSquare className="w-7 h-7 text-muted-foreground" />
                </div>
                <h2 className="text-lg font-semibold tracking-tight mb-2">Smart Calendar Assistant</h2>
                <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
                  Ask about your schedule, create meetings, check availability, or get insights about your calendar patterns.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
                  {QUICK_ACTIONS.map((action) => (
                    <button
                      key={action.label}
                      onClick={() => handleQuickAction(action.query)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary text-secondary-foreground text-xs font-medium transition-all duration-200 hover:bg-accent hover:shadow-sm active:scale-95"
                    >
                      <FiZap className="w-3 h-3" />
                      {action.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {displayMessages.map((msg) => (
              <ChatBubble key={msg.id} message={msg} />
            ))}

            {isLoading && <TypingIndicator />}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Quick Actions (when there are messages) */}
        {displayMessages.length > 0 && !isLoading && (
          <div className="max-w-3xl mx-auto w-full px-4 pb-1">
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              {QUICK_ACTIONS.map((action) => (
                <button
                  key={action.label}
                  onClick={() => handleQuickAction(action.query)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-medium transition-all duration-200 hover:bg-accent whitespace-nowrap shrink-0 active:scale-95"
                >
                  <FiZap className="w-3 h-3" />
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input Bar */}
        <div className="sticky bottom-0 bg-background/75 backdrop-blur-2xl border-t border-border/50">
          <form
            onSubmit={handleSubmit}
            className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-2"
          >
            <div className="flex-1 flex items-center bg-secondary/60 border border-border/50 rounded-xl px-3.5 py-2 focus-within:border-ring/40 focus-within:ring-2 focus-within:ring-ring/10 transition-all duration-200">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about your schedule or create a meeting..."
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
                disabled={isLoading}
              />
            </div>
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center transition-all duration-200 hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed active:scale-95 shrink-0"
            >
              {isLoading ? (
                <FiLoader className="w-4 h-4 animate-spin" />
              ) : (
                <FiSend className="w-4 h-4" />
              )}
            </button>
          </form>
        </div>
      </main>

      {/* Agent Info Footer */}
      <div className="border-t border-border/30 bg-secondary/30">
        <div className="max-w-3xl mx-auto px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <div className={`w-2 h-2 rounded-full transition-colors duration-300 ${activeAgentId ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`} />
              <span className="text-[11px] text-muted-foreground font-medium">{AGENT_NAME}</span>
            </div>
            <span className="text-[10px] text-muted-foreground/60">|</span>
            <span className="text-[11px] text-muted-foreground/80">
              {activeAgentId ? 'Processing...' : 'Ready'}
            </span>
          </div>
          <span className="text-[10px] text-muted-foreground/50 font-mono">{AGENT_ID.slice(0, 8)}...</span>
        </div>
      </div>
    </div>
  )
}
