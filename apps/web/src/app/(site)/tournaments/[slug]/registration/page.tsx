import type { Metadata } from "next";
import { Suspense } from "react";
import { RegistrationPanel } from "@/components/registration/registration-panel";

export const metadata: Metadata = { title: "Inscription" };

// The slug and the invitation are only known at request time: read them
// under Suspense so the rest of the page can still be prerendered
async function Panel({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { slug } = await params;
  const { invitation } = await searchParams;
  return (
    <RegistrationPanel
      slug={slug}
      inviteToken={typeof invitation === "string" ? invitation : undefined}
    />
  );
}

export default function RegistrationPage({
  params,
  searchParams,
}: PageProps<"/tournaments/[slug]/registration">) {
  return (
    <Suspense fallback={<p role="status">Chargement des inscriptions…</p>}>
      <Panel params={params} searchParams={searchParams} />
    </Suspense>
  );
}
