import { AboutPlatform } from "./AboutPlatform";
import { AccuracyCards } from "./AccuracyCards";
import { CtaExplore } from "./CtaExplore";
import { Hero } from "./Hero";
import { ResultsGlance } from "./ResultsGlance";

/** Beranda (PRD 4.2). Order follows the wireframe: hero, about, accuracy, results, closing band; the footer comes from the shell. */
export default function LandingPage() {
  return (
    <>
      <Hero />
      <AboutPlatform />
      <AccuracyCards />
      <ResultsGlance />
      <CtaExplore />
    </>
  );
}
