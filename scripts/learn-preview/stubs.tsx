// next/link and next/navigation outside Next: plain links, and the address read from the browser (pushState included).
import { useSyncExternalStore, type AnchorHTMLAttributes } from "react";

export default function Link(p: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...p} />;
}
const push = window.history.pushState.bind(window.history);
window.history.pushState = (...a) => {
  push(...a);
  window.dispatchEvent(new Event("moved"));
};
export const usePathname = () =>
  useSyncExternalStore(
    (cb) => {
      window.addEventListener("moved", cb);
      window.addEventListener("popstate", cb);
      return () => {
        window.removeEventListener("moved", cb);
        window.removeEventListener("popstate", cb);
      };
    },
    () => window.location.pathname,
  );
