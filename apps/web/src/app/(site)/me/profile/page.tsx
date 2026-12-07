import type { Metadata } from "next";
import { ProfileView } from "@/components/profile/profile-view";

export const metadata: Metadata = { title: "Mon profil" };

// Signed-in users only: src/proxy.ts sends the others to the login page
export default function ProfilePage() {
  return <ProfileView />;
}
