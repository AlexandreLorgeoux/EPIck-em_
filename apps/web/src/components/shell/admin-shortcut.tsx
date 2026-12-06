"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { NavIcon } from "./nav-icon";

// A link between the public page and the admin page of the same thing,
// shown to admins only ("Gérer ce tournoi"). Only a shortcut: the admin
// pages check the role themselves.
export function AdminShortcut({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const { role } = useAuth();
  if (role !== "admin") return null;
  return (
    <Link href={href} className="oc-btn oc-btn--secondary self-start">
      <NavIcon name="dashboard" />
      {children}
    </Link>
  );
}
