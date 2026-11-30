import { handleAuth } from "./_lib/oauth.js";

export function GET(request) {
  return handleAuth(request, process.env);
}
