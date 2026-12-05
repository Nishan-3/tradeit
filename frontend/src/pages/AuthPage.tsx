import { useState } from "react";
import type { FormEvent, InputHTMLAttributes } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AuthError, registerAccount } from "../api/auth";
import type { FieldErrors } from "../api/auth";
import { accountDestination } from "../auth/AuthRoutes";
import { useAuth } from "../auth/AuthContext";

interface AuthFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  name: keyof FieldErrors;
  label: string;
  errors?: string[];
}

function AuthField({ label, name, errors, ...input }: AuthFieldProps) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <input
        {...input}
        id={name}
        name={name}
        required
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? `${name}-errors` : input["aria-describedby"]}
        className="w-full rounded-lg border border-line bg-white px-3 py-2.5 aria-invalid:border-red-600"
      />
      {errors?.length ? <p id={`${name}-errors`} className="mt-1 text-sm text-red-800">{errors.join(" ")}</p> : null}
    </div>
  );
}

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const isRegister = mode === "register";
  const { login } = useAuth();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const destination = accountDestination(state);
  const returnTo = destination === "/" ? undefined : destination;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim();

    setError("");
    setFieldErrors({});
    if (isRegister && name.length < 2) {
      setFieldErrors({ name: ["Enter at least 2 characters."] });
      setError("Check your display name.");
      return;
    }

    setPending(true);
    try {
      if (isRegister) {
        await registerAccount({ email, password, name });
        navigate("/login", { replace: true, state: { registeredEmail: email, returnTo } });
      } else {
        await login({ email, password });
        navigate(destination, { replace: true });
      }
    } catch (error) {
      setError(error instanceof AuthError ? error.message : "Couldn’t reach TradeIt. Please try again.");
      if (error instanceof AuthError) setFieldErrors(error.fieldErrors);
    } finally {
      setPending(false);
    }
  }

  const registeredEmail = !isRegister && typeof state?.registeredEmail === "string"
    ? state.registeredEmail : undefined;

  return (
    <main className="mx-auto max-w-lg px-5 py-8 sm:px-8 sm:py-14">
      <div className="overflow-hidden rounded-3xl border border-line bg-white">
        <header className="marketplace-hero bg-ink px-6 py-7 text-white sm:px-8">
          <h1 className="text-3xl font-extrabold tracking-tight">{isRegister ? "Create your account" : "Log in to TradeIt"}</h1>
          <p className="mt-2 text-emerald-50">
            {isRegister ? "Join your student marketplace." : "Access your TradeIt account."}
          </p>
        </header>
        <div className="px-6 py-7 sm:px-8">
          {registeredEmail && (
            <p role="status" className="mb-5 rounded-lg bg-emerald-50 p-3 text-brand">Account created. Log in to continue.</p>
          )}
          {!isRegister && state?.signedOut === true && (
            <p role="status" className="mb-5 rounded-lg bg-emerald-50 p-3 text-brand">You’ve been logged out.</p>
          )}
          {error && <p role="alert" className="mb-5 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
          <form onSubmit={submit} aria-busy={pending}>
            <fieldset disabled={pending} className="grid gap-4 disabled:opacity-70">
              {isRegister && (
                <AuthField name="name" label="Display name" autoComplete="nickname" minLength={2} maxLength={100} errors={fieldErrors.name} />
              )}
              <AuthField name="email" label="Email address" type="email" autoComplete="username" defaultValue={registeredEmail} errors={fieldErrors.email} />
              <AuthField
                name="password"
                label="Password"
                type="password"
                autoComplete={isRegister ? "new-password" : "current-password"}
                minLength={isRegister ? 8 : undefined}
                maxLength={isRegister ? 128 : undefined}
                aria-describedby={isRegister ? "password-hint" : undefined}
                errors={fieldErrors.password}
              />
              {isRegister && <p id="password-hint" className="-mt-2 text-sm text-muted">Use 8 to 128 characters.</p>}
              <button type="submit" className="mt-1 cursor-pointer rounded-lg bg-brand px-4 py-2.5 font-semibold text-white hover:bg-ink disabled:cursor-wait">
                {pending ? (isRegister ? "Creating account…" : "Logging in…") : (isRegister ? "Create account" : "Log in")}
              </button>
            </fieldset>
          </form>
          {pending && <p role="status" className="sr-only">{isRegister ? "Creating account" : "Logging in"}</p>}
          <p className="mt-5 text-sm text-muted">
            {isRegister ? "Already have an account? " : "New to TradeIt? "}
            <Link to={isRegister ? "/login" : "/register"} state={{ returnTo }} className="font-semibold text-brand underline">
              {isRegister ? "Log in" : "Create an account"}
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
