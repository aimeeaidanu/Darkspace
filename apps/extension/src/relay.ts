import { brightspaceFetch } from './brightspaceFetch.ts';
import { isRelayRequest, type RelayResponse } from './relayMessage.ts';

/*
 * Runs in open Brightspace tabs. The dashboard falls back to it when the browser won't
 * send Brightspace cookies from an extension page. It only answers this extension.
 */
chrome.runtime.onMessage.addListener((message: unknown, sender, respond: (response: RelayResponse) => void) => {
  if (sender.id !== chrome.runtime.id || !isRelayRequest(message)) return;
  brightspaceFetch(message.path).then(
    (result) => respond({ result }),
    () => respond({ failed: true }),
  );
  return true; // The answer comes later.
});
