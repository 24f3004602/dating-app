import type { Metadata } from "next";
import { connection } from "next/server";

import { SafetyGuidePage } from "@/app/SafetyGuide";
import { safetyGuide } from "@/lib/safetyGuide";

const g = safetyGuide("hi");

export const metadata: Metadata = { title: g.meta.title, description: g.meta.description };

/** The safety guide in Hindi (stage 26b, D180): the whole page, never beside the English. */
export default async function HindiSafety() {
  await connection(); // rendered per request, so the CSP nonce applies
  return <SafetyGuidePage lang="hi" />;
}
