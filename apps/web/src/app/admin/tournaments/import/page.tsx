import type { Metadata } from "next";
import { SourceImport } from "./source-import";

export const metadata: Metadata = {
  title: "Importer un tournoi · Administration",
};

export default function ImportTournamentPage() {
  return <SourceImport />;
}
