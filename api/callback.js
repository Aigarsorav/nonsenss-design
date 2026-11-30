import { handleCallback } from "./_lib/oauth.js";

export function GET(request) {
  return handleCallback(request, process.env);
}
