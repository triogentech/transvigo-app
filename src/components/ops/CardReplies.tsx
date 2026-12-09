import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { brand, fontSize, fontWeight, spacing } from '@/theme';
import { MessageThread } from '@/components/maintenance/MessageThread';
import { showToast } from '@/store/toast.store';
import { errMessage } from '@/api/client';
import type { ThreadMessage } from '@/types/maintenance.types';

/** "Reply" on a ticket or job card: opens the conversation with its reply box, loaded only when asked for. */
export function CardReplies({ load, send, closedNote, onSent }: {
  load: () => Promise<ThreadMessage[]>;
  send: (body: string) => Promise<unknown>;
  closedNote?: string;
  onSent?: () => void;
}) {
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [open, setOpen] = useState(false);
  const fail = (e: unknown, text: string) => showToast({ type: 'error', message: errMessage(e, text) });

  const toggle = (): void => {
    if (!open) load().then(setMessages).catch((e) => fail(e, 'Could not load the replies'));
    setOpen(!open);
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <Pressable onPress={toggle} hitSlop={8} accessibilityRole="button">
        <Text style={{ color: brand.teal, fontSize: fontSize.md, fontWeight: fontWeight.semibold }}>{open ? 'Hide replies' : closedNote ? 'See replies' : 'Reply'}</Text>
      </Pressable>
      {open && messages ? (
        <MessageThread
          messages={messages}
          viewer="ops"
          closedNote={closedNote}
          onSend={async (body) => {
            try {
              await send(body);
              setMessages(await load());
              onSent?.();
            } catch (e) {
              fail(e, 'Could not send the reply');
              throw e;
            }
          }}
        />
      ) : null}
    </View>
  );
}
