export default function manifest() {
  return {
    name: "Velora One | Gestão Integrada",
    short_name: "Velora One",
    description:
      "Plataforma de gestão integrada que conecta pessoas, processos e resultados em um só lugar.",
    start_url: "/",
    display: "standalone",
    background_color: "#1c2126",
    theme_color: "#f97316",
    icons: [{ src: "/velora-one-symbol.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
