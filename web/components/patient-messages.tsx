"use client";

import { format } from "date-fns";
import { ArrowUp } from "lucide-react";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { useLiveEvents } from "@/hooks/use-live-events";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import {
  Message,
  MessageContent,
  MessageFooter,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  getMessages,
  sendMessage,
  type Message as PatientMessage,
  type Patient,
} from "@/lib/api";

/** Sent by the API whenever a message is added to any patient's thread. */
const MESSAGE_EVENTS = ["message"];

/**
 * Text conversation with a patient. Messages are saved but not sent: an SMS
 * provider still has to be connected behind `sendMessage` and for inbound texts.
 */
export function PatientMessages({
  patient,
  className,
}: {
  patient: Patient;
  className?: string;
}) {
  const [messages, setMessages] = useState<PatientMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getMessages(patient.id)
      .then(setMessages)
      .catch(() => setError("Could not load messages."));
  }, [patient.id]);

  useEffect(load, [load]);
  // A text the system sends this patient (their appointment, say) shows up
  // without a refresh.
  useLiveEvents(load, MESSAGE_EVENTS);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const message = await sendMessage(patient.id, body);
      setMessages((current) => [...current, message]);
      setDraft("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  // Enter sends; Shift+Enter starts a new line.
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Messages</CardTitle>
      </CardHeader>
      <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
        {/* Like a text thread: open at the newest message and follow new ones at the bottom. */}
        <MessageScrollerProvider autoScroll defaultScrollPosition="end">
          <MessageScroller>
            <MessageScrollerViewport>
              <MessageScrollerContent className="gap-4 p-(--card-spacing)">
                {messages.length === 0 && (
                  <p className="m-auto text-muted-foreground">
                    No messages yet.
                  </p>
                )}
                {messages.map((message) => {
                  const outbound = message.direction === "outbound";
                  return (
                    <MessageScrollerItem
                      key={message.id}
                      messageId={message.id}
                    >
                      <Message align={outbound ? "end" : "start"}>
                        <MessageContent className="gap-1">
                          <Bubble variant={outbound ? "default" : "muted"}>
                            <BubbleContent className="whitespace-pre-wrap">
                              {message.body}
                            </BubbleContent>
                          </Bubble>
                          <MessageFooter>
                            {format(
                              new Date(message.created_at),
                              "d MMM, HH:mm",
                            )}
                          </MessageFooter>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  );
                })}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-2">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <form onSubmit={submit}>
          <InputGroup>
            <InputGroupTextarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={keyDown}
              placeholder={`Message ${patient.name}`}
              aria-label={`Message ${patient.name}`}
              className="max-h-32 min-h-10"
              rows={1}
            />
            <InputGroupAddon align="block-end" className="justify-end p-2">
              <InputGroupButton
                type="submit"
                variant="default"
                size="icon-sm"
                aria-label="Send message"
                disabled={!draft.trim() || sending}
              >
                <ArrowUp aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </form>
      </CardFooter>
    </Card>
  );
}
