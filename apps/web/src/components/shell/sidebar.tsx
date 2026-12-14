"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { LogoMark } from "@/components/brand/logo";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { Role, User } from "@/lib/api/models";
import { ruleFor } from "@/lib/auth/access";
import { useAuth } from "@/lib/auth/auth-provider";
import { landingFor, loginPath, registerPath } from "@/lib/auth/return-path";
import { explainMessage } from "@/lib/forms/explain";
import { currentHref, navigationFor, type NavSection } from "@/lib/navigation";
import { routes } from "@/lib/routes";
import { NavIcon, type NavIconName } from "./nav-icon";
import { setSidebarCollapsed, useSidebarCollapsed } from "./sidebar-collapse";

// Who is signed in, as far as the page knows: undefined while it does not
// know yet (the menu then keeps the room of the account block)
export type KnownUser = User | null | undefined;

const roleLabels: Record<Role, string> = {
  admin: "Administrateur",
  player: "Joueur",
  user: "Spectateur",
};

// Where the sidebar becomes a drawer: below this width (and at 200% zoom on
// a laptop) the page needs all its width
const DESKTOP = "(min-width: 1024px)";

/**
 * The navigation of every page: a sidebar on large screens, collapsible to
 * an icon rail; a menu button opening a drawer on small ones. serverUser is
 * the session read on the server (SessionSidebar), used until the browser
 * knows better, so the menu does not change under the user's eyes.
 */
