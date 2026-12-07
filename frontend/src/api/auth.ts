import { apiRequest } from "./request";
export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  name: string;
  betaInvite?: string;
}

interface AuthUser {
  id: string;
  email: string;
}

type AuthField = keyof RegisterInput;
export type FieldErrors = Partial<Record<AuthField, string[]>>;

interface AuthFailure {
  success: false;
  message?: string;
  error?: { formErrors: string[]; fieldErrors: FieldErrors };
}

export class AuthError extends Error {
  readonly fieldErrors: FieldErrors;

  constructor(message: string, fieldErrors: FieldErrors = {}) {
    super(message);
    this.fieldErrors = fieldErrors;
  }
}

async function readAuthResponse<T extends { success: true }>(
  response: Response,
  fallback: string,
): Promise<T> {
  const data: T | AuthFailure | null = await response.json().catch(() => null);
  if (response.ok && data?.success === true) return data;

  const failure = data?.success === false ? data : undefined;
  throw new AuthError(
    failure?.message ?? failure?.error?.formErrors?.[0] ?? fallback,
    failure?.error?.fieldErrors,
  );
}

async function postAuth<T extends { success: true }>(
  action: "register" | "login" | "logout",
  fallback: string,
  body?: LoginInput | RegisterInput,
) {
  const response = await apiRequest(`/api/auth/${action}`, {
    method: "POST",
    credentials: "include",
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });

  return readAuthResponse<T>(response, fallback);
}

export function registerAccount(input: RegisterInput) {
  return postAuth<{ success: true; user: AuthUser & { created_at: string } }>(
    "register", "Couldn’t create your account. Please try again.", input,
  );
}

export function loginAccount(input: LoginInput) {
  return postAuth<{ success: true; message: string; user: AuthUser }>(
    "login", "Couldn’t log in. Please try again.", input,
  );
}

export function logoutAccount() {
  return postAuth<{ success: true; message: string }>(
    "logout", "Couldn’t log out. Please try again.",
  );
}

export async function getSessionUserId(signal?: AbortSignal) {
  const response = await apiRequest("/api/auth/me", {
    credentials: "include",
    cache: "no-store",
    signal,
  });

  if (response.status === 401) return null;
  
  const data = await readAuthResponse<{ success: true; userId: string }>(
    response, "Couldn’t check your session.",
  );
  if (typeof data.userId !== "string" || data.userId.length === 0) {
    throw new AuthError("Couldn’t check your session.");
  }

  return data.userId;
}
