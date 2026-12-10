import FilmHomeView from "@/app/film/_views/FilmHome";

export const metadata = { title: "الفيلم السينمائي", description: "صانع الأفلام بالذكاء الاصطناعي: سيناريست وصانع شيت ومخرج يصنعون فيلمك أو مشهدك السينمائي خطوة بخطوة، بأي ستايل." };
export const dynamic = "force-dynamic";

// «?code=ali14» (the course's link): kept through the sign-in, and the code box starts the trial by itself
export default async function JawadFilmHome({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const c = (await searchParams).code;
  return <FilmHomeView base="/jawad-ai/film" code={typeof c === "string" ? c.slice(0, 32) : undefined} />;
}
