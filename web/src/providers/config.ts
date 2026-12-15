/**
 * Relay mode (OpenAI only) sends the key through the Worker because direct
 * browser calls to OpenAI are unproven. Not yet approved by the owner: set this
 * to false to remove every relay path (ask creation and the key check).
 */
export const RELAY_ENABLED: boolean = true;
