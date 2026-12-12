import { useMutation } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { AlertTriangle, Cpu, Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { GalaxyParallaxBackground } from '@/components/shared/galaxy-parallax-background';
import { AlertBanner, Button, Input, Label } from '@/components/ui';
import { ShineBorder } from '@/components/ui/shine-border';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/login')({
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, mx: 50, my: 50 });

  const loginMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    onSuccess: async () => {
      await navigate({ to: '/dashboard' });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Autentikasi gagal.');
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    loginMutation.mutate();
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <GalaxyParallaxBackground />

      <div
        className="relative z-10 w-full max-w-[390px]"
        style={{ perspective: '1000px' }}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width;
          const py = (e.clientY - rect.top) / rect.height;
          setTilt({
            rx: (0.5 - py) * 7,
            ry: (px - 0.5) * 7,
            mx: Math.round(px * 100),
            my: Math.round(py * 100),
          });
        }}
        onMouseLeave={() => setTilt({ rx: 0, ry: 0, mx: 50, my: 50 })}
      >
        <div
          className="relative overflow-hidden rounded-2xl border border-border/80 bg-surface/85 p-6 shadow-2xl backdrop-blur-xl transition-transform duration-150 ease-out"
          style={{
            transform: `rotateX(${String(tilt.rx)}deg) rotateY(${String(tilt.ry)}deg)`,
            backgroundImage: `radial-gradient(circle at ${String(tilt.mx)}% ${String(tilt.my)}%, oklch(0.62 0.19 255 / 0.10), transparent 55%)`,
          }}
        >
          <ShineBorder color={['#38bdf8', '#6366f1', '#10b981']} duration={10} />

          <div className="mb-5 flex flex-col items-center text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-fg shadow-md">
              <Cpu className="h-5 w-5" />
            </div>
            <h1 className="mt-3 text-base font-bold tracking-tight text-foreground">
              Smart Home
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Smart Home SaaS • NodeMCU ESP8266 &amp; Gemini Live
            </p>
          </div>

          {errorMsg ? (
            <div className="mb-4">
              <AlertBanner tone="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                placeholder="email@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Kata Sandi</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Minimal 6 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                  className="pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Tampilkan sandi"
                >
                  {showPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              {capsLock ? (
                <p className="flex items-center gap-1 text-[11px] text-warning-fg">
                  <AlertTriangle className="h-3 w-3" />
                  Caps Lock aktif
                </p>
              ) : null}
            </div>

            <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
              {loginMutation.isPending ? 'Memproses...' : 'Masuk ke Dashboard'}
            </Button>
          </form>

          <p className="mt-4 text-center text-[11px] text-muted-foreground">
            Pendaftaran akun baru hanya melalui Vendor / Superadmin.
          </p>
        </div>
      </div>
    </div>
  );
}
