import { Suspense } from "react";
import GenerateClient from "./GenerateClient.tsx";

export const metadata = { title: "Generate an OAuth setup guide · OAuth Path" };

export default function GeneratePage() {
  return <Suspense><GenerateClient /></Suspense>;
}
