// How long to wait for an answer the AI writes. brain gives the model 20 seconds a call and makes a second call when the
// first gave too few usable replies, so 40, and a few more for the call itself. Giving up sooner loses an answer the
// team has already paid for: brain counts the ask before it calls the model.
export const AI_WAIT_MS = 45_000;
// From here on the page says it is still at it: our own model answers in about 2 seconds.
export const AI_SLOW_MS = 8_000;
