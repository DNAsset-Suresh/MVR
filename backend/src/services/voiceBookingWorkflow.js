import { detectResponseStyle } from './dateParserService.js';
import {
  OFFICIAL_SERVICE_TITLES,
  normalizeServiceType
} from './serviceCatalog.js';
import {
  extractPhoneFromText,
  extractEmailFromText,
  extractCityFromText,
  extractOrganizerNameFromText,
  isExplicitConfirmation,
  isNegativeCancellation as isCancellationText,
  updateServerBookingDraft,
  confirmServerBooking,
  cancelServerBooking
} from './conversationalBookingService.js';
import { isReferencingPreviousSlot } from './bookingLifecycleService.js';

export const VALID_SERVICES = OFFICIAL_SERVICE_TITLES;

export function extractPhone(text) {
  return extractPhoneFromText(text, { allowBare: true });
}

export function extractEmail(text) {
  return extractEmailFromText(text);
}

export function extractServiceType(text) {
  return normalizeServiceType(text);
}

export function extractCity(text) {
  return extractCityFromText(text);
}

export function extractOrganizerName(text) {
  return extractOrganizerNameFromText(text);
}

export function isAffirmativeConfirmation(text) {
  return isExplicitConfirmation(text);
}

export function isNegativeCancellation(text) {
  return isCancellationText(text);
}

/**
 * Deterministic multi-field & multi-turn conversational booking handler.
 * Supports Tamil, English, and Tanglish; enforces real DB availability,
 * exact dates, ₹0 confirmation summary, explicit consent, and email status.
 */
export async function processVoiceBookingTurn({
  message,
  language = 'ta-IN',
  currentDraft = null,
  lastAvailability = null,
  style: requestedStyle = null,
  sessionExists = true
}) {
  const text = String(message || '').trim();
  const style = requestedStyle || detectResponseStyle(text, language, currentDraft?.style || null);

  if (isNegativeCancellation(text)) {
    const cancelled = cancelServerBooking({ draft: currentDraft, style });
    return {
      success: true,
      stage: 'cancelled',
      draft: cancelled.draft,
      action: cancelled.action,
      replyText: cancelled.replyText,
      replyEnglish: cancelled.replyEnglish,
      replyTamil: cancelled.replyTamil,
      replyTanglish: cancelled.replyTanglish
    };
  }

  // If summary is waiting for explicit confirmation (or recovering from an uncertain submission attempt or repeating confirmation)
  if ((currentDraft?.awaitingConfirmation || currentDraft?.lastAttemptUncertain || currentDraft?.submittedBooking) && isExplicitConfirmation(text)) {
    const confirmed = await confirmServerBooking({
      draft: currentDraft,
      userMessage: text,
      style,
      sessionExists
    });
    return {
      success: confirmed.success,
      stage: confirmed.confirmed ? 'confirmed' : (confirmed.code || 'confirmation_error'),
      draft: confirmed.draft,
      booking: confirmed.booking || null,
      referenceCode: confirmed.referenceCode || null,
      emailDelivery: confirmed.emailDelivery || null,
      applicablePriceInr: confirmed.applicablePriceInr,
      alternatives: confirmed.alternatives || null,
      action: confirmed.action || null,
      replyText: confirmed.replyText,
      replyEnglish: confirmed.replyEnglish,
      replyTamil: confirmed.replyTamil,
      replyTanglish: confirmed.replyTanglish
    };
  }

  const initialUpdates = {};
  if ((!currentDraft || !currentDraft.eventDate) && lastAvailability?.eventDate && isReferencingPreviousSlot(text)) {
    initialUpdates.eventDate = lastAvailability.eventDate;
    if (lastAvailability.preferredSlot) {
      initialUpdates.preferredSlot = lastAvailability.preferredSlot;
    }
  }

  // Extract all fields / apply corrections / check availability & alternatives
  const updated = await updateServerBookingDraft({
    draft: currentDraft,
    updates: initialUpdates,
    rawText: text,
    style
  });

  return {
    success: updated.success,
    stage: updated.draft?.stage || (updated.slotUnavailable ? 'unavailable' : 'collecting'),
    draft: updated.draft,
    summary: updated.summary || null,
    alternatives: updated.alternatives || null,
    requiresExplicitConfirmation: Boolean(updated.readyForConfirmation),
    requiresDateClarification: Boolean(updated.requiresDateClarification),
    action: updated.action || null,
    replyText: updated.replyText,
    replyEnglish: updated.replyEnglish,
    replyTamil: updated.replyTamil,
    replyTanglish: updated.replyTanglish
  };
}
