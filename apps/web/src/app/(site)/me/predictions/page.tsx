import type { Metadata } from "next";
import { MyPredictionsView } from "@/components/predictions/my-predictions-view";

export const metadata: Metadata = { title: "Mes pronostics" };

// Every prediction of the signed-in user, by tournament. Signed-in only
// (src/proxy.ts sends visitors to sign in, then back here).
export default function MyPredictionsPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-2">
        <h1 className="display">Mes pronostics</h1>
        <p className="body-lg text-ink-soft">
          Ce que tu as pronostiqué, ce que ça t&apos;a rapporté et ce qui attend
          encore son résultat.
        </p>
      </div>
      <MyPredictionsView />
    </div>
  );
}
