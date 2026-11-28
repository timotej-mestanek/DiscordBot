import { NextResponse } from "next/server";
import { getCurrentAccount } from "@/lib/auth/session";
import {
  authenticateTwitchApiRequest,
  type ServerAccessToken,
} from "@/lib/auth/twitch-user-access";
import {
  isTwitchWebOrigin,
  twitchCorsOptions,
  withTwitchCors,
} from "@/lib/http/twitch-cors";
import { getAccountPointBalances } from "@/lib/points";

export const dynamic = "force-dynamic";

const POINTS_CORS = {
  methods: "GET, OPTIONS",
  headers: "Authorization, Content-Type, X-Twitch-Access-Token",
};

function jsonResponse(
  request: Request,
  body: unknown,
  init?: ResponseInit,
): Response {
  return withTwitchCors(NextResponse.json(body, init), request, POINTS_CORS);
}

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, POINTS_CORS);
}

export async function GET(request: Request) {
  let identities:
    | Array<{
        provider: string;
        provider_user_id: string;
        display_name: string;
      }>
    | null = null;
  let serverAccessToken: ServerAccessToken | undefined;

  if (isTwitchWebOrigin(request.headers.get("origin"))) {
    try {
      const authorization = await authenticateTwitchApiRequest(request);
      if (!authorization.ok) {
        return jsonResponse(
          request,
          { error: authorization.error },
          { status: authorization.status },
        );
      }
      identities = authorization.account.identities;
      serverAccessToken = authorization.serverAccessToken;
    } catch (error) {
      console.error("Twitch points authorization failed:", error);
      return jsonResponse(
        request,
        { error: "Could not verify your Twitch account. Please try again." },
        { status: 503 },
      );
    }
  } else {
    const account = await getCurrentAccount();
    identities = account?.identities ?? null;
  }

  if (!identities) {
    return jsonResponse(
      request,
      { error: "Sign in to continue." },
      { status: 401 },
    );
  }

  try {
    const balances = await getAccountPointBalances(identities);
    return jsonResponse(
      request,
      {
        ...balances,
        linked: {
          discord: balances.discord !== null,
          twitch: balances.twitchCustom !== null,
        },
        ...(serverAccessToken ?? {}),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Point balances endpoint failed:", error);
    return jsonResponse(
      request,
      { error: "Could not load point balances." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
