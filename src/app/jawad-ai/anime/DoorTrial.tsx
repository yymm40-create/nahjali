"use client";

import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import CourseTrial from "./CourseTrial";

/** The course's code at the studio's door: the page reads itself again once it is written. */
export default function DoorTrial(p: Omit<ComponentProps<typeof CourseTrial>, "onDone">) {
  const router = useRouter();
  return <CourseTrial {...p} onDone={() => router.refresh()} />;
}
