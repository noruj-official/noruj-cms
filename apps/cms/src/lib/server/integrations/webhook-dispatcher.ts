/**
 * Typed inbound webhook event dispatcher for verified integration deliveries.
 * Register handlers for built-in or package integrations here; verified events
 * from declarative integrations without a custom handler are still logged cleanly.
 */

export interface VerifiedWebhookEvent {
	userId: string;
	integrationId: string;
	eventType: string;
	payload: unknown;
	rawBody: string;
	payloadSha256: string;
	scheme: 'noruj' | 'stripe' | 'none';
	receivedAt: number;
}

export interface WebhookDispatchResult {
	handled: boolean;
	action?: string;
}

export type WebhookEventHandler = (event: VerifiedWebhookEvent) => Promise<WebhookDispatchResult>;

const handlers = new Map<string, WebhookEventHandler>();

export function registerWebhookHandler(integrationId: string, handler: WebhookEventHandler): void {
	handlers.set(integrationId, handler);
}

export async function dispatchWebhookEvent(event: VerifiedWebhookEvent): Promise<WebhookDispatchResult> {
	const handler = handlers.get(event.integrationId);
	if (!handler) {
		return { handled: false, action: 'logged_only' };
	}
	return handler(event);
}

// Reference Stripe Payments handler: acknowledges key Checkout & subscription lifecycle events.
registerWebhookHandler('payments-stripe', async (event) => {
	const supported = new Set([
		'checkout.session.completed',
		'invoice.paid',
		'invoice.payment_failed',
		'customer.subscription.created',
		'customer.subscription.updated',
		'customer.subscription.deleted'
	]);
	if (supported.has(event.eventType)) {
		return { handled: true, action: `stripe:${event.eventType}` };
	}
	return { handled: false, action: 'ignored_event_type' };
});
