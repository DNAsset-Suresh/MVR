/**
 * Real-time availability synchronization hub & version tracker.
 * Broadcasts Server-Sent Events (SSE) when admin availability controls
 * or customer bookings update live slot states, and notifies active
 * assistant session state to invalidate stale cached availability.
 */

let availabilityVersion = 1;
let lastChangeMeta = null;
const sseSubscribers = new Set();
const invalidationHooks = new Set();

export function getAvailabilityVersion() {
  return availabilityVersion;
}

export function getLastAvailabilityChange() {
  return lastChangeMeta;
}

export function resetAvailabilityVersionForTests() {
  availabilityVersion = 1;
  lastChangeMeta = null;
}

/**
 * Registers a callback executed synchronously whenever availability changes
 * (e.g., to invalidate cached session lookups in assistantSessionService).
 */
export function registerAvailabilityInvalidationHook(hookFn) {
  if (typeof hookFn !== 'function') return () => {};
  invalidationHooks.add(hookFn);
  return () => invalidationHooks.delete(hookFn);
}

/**
 * Increments availabilityVersion, invalidates server-side cached assistant availability,
 * and pushes an immediate SSE update event to all open calendar/admin clients.
 */
export function publishAvailabilityUpdate({
  type = 'availability_updated',
  status = null,
  startDate = null,
  endDate = null,
  dates = [],
  reason = null,
  changedBy = 'system',
  affectedBookings = []
} = {}) {
  availabilityVersion += 1;

  const payload = {
    version: availabilityVersion,
    type,
    status,
    startDate,
    endDate,
    dates: Array.isArray(dates) ? dates : [],
    reason: reason || null,
    changedBy,
    affectedBookingsCount: Array.isArray(affectedBookings) ? affectedBookings.length : 0,
    updatedAt: new Date().toISOString()
  };
  lastChangeMeta = payload;

  for (const hook of invalidationHooks) {
    try {
      hook(payload);
    } catch (err) {
      console.warn('[Availability Invalidation Hook Notice]:', err.message);
    }
  }

  const sseMessage = `event: availability-updated\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const clientRes of Array.from(sseSubscribers)) {
    try {
      if (clientRes.writableEnded || clientRes.destroyed) {
        sseSubscribers.delete(clientRes);
        continue;
      }
      clientRes.write(sseMessage);
    } catch {
      sseSubscribers.delete(clientRes);
    }
  }

  return payload;
}

/**
 * Express SSE handler for GET /api/availability/stream.
 */
export function handleAvailabilityStream(req, res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  sseSubscribers.add(res);

  const initialPayload = {
    version: availabilityVersion,
    lastChange: lastChangeMeta,
    connectedAt: new Date().toISOString()
  };
  res.write(`event: connected\ndata: ${JSON.stringify(initialPayload)}\n\n`);

  const heartbeat = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      clearInterval(heartbeat);
      sseSubscribers.delete(res);
      return;
    }
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseSubscribers.delete(res);
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') {
    heartbeat.unref();
  }

  req.on('close', () => {
    clearInterval(heartbeat);
    sseSubscribers.delete(res);
  });
}

