const TWITCH_ORIGIN = "https://www.twitch.tv";

export type TwitchCorsOptions = {
  methods: string;
  headers?: string;
};

function getCorsHeaders(options: TwitchCorsOptions): Headers {
  return new Headers({
    "Access-Control-Allow-Origin": TWITCH_ORIGIN,
    "Access-Control-Allow-Methods": options.methods,
    "Access-Control-Allow-Headers": options.headers ?? "Content-Type, Authorization",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  });
}

function addVaryOrigin(headers: Headers): void {
  const vary = new Set(
    (headers.get("Vary") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
  vary.add("Origin");
  headers.set("Vary", [...vary].join(", "));
}

export function isTwitchWebOrigin(origin: string | null): boolean {
  return origin === TWITCH_ORIGIN;
}

export function withTwitchCors(
  response: Response,
  request: Request,
  options: TwitchCorsOptions,
): Response {
  const headers = new Headers(response.headers);
  addVaryOrigin(headers);
  if (isTwitchWebOrigin(request.headers.get("origin"))) {
    for (const [name, value] of getCorsHeaders(options)) {
      headers.set(name, value);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function twitchCorsOptions(
  request: Request,
  options: TwitchCorsOptions,
): Response {
  if (!isTwitchWebOrigin(request.headers.get("origin"))) {
    return new Response(null, { status: 403 });
  }

  const allowedMethods = options.methods
    .split(",")
    .map((method) => method.trim().toUpperCase());
  const requestedMethod = request.headers
    .get("access-control-request-method")
    ?.toUpperCase();
  if (requestedMethod && !allowedMethods.includes(requestedMethod)) {
    return new Response(null, { status: 405 });
  }

  const allowedHeaders = (options.headers ?? "Content-Type, Authorization")
    .split(",")
    .map((header) => header.trim().toLowerCase());
  const requestedHeaders = request.headers
    .get("access-control-request-headers")
    ?.split(",")
    .map((header) => header.trim().toLowerCase())
    .filter(Boolean);
  if (
    requestedHeaders?.some((header) => !allowedHeaders.includes(header))
  ) {
    return new Response(null, { status: 403 });
  }

  return new Response(null, { status: 204, headers: getCorsHeaders(options) });
}
