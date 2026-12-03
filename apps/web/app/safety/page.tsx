import type { Metadata } from "next";
import { connection } from "next/server";

import { SafetyGuidePage } from "@/app/SafetyGuide";
import { safetyGuide } from "@/lib/safetyGuide";

const g = safetyGuide("en");

export const metadata: Metadata = { title: g.meta.title, description: g.meta.description };

/** The safety guide in English (stage 26b, D180); in Hindi at /hi/safety. */
export default async function Safety() {
  await connection(); // rendered per request, so the CSP nonce applies
  return <SafetyGuidePage lang="en" />;
}
