import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/router";

const CATEGORIES = ["upperwear", "lowerwear", "footwear", "outerwear", "accessories"];

// Old category pages (/footwear, ...) are now the Closet's tabs. Anything else
// at the top level is not a page.
export default function CategoryRedirect() {
  const router = useRouter();
  const category = String(router.query.category || "").toLowerCase();
  const known = CATEGORIES.includes(category);

  useEffect(() => {
    if (router.isReady && known) router.replace(`/wardrobe?category=${category}`);
  }, [router, known, category]);

  if (router.isReady && !known) {
    return (
      <div className="zine zine-grain min-h-screen p-8">
        <h1 className="zine-display text-5xl">Page not found</h1>
        <Link href="/dashboard" className="zine-btn zine-btn-paper mt-4">
          Back to today
        </Link>
      </div>
    );
  }
  return null;
}
