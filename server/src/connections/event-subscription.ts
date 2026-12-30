import { DEFAULT_EVENTS } from "./runtime-events";
import { HerdrCompatibilityError } from "../terminal/protocol-compat";
import type { HerdrClient } from "../terminal/herdr-client";
import { createRecoveryReporter, type Logger } from "../utils/logger";
import { sanitizeConnectionError } from "./manager";
import {
  createEventSubscriptionLoop,
  deferredSubscription,
} from "./subscription-loop";
import type { ConnectionIdentity, RuntimeEventConsumer } from "./types";

/** The event stream's ACK/closure boundary, separate from runtime ownership. */
export function createRuntimeEventSubscription(args: {
  herdr: Pick<HerdrClient, "subscribe">;
  tabMoveSupported: () => Promise<boolean>;
  identity: ConnectionIdentity;
  logger: Logger;
  onEvent: RuntimeEventConsumer;
  resetActivity: () => void;
  /** A subscription attempt failed: the runtime decides whether it is gone. */
  onSubscribeError?: (error: Error) => void;
}) {
  const { herdr, identity, logger } = args;
  const eventSubscriptionRecovery = createRecoveryReporter({
    logger: logger.child("events"),
    failureMessage: "event subscription failed",
    recoveryMessage: "event subscription recovered",
  });
  let subscriptionAcknowledged = false;
  const subscriptionClosed = () => {
    if (!subscriptionAcknowledged) return;
    subscriptionAcknowledged = false;
    args.resetActivity();
    args.onEvent(
      { event: "session.subscription_closed", data: {} },
      identity,
      "subscription-closed",
    );
  };
  return createEventSubscriptionLoop({
    // Herdr refuses a subscription that names an event it does not know, so
    // tab order events are asked for only where tab.move exists. A failed
    // probe fails this attempt and the loop retries; only a Herdr this build
    // does not support is subscribed without them.
    subscribe: () =>
      deferredSubscription(
        args
          .tabMoveSupported()
          .catch((error) => {
            if (error instanceof HerdrCompatibilityError) return false;
            throw error;
          })
          .then((tabMove) =>
            herdr.subscribe(
              tabMove ? [...DEFAULT_EVENTS, "tab.moved"] : DEFAULT_EVENTS,
            ),
          ),
      ),
    onReady: () => {
      subscriptionAcknowledged = true;
      args.resetActivity();
      // Browser snapshots may start before the subscription ACK. Reconcile
      // after every ACK (including reconnect) to close that missed-event gap.
      // The browser's generic refresh path queues another snapshot if busy.
      args.onEvent(
        { event: "session.resync_required", data: {} },
        identity,
        "subscription-ready",
      );
      if (!eventSubscriptionRecovery.recovered({ connection: identity.id })) {
        logger.info("subscribed to Herdr events", { connection: identity.id });
      }
    },
    onSubscribeError: (error) => {
      subscriptionClosed();
      eventSubscriptionRecovery.failure(sanitizeConnectionError(error), {
        connection: identity.id,
        retry_ms: 2_000,
      });
      args.onSubscribeError?.(error);
    },
    onSubscriptionClosed: () => {
      subscriptionClosed();
      eventSubscriptionRecovery.failure("subscription closed", {
        connection: identity.id,
        retry_ms: 2_000,
      });
    },
  });
}
