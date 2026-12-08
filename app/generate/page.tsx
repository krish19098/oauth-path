import { Suspense } from "react";
import GenerateClient from "./GenerateClient.tsx";

export const metadata = { title: "Add an application · OAuth Setup Copilot" };

export default function GeneratePage() {
  return <Suspense><GenerateClient /></Suspense>;
}
