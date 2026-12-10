"use client";

// «المهدي تيوب» inside the app's own frame, a part of «القراءة»: the same top bar and five destinations, the person's own
// design. Its screens share one load (TubeProvider) and one stylesheet (tokens only).

import TubeProvider from "./TubeProvider";
import "./tube.css";

export default function TubeFrame({ children }: { children: React.ReactNode }) {
  return (
    <TubeProvider>
      <div className="tube" dir="rtl">
        {children}
      </div>
    </TubeProvider>
  );
}
