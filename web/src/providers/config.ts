/**
 * Relay mode (OpenAI only) sends the key through the Worker because direct
 * browser calls to OpenAI are unproven. The owner approved it on 2026-12-15,
 * provided it only happens after an explicit user click. Setting this to false
 * removes every relay path (ask creation and the key check).
 */
export const RELAY_ENABLED: boolean = true;
