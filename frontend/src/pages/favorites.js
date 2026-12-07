import { useEffect } from "react";
import { useRouter } from "next/router";

// Favorites live on the second tab of Back Issues.
export default function FavoritesRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/history?tab=favorites");
  }, [router]);
  return null;
}
