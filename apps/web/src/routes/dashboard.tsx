import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import type { AuthUserDto, ControllerDto, UiThemeSettings, UiThemeStyle } from '@repo/contracts';
import { isControllerOnline } from '@repo/contracts';
import {
  AlertTriangle,
  CalendarClock,
  ChevronDown,
  Cpu,
  CreditCard,
  DoorOpen,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  UserCog,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { GalaxyParallaxBackground } from '@/components/shared/galaxy-parallax-background';
import { AlertBanner, Badge, Button, Card, Input, Label } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { useSmartHomeRealtime } from '@/lib/realtime';
import {
  applyThemePreference,
  applyThemeStyle,
  readStoredTheme,
  readStoredThemeStyle,
  type ThemePreference,
} from '@/lib/theme';

export const Route = createFileRoute('/dashboard')({
  component: DashboardShellLayout,
});

interface NavItem {
  readonly to: string;
  readonly label: string;
  readonly icon: typeof MessageSquare;
  readonly exact?: boolean;
}

const NAV_GROUPS: readonly { readonly title: string; readonly items: readonly NavItem[] }[] = [
  {
    title: 'Smart Home',
    items: [
      { to: '/dashboard', label: 'Asisten AI', icon: MessageSquare, exact: true },
      { to: '/dashboard/quick-control', label: 'Kontrol Cepat', icon: Zap },
      { to: '/dashboard/wled', label: 'Lampu WLED', icon: Palette },
      { to: '/dashboard/schedules', label: 'Jadwal Otomatis', icon: CalendarClock },
      { to: '/dashboard/rooms', label: 'Ruangan & Perangkat', icon: DoorOpen },
      { to: '/dashboard/controllers', label: 'NodeMCU Relay', icon: Cpu },
    ],
  },
  {
    title: 'Kustomisasi & AI',
    items: [
      { to: '/dashboard/avatar', label: 'Avatar Studio', icon: Sparkles },
      { to: '/dashboard/settings', label: 'Pengaturan', icon: Settings },
    ],
  },
];

function DashboardShellLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [surfaceStyle, setSurfaceStyle] = useState<UiThemeStyle>('solid');
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileFullName, setProfileFullName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
  const [profileNewPassword, setProfileNewPassword] = useState('');
  const [profileConfirmPassword, setProfileConfirmPassword] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    setTheme(readStoredTheme());
    const initialStyle = readStoredThemeStyle();
    setSurfaceStyle(initialStyle);
    applyThemeStyle(initialStyle);

    const observer = new MutationObserver(() => {
      const next =
        document.documentElement.dataset.surfaceStyle === 'glassmorph' ? 'glassmorph' : 'solid';
      setSurfaceStyle(next);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-surface-style'],
    });
    return () => observer.disconnect();
  }, []);

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUserDto }>('/api/auth/me'),
    retry: false,
  });

  const user = meQuery.data?.user;
  const isSuperadmin = user?.role === 'superadmin';
  const isSubscriptionBlocked =
    Boolean(user) &&
    !isSuperadmin &&
    (user?.subscriptionStatus === 'expired' || user?.subscriptionStatus === 'inactive');

  useSmartHomeRealtime(Boolean(user) && !isSubscriptionBlocked);

  const controllersQuery = useQuery({
    queryKey: ['controllers'],
    queryFn: () => apiFetch<{ items: ControllerDto[] }>('/api/controllers'),
    enabled: Boolean(user) && !isSubscriptionBlocked,
  });

  const themeSettingsQuery = useQuery({
    queryKey: ['ui-theme-settings'],
    queryFn: () => apiFetch<{ settings: UiThemeSettings }>('/api/settings/theme'),
    enabled: Boolean(user) && !isSubscriptionBlocked,
  });

  useEffect(() => {
    const dbStyle = themeSettingsQuery.data?.settings?.style;
    if (dbStyle) {
      applyThemeStyle(dbStyle);
      setSurfaceStyle(dbStyle);
    }
  }, [themeSettingsQuery.data]);

  useEffect(() => {
    if (meQuery.isError) {
      void navigate({ to: '/login' });
    }
  }, [meQuery.isError, navigate]);

  useEffect(() => {
    if (isSubscriptionBlocked && pathname !== '/dashboard/billing') {
      void navigate({ to: '/dashboard/billing' });
    }
  }, [isSubscriptionBlocked, pathname, navigate]);

  const logoutMutation = useMutation({
    mutationFn: () => apiFetch('/api/auth/logout', { method: 'POST' }),
    onSuccess: async () => {
      queryClient.clear();
      await navigate({ to: '/login' });
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: (payload: {
      fullName: string;
      email: string;
      currentPassword?: string;
      newPassword?: string;
    }) =>
      apiFetch<{ ok: boolean; user: AuthUserDto }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['auth-me'] });
      setProfileOpen(false);
      setProfileCurrentPassword('');
      setProfileNewPassword('');
      setProfileConfirmPassword('');
      setProfileError(null);
    },
    onError: (err) => {
      setProfileError(
        err instanceof ApiClientError ? err.message : 'Gagal memperbarui profil akun.',
      );
    },
  });

  const openProfileDialog = () => {
    if (!user) return;
    setProfileFullName(user.fullName);
    setProfileEmail(user.email);
    setProfileCurrentPassword('');
    setProfileNewPassword('');
    setProfileConfirmPassword('');
    setProfileError(null);
    setUserMenuOpen(false);
    setProfileOpen(true);
  };

  const handleProfileSubmit = (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);

    const trimmedNewPassword = profileNewPassword.trim();
    if (trimmedNewPassword.length > 0) {
      if (trimmedNewPassword.length < 6) {
        setProfileError('Password baru minimal 6 karakter.');
        return;
      }
      if (trimmedNewPassword !== profileConfirmPassword.trim()) {
        setProfileError('Konfirmasi password baru tidak sama.');
        return;
      }
      if (!profileCurrentPassword.trim()) {
        setProfileError('Masukkan password saat ini untuk mengganti password.');
        return;
      }
    }

    updateProfileMutation.mutate({
      fullName: profileFullName.trim(),
      email: profileEmail.trim(),
      ...(trimmedNewPassword.length > 0
        ? {
            currentPassword: profileCurrentPassword,
            newPassword: trimmedNewPassword,
          }
        : {}),
    });
  };

  const handleThemeChange = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  if (meQuery.isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-muted-foreground">
        Memuat sesi Smart Home AI...
      </div>
    );
  }

  const controllers = controllersQuery.data?.items ?? [];
  const onlineCount = controllers.filter((c) => isControllerOnline(c.lastSeen)).length;

  const visibleGroups = [
    ...NAV_GROUPS,
    ...(isSuperadmin
      ? [
          {
            title: 'Vendor & SaaS',
            items: [{ to: '/dashboard/admin/tenants', label: 'Manajemen User', icon: Users }],
          },
        ]
      : [
          {
            title: 'Langganan',
            items: [{ to: '/dashboard/billing', label: 'Billing & Paket', icon: CreditCard }],
          },
        ]),
  ];

  return (
    <div
      className={`relative flex h-dvh overflow-hidden text-foreground ${
        surfaceStyle === 'glassmorph' ? 'bg-transparent' : 'bg-canvas'
      }`}
    >
      {surfaceStyle === 'glassmorph' ? <GalaxyParallaxBackground /> : null}

      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <aside
        className={`glass-shell-surface fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-border bg-surface transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-12 items-center justify-between border-b border-border px-4">
          <Link to="/dashboard" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-fg">
              <Cpu className="h-4 w-4" />
            </div>
            <span className="text-xs font-bold tracking-tight text-foreground">Smart Home</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {visibleGroups.map((group) => (
            <div key={group.title}>
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = item.exact
                    ? pathname === item.to || pathname === `${item.to}/`
                    : pathname.startsWith(item.to);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-primary/10 text-primary'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-3 text-[11px] text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>NodeMCU Online</span>
            <span className="font-semibold text-foreground">
              {String(onlineCount)} / {String(controllers.length)}
            </span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="glass-shell-surface z-30 flex h-12 shrink-0 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden"
              aria-label="Buka navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] text-muted-foreground sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Realtime SSE Aktif
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
              className="rounded-lg border border-border bg-surface p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Ganti tema"
              title="Ganti tema Light / Dark"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
              >
                <User className="h-3.5 w-3.5 text-primary" />
                <span className="max-w-[120px] truncate">{user.fullName}</span>
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </button>

              {userMenuOpen ? (
                <div className="glass-shell-surface absolute right-0 mt-1.5 w-52 rounded-xl border border-border bg-surface p-1.5 shadow-xl">
                  <div className="border-b border-border px-2.5 py-2">
                    <div className="flex items-center justify-between gap-1">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {user.fullName}
                      </p>
                      {isSuperadmin ? (
                        <Badge tone="info">
                          <ShieldCheck className="mr-0.5 h-2.5 w-2.5" />
                          Vendor
                        </Badge>
                      ) : null}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
                  </div>

                  <div className="border-b border-border px-2 py-2">
                    <p className="mb-1.5 px-0.5 text-[10px] font-semibold text-muted-foreground uppercase">
                      Tema Tampilan
                    </p>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'light', label: 'Terang', icon: Sun },
                          { id: 'dark', label: 'Gelap', icon: Moon },
                          { id: 'system', label: 'Sistem', icon: Monitor },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleThemeChange(opt.id)}
                            className={`flex flex-col items-center gap-0.5 rounded-md px-1.5 py-1 text-[10px] font-medium ${
                              active
                                ? 'bg-primary/15 text-primary'
                                : 'text-muted-foreground hover:bg-muted'
                            }`}
                          >
                            <Icon className="h-3 w-3" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openProfileDialog}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <UserCog className="h-3.5 w-3.5 text-primary" />
                    Edit Profil
                  </button>

                  <button
                    type="button"
                    onClick={() => logoutMutation.mutate()}
                    className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-destructive-fg hover:bg-destructive-soft"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Keluar
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main data-parallax-scroll-root className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          {!isSuperadmin &&
          user.subscriptionStatus === 'expiring_soon' &&
          pathname !== '/dashboard/billing' ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 [color:light-dark(#d97706,#fbbf24)]" />
                <span>
                  Masa langganan Anda tersisa{' '}
                  <strong>{String(user.daysRemaining ?? 0)} hari</strong>. Segera perpanjang agar
                  akses Smart Home tidak terblokir.
                </span>
              </div>
              <Link to="/dashboard/billing">
                <Button size="sm" variant="outline">
                  Buka Billing
                </Button>
              </Link>
            </div>
          ) : null}

          {isSubscriptionBlocked && pathname !== '/dashboard/billing' ? (
            <Card className="mx-auto mt-8 max-w-lg space-y-4 p-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-foreground">
                Masa Langganan Telah Berakhir
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Akses kontrol perangkat, penjadwalan, dan Asisten AI sementara diblokir karena masa
                aktif langganan Anda sudah habis. Silakan lakukan perpanjangan di menu Billing.
              </p>
              <div className="pt-1">
                <Link to="/dashboard/billing">
                  <Button size="sm">
                    <CreditCard className="h-3.5 w-3.5" />
                    Perpanjang di Menu Billing
                  </Button>
                </Link>
              </div>
            </Card>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
      <FormDialog
        open={profileOpen}
        onOpenChange={setProfileOpen}
        title="Edit Profil Akun"
        description="Perbarui nama lengkap, email, atau password akun Anda."
        widthClassName="max-w-md"
      >
        <form onSubmit={handleProfileSubmit} className="space-y-3">
          {profileError ? <AlertBanner tone="danger" message={profileError} /> : null}

          <div>
            <Label htmlFor="profile-name">Nama Lengkap</Label>
            <Input
              id="profile-name"
              required
              minLength={2}
              value={profileFullName}
              onChange={(e) => setProfileFullName(e.target.value)}
              placeholder="Nama lengkap Anda"
            />
          </div>

          <div>
            <Label htmlFor="profile-email">Email</Label>
            <Input
              id="profile-email"
              type="email"
              required
              value={profileEmail}
              onChange={(e) => setProfileEmail(e.target.value)}
              placeholder="email@domain.com"
            />
          </div>

          <div className="border-t border-border pt-3">
            <p className="mb-2 text-[11px] font-semibold text-muted-foreground">
              Ubah Password (Opsional)
            </p>
            <div className="space-y-2.5">
              <div>
                <Label htmlFor="profile-curr-pass">Password Saat Ini</Label>
                <Input
                  id="profile-curr-pass"
                  type="password"
                  value={profileCurrentPassword}
                  onChange={(e) => setProfileCurrentPassword(e.target.value)}
                  placeholder="Wajib diisi jika mengganti password"
                />
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="profile-new-pass">Password Baru</Label>
                  <Input
                    id="profile-new-pass"
                    type="password"
                    minLength={6}
                    value={profileNewPassword}
                    onChange={(e) => setProfileNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                  />
                </div>
                <div>
                  <Label htmlFor="profile-conf-pass">Konfirmasi Password</Label>
                  <Input
                    id="profile-conf-pass"
                    type="password"
                    minLength={6}
                    value={profileConfirmPassword}
                    onChange={(e) => setProfileConfirmPassword(e.target.value)}
                    placeholder="Ulangi password baru"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={updateProfileMutation.isPending}
              onClick={() => setProfileOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={updateProfileMutation.isPending}>
              {updateProfileMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : null}
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
