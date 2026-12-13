import { SignJWT } from "jose/jwt/sign";
import { jwtVerify } from "jose/jwt/verify";

export const SESSION_COOKIE_NAME = "fluentia_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;
const SESSION_ISSUER = "fluentia";
const SESSION_AUDIENCE = "fluentia-web";
const ALLOWED_REQUEST_ORIGINS = new Set([
  "https://fluential.ir",
  "https://www.fluential.ir",
  "https://fluentia.ir.paasta.app",
  "https://fluential.ir.paasta.app",
  "http://localhost:3000",
]);

export type AuthenticatedRole = "student" | "instructor" | "admin";

export interface SessionUser {
  id: string;
  email: string;
  role: AuthenticatedRole;
  name?: string;
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || new TextEncoder().encode(secret).byteLength < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 bytes.");
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(user: SessionUser) {
  return new SignJWT({
    email: user.email,
    role: user.role,
    ...(user.name ? { name: user.name } : {}),
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.id)
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  const secret = getJwtSecret();
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
    });
    const role = payload.role;
    if (
      typeof payload.sub !== "string"
      || typeof payload.email !== "string"
      || (role !== "student" && role !== "instructor" && role !== "admin")
    ) {
      return null;
    }
    return {
      id: payload.sub,
      email: payload.email,
      role,
      ...(typeof payload.name === "string" ? { name: payload.name } : {}),
    };
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function isSameOriginRequestBehindProxy(request: Request) {
  const originHeader = request.headers.get("origin");
  const source = originHeader !== null ? originHeader : request.headers.get("referer");
  if (!source) return false;

  let sourceOrigin: string;
  try {
    const parsedSource = new URL(source);
    if (
      (parsedSource.protocol !== "http:" && parsedSource.protocol !== "https:")
      || parsedSource.username
      || parsedSource.password
    ) return false;
    sourceOrigin = parsedSource.origin;
  } catch {
    return false;
  }

  const requestUrl = new URL(request.url);
  const trustedOrigins = new Set([requestUrl.origin]);
  for (const configuredUrl of [process.env.NEXT_PUBLIC_APP_URL, process.env.APP_URL]) {
    if (!configuredUrl) continue;
    try {
      const parsedUrl = new URL(configuredUrl);
      if (
        (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:")
        && !parsedUrl.username
        && !parsedUrl.password
      ) {
        trustedOrigins.add(parsedUrl.origin);
      }
    } catch {
      // Ignore invalid optional origin configuration.
    }
  }

  const firstHeaderValue = (value: string | null) => value?.split(",")[0].trim() || null;
  const forwardedProtocol = firstHeaderValue(request.headers.get("x-forwarded-proto"));
  const hostProtocol = forwardedProtocol === "http" || forwardedProtocol === "https"
    ? `${forwardedProtocol}:`
    : requestUrl.protocol;
  const hosts = [
    firstHeaderValue(request.headers.get("x-forwarded-host")),
    firstHeaderValue(request.headers.get("host")),
  ];
  for (const host of hosts) {
    if (!host) continue;
    try {
      const parsedHost = new URL(`${hostProtocol}//${host}`);
      if (
        (parsedHost.protocol === "http:" || parsedHost.protocol === "https:")
        && !parsedHost.username
        && !parsedHost.password
        && parsedHost.pathname === "/"
        && !parsedHost.search
        && !parsedHost.hash
      ) {
        trustedOrigins.add(parsedHost.origin);
      }
    } catch {
      // Ignore malformed forwarded or host headers.
    }
  }

  return trustedOrigins.has(sourceOrigin);
}

export function isAllowedRequestOrigin(request: Request) {
  const allowedOrigins = new Set(ALLOWED_REQUEST_ORIGINS);
  for (const configuredUrl of [process.env.NEXT_PUBLIC_APP_URL, process.env.NEXT_PUBLIC_SITE_URL]) {
    if (!configuredUrl) continue;
    try {
      const parsedUrl = new URL(configuredUrl);
      if (parsedUrl.protocol === "https:" || parsedUrl.hostname === "localhost") {
        allowedOrigins.add(parsedUrl.origin);
      }
    } catch {
      // Ignore invalid optional origin configuration.
    }
  }

  const originHeaders = [
    request.headers.get("origin"),
    request.headers.get("referer"),
  ].filter((value): value is string => value !== null);

  const hasAllowedOrigin = originHeaders.some((value) => {
    try {
      const parsedOrigin = new URL(value).origin;
      return (
        allowedOrigins.has(parsedOrigin)
        || parsedOrigin === new URL(request.url).origin
      );
    } catch {
      return false;
    }
  });

  return hasAllowedOrigin;
}
