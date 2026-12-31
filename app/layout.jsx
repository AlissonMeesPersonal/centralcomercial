import "./globals.css";
import "@neondatabase/auth-ui/css";
import "./velora-design.css";
import { Providers } from "./providers";
export const metadata = {
  title: { default: "Velora One | Gestão Integrada", template: "Velora One | %s" },
  description:
    "Plataforma de gestão integrada que conecta pessoas, processos e resultados em um só lugar.",
  metadataBase: new URL("https://veloraone.com.br"),
  applicationName: "Velora One",
  openGraph: {
    siteName: "Velora One",
    title: "Velora One | Gestão Integrada",
    description: "Gestão integrada de pessoas, processos e resultados.",
    url: "https://veloraone.com.br",
    images: ["/velora-one-logo.svg"],
  },
  alternates: { canonical: "/" },
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
