import { Suspense } from "react";
import GenerateClient from "./GenerateClient";

export const metadata = { title: "Generating guide · OAuth Path" };

export default function GeneratePage() {
  return (
    <Suspense fallback={null}>
      <GenerateClient />
    </Suspense>
  );
}
