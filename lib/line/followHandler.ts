import { LineEvent, replyMessage, buildHelpMessage } from '@/lib/line';

/**
 * Handles LINE `follow` event when a user adds the bot as a friend.
 */
export async function handleFollowEvent(
  event: LineEvent,
  accessToken: string
): Promise<void> {
  if (!event.replyToken) return;
  await replyMessage(event.replyToken, [buildHelpMessage()], accessToken);
}
