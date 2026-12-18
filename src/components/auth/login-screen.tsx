import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  signInWithGoogle,
  signInWithPassword,
  signUpWithPassword,
} from "@/lib/auth/client";
import { getAuthOptions } from "@/lib/auth/options";
import { createRecoveryCode, recoverAccount } from "@/lib/auth/recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "entrar" | "crear" | "recuperar";

export function LoginScreen() {
  const [mode, setMode] = useState<Mode>("entrar");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const authOptions = useQuery({
    queryKey: ["auth-options"],
    queryFn: () => getAuthOptions(),
    staleTime: 5 * 60_000,
  });
  const googleEnabled = authOptions.data?.googleEnabled ?? false;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode !== "entrar" && password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }
    setPending(true);
    setNotice(null);
    try {
      if (mode === "crear") {
        await signUpWithPassword(username, password, { redirect: false });
        // Código de recuperación: se muestra una sola vez. Sin él (y sin
        // correo real) una clave olvidada no se puede recuperar.
        try {
          const { code: generated } = await createRecoveryCode();
          setRecoveryCode(generated);
          setPending(false);
        } catch {
          window.location.href = "/";
        }
      } else if (mode === "recuperar") {
        await recoverAccount({
          data: { username, code, newPassword: password },
        });
        setMode("entrar");
        setCode("");
        setPassword("");
        setConfirm("");
        setPending(false);
        setNotice("Contraseña cambiada. Entra con tu clave nueva.");
      } else {
        await signInWithPassword(username, password);
      }
    } catch (err) {
      setPending(false);
      setError(err instanceof Error ? err.message : "No se pudo completar");
    }
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-bg">
      <div className="street-grid pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative z-10 flex min-h-dvh items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-3">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Venezuela</p>
            <h1 className="font-display text-4xl font-semibold tracking-tight">DateOs</h1>
            <p className="max-w-[20rem] text-sm leading-relaxed text-muted">
              Reporta cortes, agua, tráfico y lo que pasa en tu zona. La calle se verifica entre todos.
            </p>
          </div>

          <div className="flex gap-3">
            <Pin color="bg-status-red" label="Sin confirmar" />
            <Pin color="bg-status-yellow" label="En proceso" />
            <Pin color="bg-status-green" label="Confirmado" />
          </div>

          {recoveryCode ? (
            <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <h2 className="font-display text-base font-semibold">
                Guarda tu código de recuperación
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Se muestra una sola vez. Si olvidas tu contraseña, con tu
                usuario y este código podrás poner una nueva. Sin el código
                no hay forma de recuperar una cuenta de usuario y contraseña.
              </p>
              <p className="rounded-lg bg-surface-2 px-3 py-3 text-center font-mono text-lg tracking-widest">
                {recoveryCode}
              </p>
              <Button
                type="button"
                variant="secondary"
                className="h-11 w-full"
                onClick={() => {
                  void navigator.clipboard?.writeText(recoveryCode).catch(() => undefined);
                }}
              >
                Copiar código
              </Button>
              <Button
                type="button"
                className="h-12 w-full"
                onClick={() => {
                  window.location.href = "/";
                }}
              >
                Ya lo guardé, entrar
              </Button>
            </div>
          ) : null}

          {!recoveryCode && googleEnabled ? (
            <div className="space-y-3">
              <Button
                type="button"
                variant="secondary"
                className="h-12 w-full bg-fg text-bg hover:opacity-90"
                onClick={() => {
                  setError(null);
                  void signInWithGoogle().catch((err: Error) => setError(err.message));
                }}
              >
                Continuar con Google
              </Button>
              <p className="text-center text-[11px] text-subtle">
                o con usuario y contraseña
              </p>
            </div>
          ) : null}

          {!recoveryCode ? (
          <form className="space-y-3" onSubmit={(e) => void onSubmit(e)}>
            <div className="grid grid-cols-2 rounded-lg border border-border bg-surface p-1">
              <button
                type="button"
                className={`h-11 rounded-md text-sm ${mode === "entrar" ? "bg-surface-2 font-medium text-fg" : "text-muted"}`}
                onClick={() => {
                  setMode("entrar");
                  setError(null);
                }}
              >
                Entrar
              </button>
              <button
                type="button"
                className={`h-11 rounded-md text-sm ${mode === "crear" ? "bg-surface-2 font-medium text-fg" : "text-muted"}`}
                onClick={() => {
                  setMode("crear");
                  setError(null);
                }}
              >
                Crear cuenta
              </button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="username">Usuario</Label>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ej. maria_ccs"
                required
              />
            </div>
            {mode === "recuperar" ? (
              <div className="space-y-1.5">
                <Label htmlFor="recovery-code">Código de recuperación</Label>
                <Input
                  id="recovery-code"
                  name="recovery-code"
                  autoComplete="off"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX"
                  required
                />
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="password">
                {mode === "recuperar" ? "Contraseña nueva" : "Contraseña"}
              </Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === "entrar" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {mode !== "entrar" ? (
              <div className="space-y-1.5">
                <Label htmlFor="confirm">Repite la contraseña</Label>
                <Input
                  id="confirm"
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                />
              </div>
            ) : null}

            <Button
              type="submit"
              variant="secondary"
              className="h-12 w-full bg-fg text-bg hover:opacity-90"
              disabled={pending}
            >
              {pending
                ? "Espera…"
                : mode === "crear"
                  ? "Crear cuenta"
                  : mode === "recuperar"
                    ? "Cambiar contraseña"
                    : "Entrar"}
            </Button>
            {error ? <p className="text-center text-xs text-status-red">{error}</p> : null}
            {notice ? (
              <p className="text-center text-xs text-status-green">{notice}</p>
            ) : null}
            <button
              type="button"
              className="h-11 w-full text-center text-xs text-muted underline-offset-4 hover:underline"
              onClick={() => {
                setMode(mode === "recuperar" ? "entrar" : "recuperar");
                setError(null);
                setNotice(null);
              }}
            >
              {mode === "recuperar"
                ? "Volver a entrar"
                : "Olvidé mi contraseña (tengo mi código)"}
            </button>
            <p className="text-center text-[11px] leading-relaxed text-subtle">
              Con usuario y contraseña no pedimos teléfono ni correo; al crear
              la cuenta te damos un código de recuperación para guardarlo.
            </p>
          </form>
          ) : null}
        </div>
      </div>
    </main>
  );
}

function Pin({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px] text-muted">
      <span className={`size-2.5 rounded-full ${color}`} />
      {label}
    </div>
  );
}
