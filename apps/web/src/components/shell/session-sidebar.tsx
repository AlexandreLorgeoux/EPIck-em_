import { Suspense } from "react";
import { getServerUser } from "@/lib/auth/server-user";
import { CurrentSidebar, Sidebar } from "./sidebar";

async function SidebarWithSession() {
  return <CurrentSidebar serverUser={await getServerUser()} />;
}

/**
 * The sidebar with the session read on the server: its first HTML already
 * holds the menu of the signed-in role. The session and the path are known
 * at request time only: until then (a few milliseconds of the same
 * response) the static shell shows the public menu, keeping the room of the
 * account block.
 */
export function SessionSidebar() {
  return (
    <Suspense fallback={<Sidebar serverUser={undefined} pathname={null} />}>
      <SidebarWithSession />
    </Suspense>
  );
}