export function Sidebar({
  serverUser,
  pathname,
}: {
  serverUser: KnownUser;
  // null where the path is not known yet (the static shell)
  pathname: string | null;
}) {
  const { user, loading } = useAuth();
  const known = loading ? serverUser : user;
  const sections = navigationFor(known?.role ?? null);
  const current = pathname === null ? null : currentHref(pathname, sections);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerId = useId();

  // A window widened past the breakpoint shows the sidebar: no drawer left
  // open on top of it
  useEffect(() => {
    const desktop = window.matchMedia?.(DESKTOP);
    if (!desktop) return;
    const close = () => desktop.matches && setDrawerOpen(false);
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  const content = (variant: "rail" | "drawer") => (
    <SidebarContent
      variant={variant}
      sections={sections}
      current={current}
      known={known}
      pathname={pathname}
      onNavigate={variant === "drawer" ? () => setDrawerOpen(false) : undefined}
    />
  );

  return (
    <>
      <div className="oc-topbar">
        <button
          type="button"
          className="oc-btn oc-btn--secondary"
          aria-expanded={drawerOpen}
          aria-controls={drawerOpen ? drawerId : undefined}
          onClick={() => setDrawerOpen(true)}
        >
          <NavIcon name="menu" />
          Menu
        </button>
        <Link
          href={routes.home}
          aria-label="Oracup, accueil"
          className="inline-flex items-center gap-3 text-ink no-underline"
        >
          <LogoMark />
          <span className="oc-wordmark">Oracup</span>
        </Link>
        <TopbarAccount known={known} pathname={pathname} />
      </div>

      {/* Hidden by CSS on small screens, where the drawer opens; inert as
          well while it is open, so the page holds one main navigation */}
      <div className="oc-sidebar" inert={drawerOpen}>
        {content("rail")}
      </div>

      {drawerOpen && (
        <Drawer id={drawerId} onClose={() => setDrawerOpen(false)}>
          {content("drawer")}
        </Drawer>
      )}
    </>
  );
}

// The sidebar where the path is known: only inside a Suspense boundary, as
// pages with an id in their URL know it at request time only
export function CurrentSidebar({ serverUser }: { serverUser: KnownUser }) {
  return <Sidebar serverUser={serverUser} pathname={usePathname()} />;
}

function SidebarContent({
  variant,
  sections,
  current,
  known,
  pathname,
  onNavigate,
}: {
  variant: "rail" | "drawer";
  sections: NavSection[];
  current: string | null;
  known: KnownUser;
  pathname: string | null;
  onNavigate?: () => void;
}) {
  const collapsed = useSidebarCollapsed();
  const headingId = useId();

  return (
    <div className="oc-sidebar__inner">
      <div className="oc-sidebar__top">
        <Link
          href={routes.home}
          aria-label="Oracup, accueil"
          className="oc-sidebar__logo"
          onClick={onNavigate}
        >
          <LogoMark />
          <span className="oc-wordmark oc-sidebar__text">Oracup</span>
        </Link>
        {variant === "drawer" && (
          <button
            type="button"
            className="oc-btn oc-btn--secondary"
            onClick={onNavigate}
          >
            <NavIcon name="close" />
            Fermer
          </button>
        )}
      </div>

      <nav aria-label="Principale" className="oc-sidebar__nav">
        {sections.map((section) => (
          <div key={section.id} className="oc-nav__section">
            <h2 id={`${headingId}-${section.id}`} className="oc-nav__heading">
              {section.title}
            </h2>
            <ul aria-labelledby={`${headingId}-${section.id}`}>
              {section.entries.map((entry) => (
                <li key={entry.href}>
                  <Link
                    href={entry.href}
                    className="oc-nav__link"
                    aria-current={entry.href === current ? "page" : undefined}
                    onClick={onNavigate}
                  >
                    <NavIcon name={entry.icon} />
                    <span className="oc-nav__label">{entry.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="oc-sidebar__bottom">
        {variant === "rail" && (
          <button
            type="button"
            className="oc-nav__link"
            aria-expanded={!collapsed}
            onClick={() => setSidebarCollapsed(!collapsed)}
          >
            <NavIcon name={collapsed ? "expand" : "collapse"} />
            <span className="oc-nav__label">
              {collapsed ? "Agrandir le menu" : "Réduire le menu"}
            </span>
          </button>
        )}
        <Account known={known} pathname={pathname} onNavigate={onNavigate} />
      </div>
    </div>
  );
}

// Right of the small-screen bar: signed in, who; signed out, the way in.
// The rest of the account is in the drawer.
function TopbarAccount({
  known,
  pathname,
}: {
  known: KnownUser;
  pathname: string | null;
}) {
  if (known === undefined) return null;
  if (known === null) {
    return (
      <Link
        href={pathname ? loginPath(pathname) : routes.login}
        className="label ml-auto inline-flex min-h-11 items-center"
      >
        Se connecter
      </Link>
    );
  }
  return (
    <p className="ml-auto flex min-w-0 items-center gap-2">
      <span className="oc-avatar" aria-hidden="true">
        {initial(known)}
      </span>
      {/* Only the initial on a phone: the name is in the drawer */}
      <span className="label sr-only max-w-[10rem] truncate sm:not-sr-only">
        <span className="sr-only">Connecté en tant que </span>
        {known.displayName}
      </span>
    </p>
  );
}

const initial = (user: User) => user.displayName.trim().charAt(0).toUpperCase();

// The profiles this account can move to, other than the one in use. The
// spectator profile always exists; the other two once enabled.
const otherProfiles = (user: User): Role[] =>
  (["user", "player", "admin"] as const).filter(
    (profile) =>
      profile !== user.role &&
      (profile !== "player" || user.playerProfile) &&
      (profile !== "admin" || user.adminProfile),
  );

const profileIcon = (profile: Role): NavIconName =>
  profile === "user" ? "user" : profile === "player" ? "team" : "dashboard";

// Bottom of the sidebar: who is signed in and how to leave, or how to come
// in. While the session is unknown, an empty block of the same size.
function Account({
  known,
  pathname,
  onNavigate,
}: {
  known: KnownUser;
  pathname: string | null;
  onNavigate?: () => void;
}) {
  const { logout, refresh } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<Role | null>(null);

  async function switchTo(profile: Role) {
    if (pending) return;
    setPending(profile);
    try {
      // The API names the base profile "spectator"; the session calls it
      // the "user" role
      const name = profile === "user" ? "spectator" : profile;
      await api.patch<User>("/auth/me/profile", { profile: name });
      await refresh();
      toast.success(`Tu es maintenant dans l'espace ${roleLabels[profile]}.`);
      // A page the new profile cannot open sends it to its own space
      const rule = ruleFor(pathname ?? window.location.pathname);
      if (rule && rule.allow !== "signed-in" && !rule.allow.includes(profile)) {
        router.replace(landingFor(profile));
      }
      onNavigate?.();
    } catch (caught) {
      toast.error(
        isApiError(caught)
          ? explainMessage(caught.message)
          : "Le changement d'espace a échoué. Réessaie dans un instant.",
      );
    } finally {
      setPending(null);
    }
  }

  if (known === undefined) {
    return (
      <div className="oc-account oc-account--pending" aria-hidden="true" />
    );
  }

  if (known === null) {
    return (
      <ul className="oc-account">
        <li>
          <Link
            href={pathname ? loginPath(pathname) : routes.login}
            className="oc-nav__link"
            onClick={onNavigate}
          >
            <NavIcon name="signIn" />
            <span className="oc-nav__label">Se connecter</span>
          </Link>
        </li>
        <li>
          <Link
            href={pathname ? registerPath(pathname) : routes.register}
            className="oc-nav__link"
            onClick={onNavigate}
          >
            <NavIcon name="signUp" />
            <span className="oc-nav__label">Créer un compte</span>
          </Link>
        </li>
      </ul>
    );
  }

  const targets = otherProfiles(known);

  return (
    <div className="oc-account">
      <p className="oc-account__who">
        <span className="oc-avatar" aria-hidden="true">
          {initial(known)}
        </span>
        <span className="oc-sidebar__text min-w-0">
          <span className="label block truncate">{known.displayName}</span>
          <span className="body-sm block text-ink-soft">
            {roleLabels[known.role]}
          </span>
        </span>
      </p>
      {targets.length > 0 && (
        <ul aria-label="Changer d'espace" className="flex flex-col gap-1">
          {targets.map((profile) => (
            <li key={profile}>
              <button
                type="button"
                className="oc-nav__link"
                disabled={pending !== null}
                onClick={() => switchTo(profile)}
              >
                <NavIcon name={profileIcon(profile)} />
                <span className="oc-nav__label">
                  {pending === profile
                    ? "Changement…"
                    : `Passer en ${roleLabels[profile]}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!known.adminProfile && (
        <Link
          href={`${routes.me.profile}#profils`}
          className="oc-nav__link"
          onClick={onNavigate}
        >
          <NavIcon name="dashboard" />
          <span className="oc-nav__label">
            Activer l&apos;espace administrateur
          </span>
        </Link>
      )}
      <button
        type="button"
        className="oc-nav__link"
        onClick={async () => {
          onNavigate?.();
          await logout();
          toast.info("Tu es déconnecté.");
        }}
      >
        <NavIcon name="signOut" />
        <span className="oc-nav__label">Se déconnecter</span>
      </button>
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

// The small-screen menu, over the page from the left. Like Dialog: the
// browser makes the page inert, Tab stays inside, Escape and a click beside
// it close, focus returns to the menu button. The page behind does not
// scroll while it is open.
function Drawer({
  id,
  onClose,
  children,
}: {
  id: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    dialog?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      dialog?.close();
      root.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE),
    ];
    const first = items[0];
    const last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <dialog
      ref={ref}
      id={id}
      aria-label="Menu"
      className="oc-drawer"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
      // The backdrop belongs to the dialog itself: a click there is beside
      // the menu
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {children}
    </dialog>
  );
}
