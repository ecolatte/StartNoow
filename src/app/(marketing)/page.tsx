import dynamic from "next/dynamic";
import { Hero } from "@/components/marketing/hero";
import { SectionPlaceholder } from "@/components/marketing/section-placeholder";

const WorkbenchShowcase = dynamic(
  () => import("@/components/marketing/workbench-showcase").then((mod) => mod.WorkbenchShowcase),
  {
    loading: () => <SectionPlaceholder className="h-[720px] bg-black" />,
  }
);

const Scrollytelling = dynamic(
  () => import("@/components/marketing/scrollytelling").then((mod) => mod.Scrollytelling),
  {
    loading: () => <SectionPlaceholder className="h-[300vh] bg-black" />,
  }
);

const Features = dynamic(
  () => import("@/components/marketing/features").then((mod) => mod.Features),
  {
    loading: () => <SectionPlaceholder className="h-[960px] bg-black" />,
  }
);

const Trust = dynamic(
  () => import("@/components/marketing/trust").then((mod) => mod.Trust),
  {
    loading: () => <SectionPlaceholder className="h-[320px] bg-black" />,
  }
);

const SecuritySection = dynamic(
  () => import("@/components/marketing/security-section").then((mod) => mod.SecuritySection),
  {
    loading: () => <SectionPlaceholder className="h-[960px] bg-black" />,
  }
);

export const revalidate = 3600;

export default function LandingPage() {
  return (
    <>
      <Hero />
      <WorkbenchShowcase />
      <Scrollytelling />
      <Features />
      <Trust />
      <SecuritySection />
    </>
  );
}
