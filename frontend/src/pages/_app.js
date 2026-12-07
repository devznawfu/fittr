import { Anton, Instrument_Serif, Space_Mono } from "next/font/google";
import "../styles/globals.css";
import { AuthProvider } from "../store/authContext";

// Thrift Zine type (CLAUDE.md section 3, item 5), self-hosted by next/font.
// Exposed as CSS variables only, so pages that don't opt in are unchanged.
const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
const spaceMono = Space_Mono({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-space-mono", display: "swap" });
const instrumentSerif = Instrument_Serif({
  weight: "400",
  style: "italic",
  subsets: ["latin"],
  variable: "--font-instrument-serif",
  display: "swap",
});

export default function App({ Component, pageProps }) {
  return (
    <div className={`${anton.variable} ${spaceMono.variable} ${instrumentSerif.variable}`}>
      <AuthProvider>
        <Component {...pageProps} />
      </AuthProvider>
    </div>
  );
}
