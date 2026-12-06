import Link from "next/link";
import { NavIcon } from "@/components/shell/nav-icon";
import { routes } from "@/lib/routes";

// Every admin page says, in words, that it is the administration: the
// sidebar is the same as on the public site, so this bar tells them apart
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <div className="oc-admin-bar">
        <p className="label flex items-center gap-2">
          <NavIcon name="dashboard" />
          Espace administration
        </p>
        <Link href={routes.home} className="label">
          Voir le site public
        </Link>
      </div>
      {children}
    </>
  );
}
