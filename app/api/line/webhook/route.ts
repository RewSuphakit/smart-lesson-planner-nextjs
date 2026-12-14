/**
 * LINE Webhook Handler
 *
 * POST /api/line/webhook
 * POST /api/line/webhook/[channelId]
 *
 * Receives events from LINE Messaging API, verifies signature,
 * and delegates event processing to lib/line/webhookService.
 */

import { NextRequest, NextResponse } from 'next/server';
import { LineWebhookBody } from '@/lib/line';
import {
  resolveMatchedChannelConfig,
  processLineWebhookEvents,
} from '@/lib/line/webhookService';

// GET /api/line/webhook — Minimal health check (does not expose internal counts or secret metadata)
export async function GET() {
  return NextResponse.json({
    status: 'ok',
    message: 'Webhook endpoint is running',
  });
}

// POST /api/line/webhook (and /api/line/webhook/[channelId])
export async function POST(request: NextRequest) {
  const pathSegments = request.nextUrl.pathname.split('/').filter(Boolean);
  const pathChannelId =
    pathSegments.length >= 4 && pathSegments[2] === 'webhook'
      ? decodeURIComponent(pathSegments[3])
      : undefined;
  return handleLineWebhook(request, pathChannelId);
}

async function handleLineWebhook(request: NextRequest, explicitChannelId?: string) {
  try {
    // 1. Read raw body for signature verification
    const rawBody = await request.text();
    const signature = request.headers.get('x-line-signature') || '';

    if (!rawBody || !signature) {
      return NextResponse.json({ message: 'Missing body or signature' }, { status: 400 });
    }

    // 2. Parse body
    let body: LineWebhookBody;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ message: 'Invalid JSON' }, { status: 400 });
    }

    if (!body.events || body.events.length === 0) {
      // Webhook verification from LINE (empty events)
      return NextResponse.json({ status: 'ok' });
    }

    // 3. Find matching LINE channel config & verify X-Line-Signature
    const targetChannelId = explicitChannelId || request.nextUrl.searchParams.get('channel_id');
    const matchedConfig = await resolveMatchedChannelConfig(rawBody, signature, targetChannelId);

    if (!matchedConfig) {
      console.error('LINE webhook: no matching channel config for signature');
      return NextResponse.json({ message: 'Invalid signature' }, { status: 401 });
    }

    // 4. Forward events to webhook service
    await processLineWebhookEvents(body.events, matchedConfig);

    return NextResponse.json({ status: 'ok' });
  } catch (error) {
    console.error('LINE webhook error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
