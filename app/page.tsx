import { Suspense } from "react";
import { Workspace } from "@/components/Workspace";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-paper px-8 py-10 font-serif text-3xl text-on-blue">
          Kapadia Law
        </div>
      }
    >
      <Workspace />
    </Suspense>
  );
}
