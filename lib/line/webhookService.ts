import prisma from '@/lib/prisma';
import { decryptIfPresent, encryptIfPresent } from '@/lib/encryption';
import { getOrSetCache, invalidateCache } from '@/lib/cache';
import { verifyLineSignature, LineEvent } from '@/lib/line';
import { handleFollowEvent } from '@/lib/line/followHandler';
import { handlePostbackEvent } from '@/lib/line/postbackHandler';
import { handleTextMessageEvent } from '@/lib/line/messageCommandHandler';

export interface DecryptedChannelConfig {
  channelId: string;
  channelSecret: string;
  channelAccessToken: string;
  userId: number;
}

/**
 * Resolves and verifies the matching LINE channel configuration (DB O(1) -> cached active -> env fallback).
 */
export async function resolveMatchedChannelConfig(
  rawBody: string,
  signature: string,
  targetChannelId?: string | null
): Promise<DecryptedChannelConfig | null> {
  // 1. O(1) Direct lookup when channelId is specified in URL path or query parameter
  if (
    targetChannelId &&
    targetChannelId.trim() &&
    targetChannelId !== 'env-default' &&
    targetChannelId !== 'env-configured'
  ) {
    const cleanId = targetChannelId.trim();
    const singleConfig = await getOrSetCache<DecryptedChannelConfig | null>(
      `line:config:${cleanId}`,
      120,
      async () => {
        const cfg = await prisma.lineChannelConfig.findFirst({
          where: { channelId: cleanId, isActive: true },
        });
        if (!cfg) return null;
        return {
          channelId: cfg.channelId,
          channelSecret: decryptIfPresent(cfg.channelSecret),
          channelAccessToken: decryptIfPresent(cfg.channelAccessToken),
          userId: cfg.userId,
        };
      }
    );

    if (singleConfig && verifyLineSignature(rawBody, signature, singleConfig.channelSecret)) {
      return singleConfig;
    }
  }

  // 2. Cached lookup across active channels (avoids repeated DB queries & AES-GCM decryption)
  const activeConfigs = await getOrSetCache<DecryptedChannelConfig[]>(
    'line:active_configs',
    60,
    async () => {
      const rows = await prisma.lineChannelConfig.findMany({
        where: { isActive: true },
      });
      return rows.map((cfg) => ({
        channelId: cfg.channelId,
        channelSecret: decryptIfPresent(cfg.channelSecret),
        channelAccessToken: decryptIfPresent(cfg.channelAccessToken),
        userId: cfg.userId,
      }));
    }
  );

  for (const config of activeConfigs) {
    if (verifyLineSignature(rawBody, signature, config.channelSecret)) {
      return config;
    }
  }

  // 3. Fallback: check environment variables
  const envSecret = process.env.LINE_CHANNEL_SECRET || process.env.channel_secret;
  const envToken = process.env.LINE_CHANNEL_ACCESS_TOKEN || process.env.channel_access_token;
  const envChannelId = process.env.LINE_CHANNEL_ID || process.env.channel_id || 'env-default';

  if (envSecret && envToken) {
    if (verifyLineSignature(rawBody, signature, envSecret)) {
      let teacherUserId = process.env.LINE_USER_ID ? parseInt(process.env.LINE_USER_ID, 10) : 0;
      if (!teacherUserId) {
        const defaultUser = await prisma.user.findFirst({
          orderBy: { id: 'asc' },
          select: { id: true },
        });
        teacherUserId = defaultUser?.id || 1;
      }

      const matchedConfig: DecryptedChannelConfig = {
        channelId: envChannelId,
        channelSecret: envSecret,
        channelAccessToken: envToken,
        userId: teacherUserId,
      };

      // Auto-save/sync into database
      try {
        await prisma.lineChannelConfig.upsert({
          where: { userId: teacherUserId },
          update: {
            channelId: envChannelId,
            channelSecret: encryptIfPresent(envSecret),
            channelAccessToken: encryptIfPresent(envToken),
            isActive: true,
          },
          create: {
            userId: teacherUserId,
            channelId: envChannelId,
            channelSecret: encryptIfPresent(envSecret),
            channelAccessToken: encryptIfPresent(envToken),
            isActive: true,
          },
        });
        invalidateCache('line:');
      } catch (dbErr) {
        console.warn('Auto-save env LINE config warning:', dbErr);
      }

      return matchedConfig;
    } else {
      console.warn('LINE webhook: signature does not match LINE_CHANNEL_SECRET in .env');
    }
  }

  return null;
}

/**
 * Routes a single LINE event to the appropriate handler.
 */
export async function processLineEvent(
  event: LineEvent,
  accessToken: string,
  teacherUserId: number
): Promise<void> {
  if (!event.source?.userId) return;
  if (!event.replyToken) return;

  const lineUserId = event.source.userId;

  if (event.type === 'follow') {
    await handleFollowEvent(event, accessToken);
    return;
  }

  if (event.type === 'postback' && event.postback?.data) {
    await handlePostbackEvent(event, lineUserId, accessToken, teacherUserId);
    return;
  }

  if (event.type === 'message' && event.message?.type === 'text') {
    const text = event.message.text?.trim() || '';
    await handleTextMessageEvent(event, text, lineUserId, accessToken, teacherUserId);
  }
}

/**
 * Processes a batch of LINE webhook events concurrently so batched webhooks stay inside LINE's reply timeout.
 */
export async function processLineWebhookEvents(
  events: LineEvent[],
  config: Pick<DecryptedChannelConfig, 'channelAccessToken' | 'userId'>
): Promise<void> {
  const results = await Promise.allSettled(
    events.map((event) => {
      console.log(`[LINE Webhook] Processing event: ${event.type}`);
      return processLineEvent(event, config.channelAccessToken, config.userId);
    })
  );
  for (const r of results) {
    if (r.status === 'rejected') {
      console.error('[LINE Webhook] Event processing error:', r.reason);
    }
  }
}

export { handleFollowEvent, handlePostbackEvent, handleTextMessageEvent };
